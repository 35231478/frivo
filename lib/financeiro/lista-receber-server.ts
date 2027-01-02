/**
 * A LISTA de Contas a receber no servidor: o filtro e a ordem da tela num lugar só (PR 8). A página, a planilha
 * (Exportar) e a Relação de contas a receber (PDF) chamam estas funções, para os três nunca divergirem:
 *  - filtroListaReceber: o período (vencimento), o where (whereListaReceber: busca, faixa, Conta, Mais filtros) e a ordem
 *    pedida na URL;
 *  - consultaNaOrdemReceber: a consulta de uma janela (página, ou o teto da planilha/PDF) já na ordem da tela. As colunas
 *    do banco vão no orderBy; "A receber", "Situação" e "Forma" só a regra sabe calcular: ordena os ids do filtro inteiro
 *    (poucos campos) e a janela é buscada por eles (naOrdemDaConsulta devolve as linhas na ordem dos ids).
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { whereListaReceber } from "@/lib/listas/filtros";
import { categoriaDaConta, chaveDaCategoria } from "@/lib/financeiro/categoria";
import { idsDoFiltro, parteDaContaReceber, SELECT_RATEIO_PARTE, somaDasPartesReceber, temFiltroDeClassificacao, type FiltroClassificacao } from "@/lib/financeiro/rateio-parte";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { posicaoNoConjunto } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";
import { ORDEM_NA_REGRA, lerOrdemReceber, ordemNoBanco, ordenarNaRegra, type Direcao, type OrdemReceber } from "@/lib/financeiro/lista-receber";

type SP = Record<string, string | undefined>;

export interface FiltroListaReceber {
  periodo: Periodo;
  where: Prisma.ContaReceberWhereInput;
  ordem: { chave: OrdemReceber; dir: Direcao };
  /** A categoria e o centro do filtro: a conta com rateio mostra e soma só a parte deles (rateio-parte) */
  parte: FiltroClassificacao;
}

/**
 * As contas antigas guardam a categoria só no texto, e a tela mostra a do cadastro com o mesmo nome: os textos que valem
 * pelas categorias do filtro, para a lista filtrada trazer também essas contas.
 */
async function textosDaCategoria(empresaId: string, filtro: string | undefined): Promise<string[]> {
  if (!filtro) return [];
  const [textos, categorias] = await Promise.all([
    prisma.contaReceber.groupBy({ by: ["categoria"], where: { empresaId, excluidaEm: null, categoriaId: null, categoria: { not: null } } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);
  const pedidas = new Set(idsDoFiltro(filtro));
  return textos.flatMap(({ categoria }) => (categoria && categoriaDaConta({ categoria }, categorias) && pedidas.has(chaveDaCategoria({ categoria }, categorias)) ? [categoria] : []));
}

/** O filtro da tela a partir da URL: período pelo vencimento (com "todo o período"), where e ordem */
export async function filtroListaReceber(empresaId: string, sp: SP, agora = new Date()): Promise<FiltroListaReceber> {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const extras = { textosCategoria: await textosDaCategoria(empresaId, sp.categoria) };
  return { periodo, where: await ignorarAcento("ContaReceber", empresaId, whereListaReceber(empresaId, sp, periodo, agora, extras) as Prisma.ContaReceberWhereInput), ordem: lerOrdemReceber(sp), parte: { categoria: sp.categoria, centro: sp.centro } };
}

export interface ConsultaNaOrdem {
  where: Prisma.ContaReceberWhereInput;
  orderBy?: Prisma.ContaReceberOrderByWithRelationInput[];
  skip?: number;
  take?: number;
  /** Ordem pela regra: os ids da janela, na ordem; null = a ordem vem do orderBy */
  ids: string[] | null;
}

/** A consulta da janela [skip, skip + take) na ordem da tela (junte o include/select de quem chama) */
export async function consultaNaOrdemReceber(
  f: Pick<FiltroListaReceber, "where" | "ordem"> & Partial<Pick<FiltroListaReceber, "parte">>, janela: { skip: number; take: number }, agora = new Date(),
): Promise<ConsultaNaOrdem> {
  // Com a parte filtrada na tela, o Total e o A receber ordenam por ela
  const pelaParte = !!f.parte && temFiltroDeClassificacao(f.parte) && (f.ordem.chave === "total" || f.ordem.chave === "aReceber");
  if (!pelaParte && !ORDEM_NA_REGRA.has(f.ordem.chave)) return { where: f.where, orderBy: ordemNoBanco(f.ordem), skip: janela.skip, take: janela.take, ids: null };
  const comSerie = f.ordem.chave === "parcela";
  const doBanco = await prisma.contaReceber.findMany({
    where: f.where, orderBy: ordemNoBanco({ chave: "vencimento", dir: "asc" }),
    select: { id: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, formaPagamento: true, medicaoId: true, projetoId: true, lancamento: { select: { medicaoId: true, projetoId: true } }, rateios: { ...SELECT_RATEIO_PARTE, ...(!pelaParte && { take: 0 }) }, ...(comSerie ? SELECT_SERIE_RECEBER : {}) },
  });
  // A coluna "Parcela": a posição na série, venha de onde vier (a do contrato sai da vigência e da competência)
  const leves = comSerie ? doBanco.map((c) => ({ ...c, parcela: posicaoNoConjunto(serieDaConta(c as ContaDaSerie)) })) : doBanco;
  const linhas = leves.map((c) => ({ ...c, ...(pelaParte && parteDaContaReceber(c, c.rateios, f.parte!)) }));
  const ids = ordenarNaRegra(linhas, f.ordem, agora).slice(janela.skip, janela.skip + janela.take).map((c) => c.id);
  return { where: { AND: [f.where, { id: { in: ids } }] }, ids };
}

/** O total e o que falta receber das contas do filtro, como no card Total (da renegociada, só o que já entrou: o saldo dela está nas contas novas) */
export async function somaDoFiltroReceber(f: Pick<FiltroListaReceber, "where" | "parte">): Promise<{ total: number; aberto: number }> {
  const comParte = temFiltroDeClassificacao(f.parte);
  const [grupos, comRateio] = await Promise.all([
    prisma.contaReceber.groupBy({ by: ["status"], where: comParte ? { AND: [f.where, { rateios: { none: {} } }] } : f.where, _sum: { valor: true, valorRecebido: true } }),
    comParte ? prisma.contaReceber.findMany({ where: { AND: [f.where, { rateios: { some: {} } }] }, select: { status: true, valor: true, valorRecebido: true, rateios: SELECT_RATEIO_PARTE } }) : [],
  ]);
  const partes = somaDasPartesReceber(comRateio, f.parte);
  const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  let total = cent(partes.total), aberto = cent(partes.aberto);
  for (const g of grupos) {
    total += cent(g.status === "RENEGOCIADO" ? g._sum.valorRecebido : g._sum.valor);
    if (g.status === "PREVISTO" || g.status === "A_RECEBER" || g.status === "ATRASADO") aberto += cent(g._sum.valor) - cent(g._sum.valorRecebido);
  }
  return { total: total / 100, aberto: aberto / 100 };
}

/** As linhas na ordem da consulta (na ordem pela regra, a dos ids) */
export function naOrdemDaConsulta<T extends { id: string }>(linhas: T[], ids: string[] | null): T[] {
  if (!ids) return linhas;
  const porId = new Map(linhas.map((l) => [l.id, l]));
  return ids.flatMap((id) => (porId.has(id) ? [porId.get(id)!] : []));
}
