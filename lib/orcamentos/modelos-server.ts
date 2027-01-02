import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comportamentoDoProduto } from "@/lib/estoque/categoria";
import { semCustoNosMateriais } from "@/lib/orcamentos/estoque-margem";
import { materialAvulso, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { materiaisPadraoDoServico, metrosPadraoDoServico, produtoComoMaterial } from "@/lib/orcamentos/materiais-server";
import { conteudoDoModeloSchema, materiaisDoModelo, type ComposicaoDeHoje, type ItemDoModelo } from "@/lib/orcamentos/modelos";

/** Modelos de orçamento: o banco. Tudo por empresa; a regra é a pura (lib/orcamentos/modelos). */
export const nomeRepetido = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function listaDeModelos(empresaId: string) {
  const l = await prisma.$queryRaw<{ id: string; nome: string; itens: number; atualizadoEm: Date }[]>`
    SELECT id, nome, COALESCE(jsonb_array_length(conteudo -> 'itens'), 0)::int AS itens, atualizado_em AS "atualizadoEm"
    FROM orcamento_modelos WHERE empresa_id = ${empresaId} ORDER BY lower(nome)`;
  return l;
}

export interface LinhaDoModeloNaTela {
  catalogoId: string | null; descricao: string; quantidade: number; valorUnitario: number; valorPadraoCadastro?: number; observacao: string | null;
  pavimento: string | null; ambiente: string | null; ordem: number; metrosLinha?: number | null; metrosPadrao?: number | null; valorMetroAdicional?: number | null; materiais?: MaterialOrcamento[];
}
export interface ModeloNoFormulario {
  id: string; nome: string; prazoExecucao: string | null; garantiaServico: string | null; garantiaPecas: string | null; naoIncluso: string | null; normas: string[];
  servicos: LinhaDoModeloNaTela[]; produtos: LinhaDoModeloNaTela[];
  /** Materiais avulsos que saíram do cadastro: não entram, e a tela diz quais */
  materiaisFora: string[];
}

/**
 * O modelo pronto para o formulário do orçamento novo, com os preços do cadastro de hoje (nos materiais, já os do cliente
 * escolhido; nas linhas, a tela aplica a tabela dele, como em todo item novo). De outra empresa = null.
 */
export async function modeloParaOFormulario(empresaId: string, id: string, { verCusto, clienteId }: { verCusto: boolean; clienteId?: string | null }): Promise<ModeloNoFormulario | null> {
  const modelo = await prisma.orcamentoModelo.findFirst({ where: { id, empresaId } });
  const lido = modelo && conteudoDoModeloSchema.safeParse(modelo.conteudo);
  if (!modelo || !lido?.success) return null;
  const { itens, ...condicoes } = lido.data;
  const ids = (tipo: ItemDoModelo["tipo"]) => [...new Set(itens.flatMap((i) => (i.tipo === tipo && i.catalogoId ? [i.catalogoId] : [])))];
  const select = { id: true, valorPadrao: true } as const;
  const [servicos, produtos] = await Promise.all([
    prisma.servico.findMany({ where: { empresaId, ativo: true, id: { in: ids("SERVICO") } }, select }),
    prisma.produto.findMany({ where: { empresaId, ativo: true, id: { in: ids("PRODUTO") } }, select }),
  ]);
  const precos = new Map([...servicos, ...produtos].map((c) => [c.id, Number(c.valorPadrao ?? 0)]));

  // A composição de cada serviço, uma leitura por serviço, mesmo repetido nas linhas
  const composicoes = new Map<string, ComposicaoDeHoje>();
  for (const s of servicos) {
    const [materiais, metros] = await Promise.all([materiaisPadraoDoServico(empresaId, s.id, clienteId), metrosPadraoDoServico(empresaId, s.id)]);
    composicoes.set(s.id, { materiais: materiais ?? [], metros });
  }
  const avulsos = new Map<string, MaterialOrcamento>();
  for (const pid of new Set(itens.flatMap((i) => i.materiais.flatMap((m) => (m.avulso ? [m.produtoId] : []))))) {
    const r = await produtoComoMaterial(empresaId, pid, clienteId);
    const comportamento = r && comportamentoDoProduto(r.produto);
    if (r && comportamento !== "VENDA_A_PARTE") avulsos.set(pid, materialAvulso({ produtoId: pid, nome: r.produto.nome, unidade: r.produto.unidade, comportamento, valorVendaUnit: r.valorVendaUnit, custoUnit: r.custoUnit }));
  }

  const materiaisFora: string[] = [];
  const linhas = itens.map((l, ordem) => {
    const preco = l.catalogoId ? precos.get(l.catalogoId) : undefined;
    const base: LinhaDoModeloNaTela = {
      // Inativo ou excluído: a linha fica como livre, sem preço
      catalogoId: preco === undefined ? null : l.catalogoId, descricao: l.descricao, quantidade: l.quantidade, valorUnitario: preco ?? 0, ...(preco !== undefined && { valorPadraoCadastro: preco }),
      observacao: l.observacao, pavimento: l.pavimento, ambiente: l.ambiente, ordem,
    };
    if (l.tipo === "PRODUTO") return { tipo: l.tipo, base };
    const r = materiaisDoModelo(l, (base.catalogoId && composicoes.get(base.catalogoId)) || { materiais: [], metros: null }, avulsos);
    materiaisFora.push(...r.fora);
    return { tipo: l.tipo, base: { ...base, ...(r.metros as Partial<LinhaDoModeloNaTela>), ...(r.materiais.length && { materiais: verCusto ? r.materiais : semCustoNosMateriais(r.materiais) }) } as LinhaDoModeloNaTela };
  });
  const de = (tipo: ItemDoModelo["tipo"]) => linhas.flatMap((l) => (l.tipo === tipo ? [l.base] : []));
  return { id: modelo.id, nome: modelo.nome, ...condicoes, servicos: de("SERVICO"), produtos: de("PRODUTO"), materiaisFora: [...new Set(materiaisFora)] };
}
