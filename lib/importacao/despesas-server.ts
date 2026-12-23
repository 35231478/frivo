/**
 * Importar despesas por planilha (Contas a pagar) — o servidor: o contexto da empresa (fornecedores, categorias de
 * despesa, centros, contas, as despesas que já existem), a gravação de UMA linha pelo caminho da Nova despesa e, no
 * desfazer do lote, o cancelamento da despesa importada que não teve movimento. Tudo da empresa da sessão. O molde é
 * lib/importacao/receitas-server.
 */
import type { Acao } from "@/lib/permissoes";
import type { MarcarSemCampo } from "@/lib/clientes/escolha-server";
import { marcarFornecedorAoLancar } from "@/lib/clientes/perfis-server";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { PREFIXO_CADASTRO_CLIENTE } from "@/lib/clientes/escolha";
import type { FormaPagamento, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveNome, tipoChave, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { ErroLinha } from "@/lib/importacao/erro-linha";
import { chaveDespesa, chavesDaDespesa, MOTIVO_DESFAZER_DESPESA, OBS_PAGAMENTO_IMPORTADO } from "@/lib/importacao/despesas";
import { porNome } from "@/lib/importacao/receitas-server";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar, fornecedorParaGravar } from "@/lib/ref-empresa";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { estornarPagamentoPagar, registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { motivoNaoCancelarContaPagar } from "@/lib/cadastros/regras-arquivar";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { comMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;

/** O contexto da planilha de despesas: tudo DA EMPRESA da sessão */
export async function carregarContextoDespesas(
  empresaId: string, existentes: Map<string, string>, refs: Record<string, OpcaoRef[]>, mapas: Record<string, Map<string, string>>,
  permitido?: (m: string, a: Acao) => boolean,
) {
  const [fornecedores, categorias, centros, contas, cps] = await Promise.all([
    prisma.fornecedor.findMany({ where: { empresaId }, select: { id: true, nome: true, documento: true, ativo: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true, tipo: true, grupo: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true } }),
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true, padrao: true } }),
    // As despesas que já existem (de qualquer origem; a cancelada não conta: desfeita a importação, dá para importar de novo)
    prisma.contaPagar.findMany({
      where: { empresaId, status: { not: "CANCELADO" }, dataVencimento: { not: null } },
      select: { id: true, numero: true, fornecedorId: true, codigoReferencia: true, descricao: true, valorTotal: true, dataVencimento: true },
    }),
  ]);
  // Fornecedor: o ATIVO, pelo CNPJ/CPF (só os dígitos) ou pelo nome (o seletor da Nova despesa só mostra os ativos)
  const ativos = fornecedores.filter((f) => f.ativo);
  const porDoc = new Map<string, string[]>();
  for (const f of ativos) {
    const d = (f.documento ?? "").replace(/\D/g, "");
    if (d) porDoc.set(d, [...(porDoc.get(d) ?? []), f.id]);
  }
  mapas.fornecedoresDoc = new Map([...porDoc].filter(([, ids]) => ids.length === 1).map(([k, ids]) => [k, ids[0]]));
  mapas.fornecedoresDocAmbiguos = new Map([...porDoc].filter(([, ids]) => ids.length > 1).map(([k, ids]) => [k, String(ids.length)]));
  const porNomeF = new Map<string, string[]>();
  for (const f of ativos) porNomeF.set(chaveNome(f.nome), [...(porNomeF.get(chaveNome(f.nome)) ?? []), f.id]);
  mapas.fornecedoresNome = new Map([...porNomeF].filter(([, ids]) => ids.length === 1).map(([k, ids]) => [k, ids[0]]));
  mapas.fornecedoresNomeAmbiguos = new Map([...porNomeF].filter(([, ids]) => ids.length > 1).map(([k, ids]) => [k, String(ids.length)]));
  mapas.fornecedoresInativos = new Map(fornecedores.filter((f) => !f.ativo).flatMap((f) => {
    const d = (f.documento ?? "").replace(/\D/g, "");
    return [[chaveNome(f.nome), f.nome] as [string, string], ...(d ? [[d, f.nome] as [string, string]] : [])];
  }));
  mapas.nomesFornecedores = new Map(fornecedores.map((f) => [f.id, f.nome]));
  // Cadastro único, fase 2: o CPF/CNPJ de quem é só Cliente também casa; a linha avisa e, ao gravar, o cadastro ganha
  // a etiqueta Fornecedor. Só para quem pode marcar Fornecedor (conferido de novo ao gravar)
  if (permitido && podePerfilFornecedor(permitido)) {
    const soCliente = await prisma.cliente.findMany({
      where: { empresaId, ativo: true, cpfCnpj: { not: null }, OR: [{ fornecedor: null }, { fornecedor: { perfilFornecedor: false } }] },
      select: { id: true, nome: true, cpfCnpj: true },
    });
    for (const c of soCliente) {
      const doc = (c.cpfCnpj ?? "").replace(/\D/g, "");
      if (!doc || mapas.fornecedoresDoc.has(doc) || mapas.fornecedoresDocAmbiguos.has(doc) || mapas.fornecedoresInativos.has(doc)) continue;
      mapas.fornecedoresDoc.set(doc, `${PREFIXO_CADASTRO_CLIENTE}${c.id}`);
      mapas.nomesFornecedores.set(`${PREFIXO_CADASTRO_CLIENTE}${c.id}`, c.nome);
    }
  }

  // Categoria: de despesa (ou "A classificar"), ativa, e não grupo — a regra do seletor da Nova despesa
  const cat = porNome(categorias, (c) => c.ativo && !c.grupo && c.tipo !== "RECEITA",
    (c) => (c.grupo ? "é um grupo: escolha uma categoria dentro dele." : c.tipo === "RECEITA" ? "é uma categoria de receita." : "está inativa."),
    (xs) => (xs.some((x) => x.codigo) ? `Use o código: ${xs.map((x) => x.codigo).filter(Boolean).join(" ou ")}.` : "Renomeie uma delas em Financeiro › Categorias."));
  refs.categoria = cat.opcoes;
  mapas.categoriasAmbiguas = cat.ambiguas;
  mapas.categoriasRecusadas = cat.recusadas;

  const cen = porNome(centros, (c) => c.ativo, () => "está inativo.", () => "Renomeie um deles em Financeiro › Centros de custo.");
  refs.centro_de_custo = cen.opcoes;
  mapas.centrosAmbiguas = cen.ambiguas;
  mapas.centrosRecusadas = cen.recusadas;

  const cb = porNome(contas, (c) => c.ativo, () => "está inativa.", () => "Renomeie uma delas em Contas bancárias.");
  refs.conta_de_pagamento = cb.opcoes;
  mapas.contasAmbiguas = cb.ambiguas;
  mapas.contasRecusadas = cb.recusadas;
  const padrao = contas.find((c) => c.ativo && c.padrao);
  mapas.padroes = new Map(padrao ? [["conta", padrao.id]] : []);

  mapas.numerosCP = new Map();
  for (const c of cps) {
    const ks = chavesDaDespesa(c);
    for (const k of ks) if (!existentes.has(k)) existentes.set(k, c.id);
    if (ks.length) mapas.numerosCP.set(c.id, c.numero);
  }
}

/** A despesa da empresa (não cancelada) que já tem esta chave, entre as do mesmo fornecedor no dia do vencimento */
async function despesaComAChave(db: Tx | typeof prisma, empresaId: string, fornecedorId: string | null, vencimento: string, chave: string) {
  const ini = new Date(`${vencimento}T00:00:00.000Z`);
  const fim = new Date(ini.getTime() + 86_400_000);
  const cs = await db.contaPagar.findMany({
    where: { empresaId, fornecedorId, status: { not: "CANCELADO" }, dataVencimento: { gte: ini, lt: fim } },
    select: { numero: true, fornecedorId: true, codigoReferencia: true, descricao: true, valorTotal: true, dataVencimento: true },
  });
  return cs.find((c) => chavesDaDespesa(c).includes(chave)) ?? null;
}

interface DadosLinhaDespesa {
  fornecedorId?: string; descricao: string; valor: number; vencimento: string; competencia?: string; categoriaId?: string;
  centroCustoId?: string; contaBancariaId?: string; formaPagamento?: FormaPagamento; codigoReferencia?: string;
  observacao?: string; dataPagamento?: string;
}

/**
 * Grava UMA linha: confere de novo as referências na empresa (as mesmas funções da rota da Nova despesa), trava o
 * fornecedor no dia do vencimento (duas rodadas ao mesmo tempo esperam uma pela outra), confere de novo que a despesa
 * não existe e cria pelo caminho da Nova despesa (criarDespesa). Com data do pagamento, registra o pagamento TOTAL
 * pela função do "Informar pagamento" da linha, na mesma transação.
 */
export function gravarDespesa(_l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string, usuarioId: string | null, marcar?: MarcarSemCampo | null) {
  return recusaComo((m) => new ErroLinha(m), () => gravarDespesaSemTrava(_l, dados, empresaId, usuarioId, marcar));
}

async function gravarDespesaSemTrava(_l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string, usuarioId: string | null, marcar?: MarcarSemCampo | null) {
  const d = dados as unknown as DadosLinhaDespesa;
  // Cadastro único, fase 2: quem é só Cliente ganha a etiqueta Fornecedor (com a linha no Histórico) antes da despesa
  if (d.fornecedorId?.startsWith(PREFIXO_CADASTRO_CLIENTE)) {
    if (!marcar?.podeFornecedor) throw new ErroLinha("fornecedor: o cadastro é só Cliente e falta permissão para marcar a etiqueta Fornecedor (Financeiro › Fluxo de caixa).");
    const clienteId = d.fornecedorId.slice(PREFIXO_CADASTRO_CLIENTE.length);
    const r = await prisma.$transaction((tx) => marcarFornecedorAoLancar(tx, { empresaId, usuarioId: marcar.usuarioId, usuarioNome: marcar.usuarioNome }, clienteId, true));
    if (!r.ok) throw new ErroLinha(`fornecedor: ${r.motivo}`);
    d.fornecedorId = r.fornecedorId;
  }
  const fornecedor = await fornecedorParaGravar(d.fornecedorId ?? null, empresaId)
    .catch(() => { throw new ErroLinha("fornecedor: o fornecedor não foi encontrado (ou ficou inativo) nesta empresa. Gere a prévia de novo."); });
  const categoria = await categoriaParaGravar(d.categoriaId ?? null, empresaId, null, "DESPESA");
  const centro = await centroCustoParaGravar(d.centroCustoId ?? null, empresaId);
  const conta = await contaBancariaParaGravar(d.contaBancariaId ?? null, empresaId);
  if (d.dataPagamento && motivoSemConta("pagar", conta.contaBancariaId))
    throw new ErroLinha("conta_de_pagamento: a despesa já paga precisa da conta de pagamento.");
  const autor = usuarioId && (await prisma.usuario.count({ where: { id: usuarioId, empresaId } })) ? usuarioId : null;
  const fornecedorId = fornecedor.fornecedorId ?? null;
  const chave = chaveDespesa({ fornecedorId, codigoReferencia: d.codigoReferencia, descricao: d.descricao, vencimento: d.vencimento, valor: d.valor });

  return prisma.$transaction(async (tx) => {
    // Toda chave leva o fornecedor e o vencimento: a trava por fornecedor e dia cobre as duas (com código e sem)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`despesa-importada:${empresaId}:${fornecedorId ?? "-"}:${d.vencimento}`}))`;
    const ja = await despesaComAChave(tx, empresaId, fornecedorId, d.vencimento, chave);
    if (ja) throw new ErroLinha(`Já lançada: ${ja.numero} (mesmo ${tipoChave(chave)}), enquanto você importava. A planilha só lança despesas novas.`);
    const c = await criarDespesa(tx, {
      empresaId,
      entrada: {
        fornecedorId, favorecido: fornecedor.nome ?? "", fornecedorCnpj: fornecedor.documento ?? null,
        descricao: d.descricao, valor: d.valor, dataVencimento: d.vencimento, dataCompetencia: d.competencia ?? d.vencimento,
        formaPagamento: d.formaPagamento ?? null, contaBancariaId: conta.contaBancariaId ?? null,
        categoriaId: categoria.categoriaId ?? null, centroCustoId: centro.centroCustoId ?? null,
        codigoReferencia: d.codigoReferencia ?? null, observacao: d.observacao ?? null, criadoPorId: autor,
      },
    });
    if (d.dataPagamento)
      await registrarPagamentoPagar(tx, {
        empresaId, contaId: c.id,
        pagamento: {
          valor: d.valor, dataPagamento: new Date(d.dataPagamento), formaPagamento: d.formaPagamento ?? null,
          contaBancariaId: conta.contaBancariaId ?? null, banco: conta.banco ?? null, observacao: OBS_PAGAMENTO_IMPORTADO, usuarioId: autor,
        },
      });
    return { id: c.id, paga: !!d.dataPagamento };
  }, { timeout: 20_000 });
}

/* ───────────────────────── Desfazer o lote ───────────────────────── */

/** O pagamento lançado pela própria importação (o lote é registrado depois de gravar tudo) */
export const pagamentoDaImportacao = (loteEm: Date): Prisma.PagamentoContaPagarWhereInput =>
  ({ observacao: OBS_PAGAMENTO_IMPORTADO, criadoEm: { lte: loteEm } });

/**
 * Desfaz UMA despesa importada (o desfazer já conferiu que ela não teve movimento): estorna o pagamento da própria
 * importação, como o "Estornar pagamento" da linha, e cancela a conta como o Excluir da linha (some da lista e dos
 * totais; o registro e o histórico ficam). Conta lançada não se apaga. Algo fora do lugar → erro, e o desfazer
 * inteiro volta atrás.
 */
export function excluirDespesaImportada(tx: Tx, p: { empresaId: string; contaId: string; loteEm: Date; usuarioId: string | null }) {
  return comMesAberto(tx, p.empresaId, { pagar: { id: p.contaId } }, () => excluirDespesaImportadaSemTrava(tx, p));
}

async function excluirDespesaImportadaSemTrava(tx: Tx, p: { empresaId: string; contaId: string; loteEm: Date; usuarioId: string | null }) {
  const pgs = await tx.pagamentoContaPagar.findMany({
    where: { contaPagarId: p.contaId, contaPagar: { empresaId: p.empresaId }, estornadoEm: null, ...pagamentoDaImportacao(p.loteEm) }, select: { id: true },
  });
  for (const pg of pgs)
    await estornarPagamentoPagar(tx, { empresaId: p.empresaId, contaId: p.contaId, pagamentoId: pg.id, motivo: MOTIVO_DESFAZER_DESPESA, usuarioId: p.usuarioId });
  const conta = await tx.contaPagar.findFirst({ where: { id: p.contaId, empresaId: p.empresaId }, select: { numero: true, status: true } });
  if (!conta) throw new Error("A despesa mudou durante o desfazer. Tente de novo.");
  const motivo = motivoNaoCancelarContaPagar(conta);
  if (motivo) throw new Error(`A despesa ${conta.numero} mudou durante o desfazer (${motivo}). Tente de novo.`);
  const n = await tx.contaPagar.updateMany({
    where: { id: p.contaId, empresaId: p.empresaId, status: { not: "CANCELADO" } },
    data: { status: "CANCELADO", motivoCancelamento: MOTIVO_DESFAZER_DESPESA },
  });
  if (n.count !== 1) throw new Error(`A despesa ${conta.numero} mudou durante o desfazer. Tente de novo.`);
  await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: p.contaId, tipo: "CANCELADA", detalhe: MOTIVO_DESFAZER_DESPESA, usuarioId: p.usuarioId }, tx);
}
