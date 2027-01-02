import { precosDosItens } from "@/lib/precos/tabela-vigente-server";
import type { Prisma } from "@prisma/client";
import { soEquipamentosDoCliente } from "@/lib/orcamentos/equipamentos-do-item-server";
import { prisma } from "@/lib/prisma";
import { expandirComposicao } from "@/lib/estoque/composicao";
import { custosDeReferencia } from "@/lib/estoque/custo-referencia";
import { PRODUTO_DA_COMPOSICAO } from "@/lib/cadastros/registro";
import { ErroRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { erroDosMateriais, materializarComposicao, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { metrosDosKits } from "@/lib/orcamentos/metros-linha";

/**
 * Estoque E3.3 — lado do servidor dos materiais do orçamento. A regra (ajuste, peças, valor da linha) é a pura
 * (lib/orcamentos/materiais); aqui entra o banco: materializar a composição com os preços do cliente e os custos,
 * conferir que os produtos são da empresa e gravar o snapshot junto com as linhas.
 */

/**
 * Valor de venda de cada produto para um cliente: o da tabela de preços que vale para ele (a linha do item ou a regra
 * automática, lib/precos/tabela-vigente-server; a do contrato quando houver) ou o padrão.
 */
export async function precosDeVendaParaCliente(empresaId: string, clienteId: string | null | undefined, produtoIds: string[], contratoId?: string | null) {
  const ids = [...new Set(produtoIds)];
  if (!ids.length) return new Map<string, number>();
  const produtos = await prisma.produto.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, valorPadrao: true } });
  const precos = new Map(produtos.map((p) => [p.id, p.valorPadrao == null ? 0 : Number(p.valorPadrao)]));
  if (clienteId) {
    const daTabela = await precosDosItens(empresaId, { clienteId, contratoId }, ids.map((id) => ({ tipo: "PRODUTO" as const, id })));
    for (const [id, p] of daTabela) precos.set(id, p.valorFinal);
  }
  return precos;
}

/**
 * A composição do serviço materializada para o orçamento: kit explodido em itens, quantidade padrão, valor de venda
 * (tabela do cliente ou padrão) e custo interno. Serviço de outra empresa = null.
 */
export async function materiaisPadraoDoServico(empresaId: string, servicoId: string, clienteId?: string | null): Promise<MaterialOrcamento[] | null> {
  const servico = await prisma.servico.findFirst({
    where: { id: servicoId, empresaId },
    select: { id: true, materiais: { orderBy: { ordem: "asc" }, include: { produto: { select: PRODUTO_DA_COMPOSICAO }, kit: { select: { id: true, nome: true, ativo: true, comprimentoPadrao: true, valorMetroAdicional: true, itens: { orderBy: { ordem: "asc" }, select: { produtoId: true, quantidade: true, escalaComprimento: true, arredondaCima: true, produto: { select: PRODUTO_DA_COMPOSICAO } } } } } } } },
  });
  if (!servico) return null;
  const efetivos = expandirComposicao(servico.materiais);
  if (!efetivos.length) return [];
  const ids = efetivos.map((m) => m.produtoId);
  const [precos, custos] = await Promise.all([precosDeVendaParaCliente(empresaId, clienteId, ids), custosDeReferencia(empresaId, ids)]);
  return materializarComposicao(efetivos, (id) => precos.get(id), custos);
}

/**
 * Parte 3 — os metros de linha do serviço: o primeiro kit da composição com comprimento padrão dá o padrão e o valor do
 * metro adicional (null = o serviço não tem kit com metros: a linha fica como sempre).
 */
export async function metrosPadraoDoServico(empresaId: string, servicoId: string) {
  const ms = await prisma.servicoMaterial.findMany({
    where: { servicoId, servico: { empresaId }, kitId: { not: null } }, orderBy: { ordem: "asc" },
    select: { kit: { select: { comprimentoPadrao: true, valorMetroAdicional: true } } },
  });
  return metrosDosKits(ms.map((m) => m.kit).filter((k): k is NonNullable<typeof k> => !!k));
}

/** Um produto do catálogo como material AVULSO: comportamento pelo Uso do produto, venda pela tabela/padrão, custo interno. */
export async function produtoComoMaterial(empresaId: string, produtoId: string, clienteId?: string | null) {
  const p = await prisma.produto.findFirst({ where: { id: produtoId, empresaId }, select: { ...PRODUTO_DA_COMPOSICAO, valorPadrao: true } });
  if (!p) return null;
  const [precos, custos] = await Promise.all([precosDeVendaParaCliente(empresaId, clienteId, [p.id]), custosDeReferencia(empresaId, [p.id])]);
  return { produto: p, valorVendaUnit: precos.get(p.id) ?? 0, custoUnit: custos.get(p.id) ?? null };
}

type Tx = Prisma.TransactionClient;
export interface ItemParaGravar { servicoId?: string | null; produtoId?: string | null; descricao: string; quantidade: number; valorUnitario: number; valorTotal: number; observacao: string | null; ordem: number; pavimento?: string | null; ambiente?: string | null; equipamentoIds?: string[] }
export interface ServicoParaGravar extends ItemParaGravar {
  valorBase: number | null; ajusteMateriais: number; valorManual: boolean;
  materiais: (MaterialOrcamento & { ordem: number })[];
}
export interface PecaParaGravar extends ItemParaGravar { idxServico: number; idxMaterial: number }
export interface ItensParaGravar { servicos: ServicoParaGravar[]; produtos: ItemParaGravar[]; pecas: PecaParaGravar[] }

/** Confere (400) os materiais: regra pura + produtos da empresa da sessão. */
export async function validarMateriaisDoOrcamento(empresaId: string, servicos: { materiais?: readonly Partial<MaterialOrcamento>[] | null }[]) {
  const todos = servicos.flatMap((s) => s.materiais ?? []);
  const erro = erroDosMateriais(todos);
  if (erro) throw new ErroRefEmpresa(erro);
  await validarRefsEmpresa("produto", todos.map((m) => m.produtoId), empresaId, "Produto do material");
}

/**
 * Grava as linhas do orçamento em ordem: serviço → materiais dele → produtos do usuário → peças (linhas de produto
 * derivadas, apontando para o material). Chamado dentro da transação que cria/atualiza o orçamento.
 *
 * Em lote, um pedido ao banco por lista: item a item, o orçamento de 120 itens passava dos 5 s da transação com o banco
 * mais lento, e nada era salvo. A posição (`ordem`) liga cada linha gravada à de origem.
 */
export async function gravarItensOrcamento(tx: Tx, orcamentoId: string, v: ItensParaGravar) {
  await soEquipamentosDoCliente(tx, orcamentoId, [...v.servicos, ...v.produtos, ...v.pecas]);
  const servicos = v.servicos.length ? await tx.orcamentoServico.createManyAndReturn({
    data: v.servicos.map(({ materiais: _m, ...linha }) => ({ ...linha, orcamentoId })), select: { id: true, ordem: true },
  }) : [];
  const servicoId = new Map(servicos.map((s) => [s.ordem, s.id]));
  const linhasMaterial = v.servicos.flatMap((s) => s.materiais.map(({ id: _id, ...m }) => ({ ...m, kitNome: m.kitNome ?? null, orcamentoId, orcamentoServicoId: servicoId.get(s.ordem)! })));
  const materiais = linhasMaterial.length ? await tx.orcamentoMaterial.createManyAndReturn({ data: linhasMaterial, select: { id: true, ordem: true, orcamentoServicoId: true } }) : [];
  const materialId = new Map(materiais.map((m) => [`${m.orcamentoServicoId}:${m.ordem}`, m.id]));
  const daPeca = (p: PecaParaGravar) => {
    const s = v.servicos[p.idxServico], m = s?.materiais[p.idxMaterial];
    return m ? materialId.get(`${servicoId.get(s.ordem)}:${m.ordem}`) ?? null : null;
  };
  const produtos = [
    ...v.produtos.map((p) => ({ ...p, orcamentoId })),
    ...v.pecas.map((p) => { const { idxServico: _s, idxMaterial: _m, ...linha } = p; return { ...linha, orcamentoId, materialId: daPeca(p) }; }),
  ];
  if (produtos.length) await tx.orcamentoProduto.createMany({ data: produtos });
}

/** Apaga as linhas (materiais e peças derivadas caem em cascata) antes de regravar na edição. */
export async function apagarItensOrcamento(tx: Tx, orcamentoId: string) {
  await tx.orcamentoProduto.deleteMany({ where: { orcamentoId } });
  await tx.orcamentoMaterial.deleteMany({ where: { orcamentoId } });
  await tx.orcamentoServico.deleteMany({ where: { orcamentoId } });
}
