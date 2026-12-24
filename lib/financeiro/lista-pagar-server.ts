/**
 * O que o filtro da lista de Contas a pagar busca antes de montar o where (P6): as contas de despesa de veículo. O
 * documento do veículo guarda o id da conta sem FK (lib/veiculos/despesas-server), então a origem "Despesa de
 * veículo" (e o "Lançamento manual", que a exclui) precisa dos ids. Só busca quando a origem pede.
 * P8: o filtro e a ordem da tela num lugar só (fim do arquivo).
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { origemPedeVeiculo } from "@/lib/financeiro/lista-pagar";
import type { Prisma } from "@prisma/client";
import { idsDasContasDeVeiculo } from "@/lib/veiculos/despesas-server";
import { soPrevisto, whereListaPagar, type ExtrasPagar } from "@/lib/listas/filtros";
import { previsoesDeCompra } from "@/lib/compras/previsao-server";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { contasDoFiltro } from "@/lib/financeiro/lista-receber";
import { SEM_CLASSIFICACAO, idsDoFiltro, parteDaContaPagar, SELECT_RATEIO_PARTE, somaDasPartesPagar, temFiltroDeClassificacao, type FiltroClassificacao } from "@/lib/financeiro/rateio-parte";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { ORDEM_NA_REGRA_PAGAR, lerOrdemPagar, ordemNoBancoPagar, ordenarNaRegraPagar, type Direcao, type OrdemPagar } from "@/lib/financeiro/lista-pagar";
import { filtroIdentificaPessoa } from "@/lib/financeiro/sigilo-folha";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { exigeAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
export { naOrdemDaConsulta } from "@/lib/financeiro/lista-receber-server";

export async function extrasDoFiltroPagar(empresaId: string, sp: { origem?: string }): Promise<ExtrasPagar> {
  if (!origemPedeVeiculo(sp.origem)) return {};
  return { idsVeiculo: await idsDasContasDeVeiculo(empresaId) };
}

/* ───────── A lista no servidor: o filtro e a ordem da tela num lugar só (P8) ───────── */
/*
 * A página, a planilha (Exportar) e a Relação de contas a pagar (PDF) chamam estas funções, para os três nunca
 * divergirem (o mesmo desenho do receber, lib/financeiro/lista-receber-server):
 *  - filtroListaPagar: o período (vencimento), o where (whereListaPagar: busca, faixa, Conta, Mais filtros, com os ids
 *    das contas de veículo quando a origem pede) e a ordem pedida na URL;
 *  - consultaNaOrdemPagar: a consulta de uma janela já na ordem da tela. As colunas do banco vão no orderBy; Pagamento,
 *    A pagar, Situação e Forma só a regra sabe calcular: ordena os ids do filtro inteiro (poucos campos) e a janela é
 *    buscada por eles (naOrdemDaConsulta devolve as linhas na ordem dos ids).
 */

type SP = Record<string, string | undefined>;

export interface FiltroListaPagar {
  periodo: Periodo;
  where: Prisma.ContaPagarWhereInput;
  /** Só a folha do mesmo filtro, para quem não pode ver os lançamentos dela; null = nada a juntar */
  folha: Prisma.ContaPagarWhereInput | null;
  ordem: { chave: OrdemPagar; dir: Direcao };
  /** A categoria e o centro do filtro: a conta com rateio mostra e soma só a parte deles (rateio-parte) */
  parte: FiltroClassificacao;
}

export async function filtroListaPagar(empresaId: string, sp: SP, agora = new Date(), semFolha = false): Promise<FiltroListaPagar> {
  // O link da aba Aguardando aprovação, com a exigência já desligada, abre a lista inteira
  if (sp.aprovacao && !(await exigeAprovacao(empresaId))) sp = { ...sp, aprovacao: undefined };
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const where = await ignorarAcento("ContaPagar", empresaId, whereListaPagar(empresaId, sp, periodo, agora, await extrasDoFiltroPagar(empresaId, sp)) as Prisma.ContaPagarWhereInput);
  const ordem = lerOrdemPagar(sp);
  const parte = { categoria: sp.categoria, centro: sp.centro };
  if (!semFolha) return { periodo, where, folha: null, ordem, parte };
  const c = await condicoesDaFolha(empresaId);
  // Com um filtro que aponta a pessoa ou o valor dela, a folha não entra nem somada
  return { periodo, where: { AND: [where, c.semFolha] }, folha: filtroIdentificaPessoa(sp) ? null : { AND: [where, c.folha] }, ordem, parte };
}

export interface ResumoDaFolha { quantidade: number; total: number; pago: number; aberto: number }

/**
 * A linha "Folha de pagamento" da lista: quantos lançamentos e a soma deles, no mesmo filtro; null = nenhum.
 * Com categoria ou centro no filtro, a folha com rateio soma só a parte filtrada, como as outras contas (rateio-parte).
 */
export async function resumoDaFolha(f: Pick<FiltroListaPagar, "folha"> & Partial<Pick<FiltroListaPagar, "parte">>): Promise<ResumoDaFolha | null> {
  if (!f.folha) return null;
  if (f.parte && temFiltroDeClassificacao(f.parte)) {
    const contas = await prisma.contaPagar.findMany({ where: f.folha, select: { status: true, valorTotal: true, valorPago: true, saldoRestante: true, rateios: SELECT_RATEIO_PARTE } });
    if (!contas.length) return null;
    const soma = somaDasPartesPagar(contas, f.parte);
    const pago = contas.reduce((s, c) => s + Math.round(Number((parteDaContaPagar(c, c.rateios, f.parte!) ?? c).valorPago ?? 0) * 100), 0) / 100;
    return { quantidade: contas.length, total: soma.total, pago, aberto: soma.aberto };
  }
  const [t, a] = await Promise.all([
    prisma.contaPagar.aggregate({ where: f.folha, _sum: { valorTotal: true, valorPago: true }, _count: { _all: true } }),
    prisma.contaPagar.aggregate({ where: { AND: [f.folha, { status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } }] }, _sum: { saldoRestante: true } }),
  ]);
  if (!t._count._all) return null;
  return { quantidade: t._count._all, total: Number(t._sum.valorTotal ?? 0), pago: Number(t._sum.valorPago ?? 0), aberto: Number(a._sum.saldoRestante ?? 0) };
}

export interface ResumoDasCompras { quantidade: number; total: number }
/** O nome da linha na lista e na planilha */
export const ROTULO_COMPRAS_PREVISTAS = "Pedidos de compra em aberto";
/** Os filtros do Previsto do Fluxo de caixa; com outro (fornecedor, forma, situação…), o pedido, que ainda não é conta, não entra */
const FILTROS_DO_PREVISTO = new Set(["periodo", "previsto", "prevDe", "prevAte", "categoria", "centro", "contas", "ordem", "dir", "pagina", "porPagina", "conta", "painel"]);

/**
 * A linha "Pedidos de compra em aberto" da lista aberta pelo Previsto do Fluxo de caixa (`previsto=1`): o pedido entra no
 * previsto de lá antes de virar conta a pagar, e aqui vai somado, para o total ser o valor clicado; null = nada a somar.
 */
export async function comprasDoPrevisto(empresaId: string, sp: SP): Promise<ResumoDasCompras | null> {
  if (!soPrevisto(sp) || !sp.prevDe || !sp.prevAte || Object.entries(sp).some(([k, v]) => v && !FILTROS_DO_PREVISTO.has(k))) return null;
  const contas = contasDoFiltro(sp.contas), categorias = idsDoFiltro(sp.categoria), centros = idsDoFiltro(sp.centro);
  const parcelas = (await previsoesDeCompra(empresaId, sp.prevAte)).filter((c) => c.dia >= sp.prevDe! && (!contas || contas.includes(c.contaBancariaId ?? CONTA_EM_BRANCO))
    && (!categorias.length || categorias.includes(c.categoriaId ?? SEM_CLASSIFICACAO)) && (!centros.length || centros.includes(c.centroCustoId ?? SEM_CLASSIFICACAO)));
  if (!parcelas.length) return null;
  return { quantidade: new Set(parcelas.map((c) => c.pedidoId)).size, total: parcelas.reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100 };
}

export interface ConsultaNaOrdemPagar {
  where: Prisma.ContaPagarWhereInput;
  orderBy?: Prisma.ContaPagarOrderByWithRelationInput[];
  skip?: number;
  take?: number;
  /** Ordem pela regra: os ids da janela, na ordem; null = a ordem vem do orderBy */
  ids: string[] | null;
}

/** A consulta da janela [skip, skip + take) na ordem da tela (junte o include/select de quem chama) */
export async function consultaNaOrdemPagar(
  f: Pick<FiltroListaPagar, "where" | "ordem"> & Partial<Pick<FiltroListaPagar, "parte">>, janela: { skip: number; take: number }, agora = new Date(),
): Promise<ConsultaNaOrdemPagar> {
  // Com a parte filtrada na tela, o Total e o A pagar ordenam por ela
  const pelaParte = !!f.parte && temFiltroDeClassificacao(f.parte) && (f.ordem.chave === "total" || f.ordem.chave === "aPagar");
  if (!pelaParte && !ORDEM_NA_REGRA_PAGAR.has(f.ordem.chave)) {
    return { where: f.where, orderBy: ordemNoBancoPagar(f.ordem) as Prisma.ContaPagarOrderByWithRelationInput[], skip: janela.skip, take: janela.take, ids: null };
  }
  const comSerie = f.ordem.chave === "parcela";
  const doBanco = await prisma.contaPagar.findMany({
    where: f.where, orderBy: ordemNoBancoPagar({ chave: "vencimento", dir: "asc" }) as Prisma.ContaPagarOrderByWithRelationInput[],
    select: {
      id: true, status: true, saldoRestante: true, dataVencimento: true, dataPagamento: true, previsaoPagamento: true, formaPagamento: true, agendadoEm: true, valorTotal: true, valorPago: true,
      rateios: { ...SELECT_RATEIO_PARTE, ...(!pelaParte && { take: 0 }) },
      ...(comSerie ? { empresaId: true, parcelaNumero: true, recorrenciaId: true } : {}),
    },
  });
  // A coluna "Parcela": o número da parcela ou da duplicata; na repetição, o da ocorrência (o mesmo "5/12" da lista)
  let leves: (typeof doBanco[number] & { parcela?: number | null })[] = doBanco;
  if (comSerie && doBanco.length) {
    const linhas = doBanco as (typeof doBanco[number] & { empresaId: string; parcelaNumero: number | null; recorrenciaId: string | null })[];
    const repeticao = await numerosDaRepeticao(linhas[0].empresaId, linhas);
    leves = linhas.map((c) => ({ ...c, parcela: c.parcelaNumero ?? repeticao.get(c.id)?.numero ?? null }));
  }
  const linhas = leves.map((c) => ({ ...c, ...(pelaParte && parteDaContaPagar(c, c.rateios, f.parte!)) }));
  const ids = ordenarNaRegraPagar(linhas, f.ordem, agora).slice(janela.skip, janela.skip + janela.take).map((c) => c.id);
  return { where: { AND: [f.where, { id: { in: ids } }] }, ids };
}

/** O total e o que falta pagar das contas do filtro (com categoria ou centro, só a parte filtrada da conta com rateio) */
export async function somaDoFiltroPagar(f: Pick<FiltroListaPagar, "where" | "parte">): Promise<{ total: number; pago: number; aberto: number }> {
  const comParte = temFiltroDeClassificacao(f.parte);
  const [grupos, comRateio] = await Promise.all([
    prisma.contaPagar.groupBy({ by: ["status"], where: comParte ? { AND: [f.where, { rateios: { none: {} } }] } : f.where, _sum: { valorTotal: true, valorPago: true, saldoRestante: true } }),
    comParte ? prisma.contaPagar.findMany({ where: { AND: [f.where, { rateios: { some: {} } }] }, select: { status: true, valorTotal: true, valorPago: true, saldoRestante: true, rateios: SELECT_RATEIO_PARTE } }) : [],
  ]);
  const partes = somaDasPartesPagar(comRateio, f.parte);
  const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  let total = cent(partes.total), pago = cent(partes.pago), aberto = cent(partes.aberto);
  for (const g of grupos) {
    total += cent(g._sum.valorTotal);
    pago += cent(g._sum.valorPago);
    if (g.status === "PENDENTE" || g.status === "PAGO_PARCIAL" || g.status === "VENCIDO") aberto += cent(g._sum.saldoRestante);
  }
  return { total: total / 100, pago: pago / 100, aberto: aberto / 100 };
}

/**
 * O que falta pagar do filtro em cada conta bancária, da maior para a menor; as sem conta de pagamento por último. O
 * filtro de Conta da barra não entra: escolher uma não some com as outras. A conta padrão não é presumida.
 */
export async function aPagarPorConta(empresaId: string, sp: Parameters<typeof filtroListaPagar>[1], agora: Date, semFolha: boolean): Promise<{ id: string | null; nome: string; quantidade: number; aberto: number }[]> {
  const { where } = await filtroListaPagar(empresaId, { ...sp, contas: undefined }, agora, semFolha);
  const grupos = await prisma.contaPagar.groupBy({
    by: ["contaBancariaId"], where: { AND: [where, { status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] } }] }, _sum: { saldoRestante: true }, _count: { _all: true },
  });
  const ids = grupos.flatMap((g) => g.contaBancariaId ?? []);
  const nomes = new Map((ids.length ? await prisma.contaBancaria.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } }) : []).map((c) => [c.id, c.nome]));
  return grupos
    .map((g) => ({ id: g.contaBancariaId, nome: g.contaBancariaId ? nomes.get(g.contaBancariaId) ?? "Conta" : "Sem conta", quantidade: g._count._all, aberto: Number(g._sum.saldoRestante ?? 0) }))
    .sort((a, b) => Number(!a.id) - Number(!b.id) || b.aberto - a.aberto || a.nome.localeCompare(b.nome));
}
