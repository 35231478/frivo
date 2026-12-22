/**
 * A LISTA de Contas a receber no servidor: o filtro e a ordem da tela num lugar só (PR 8). A página, a planilha
 * (Exportar) e a Relação de contas a receber (PDF) chamam estas funções, para os três nunca divergirem:
 *  - filtroListaReceber: o período (vencimento), o where (whereListaReceber: busca, faixa, Conta, Mais filtros) e a ordem
 *    pedida na URL;
 *  - consultaNaOrdemReceber: a consulta de uma janela (página, ou o teto da planilha/PDF) já na ordem da tela. As colunas
 *    do banco vão no orderBy; "A receber", "Situação" e "Forma" só a regra sabe calcular: ordena os ids do filtro inteiro
 *    (poucos campos) e a janela é buscada por eles (naOrdemDaConsulta devolve as linhas na ordem dos ids).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { whereListaReceber } from "@/lib/listas/filtros";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { posicaoNoConjunto } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";
import { ORDEM_NA_REGRA, lerOrdemReceber, ordemNoBanco, ordenarNaRegra, type Direcao, type OrdemReceber } from "@/lib/financeiro/lista-receber";

type SP = Record<string, string | undefined>;

export interface FiltroListaReceber {
  periodo: Periodo;
  where: Prisma.ContaReceberWhereInput;
  ordem: { chave: OrdemReceber; dir: Direcao };
}

/** O filtro da tela a partir da URL: período pelo vencimento (com "todo o período"), where e ordem */
export function filtroListaReceber(empresaId: string, sp: SP, agora = new Date()): FiltroListaReceber {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  return { periodo, where: whereListaReceber(empresaId, sp, periodo, agora) as Prisma.ContaReceberWhereInput, ordem: lerOrdemReceber(sp) };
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
  f: Pick<FiltroListaReceber, "where" | "ordem">, janela: { skip: number; take: number }, agora = new Date(),
): Promise<ConsultaNaOrdem> {
  if (!ORDEM_NA_REGRA.has(f.ordem.chave)) return { where: f.where, orderBy: ordemNoBanco(f.ordem), skip: janela.skip, take: janela.take, ids: null };
  const comSerie = f.ordem.chave === "parcela";
  const doBanco = await prisma.contaReceber.findMany({
    where: f.where, orderBy: ordemNoBanco({ chave: "vencimento", dir: "asc" }),
    select: { id: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, formaPagamento: true, ...(comSerie ? SELECT_SERIE_RECEBER : {}) },
  });
  // A coluna "Parcela": a posição na série, venha de onde vier (a do contrato sai da vigência e da competência)
  const leves = comSerie ? doBanco.map((c) => ({ ...c, parcela: posicaoNoConjunto(serieDaConta(c as ContaDaSerie)) })) : doBanco;
  const ids = ordenarNaRegra(leves, f.ordem, agora).slice(janela.skip, janela.skip + janela.take).map((c) => c.id);
  return { where: { AND: [f.where, { id: { in: ids } }] }, ids };
}

/** As linhas na ordem da consulta (na ordem pela regra, a dos ids) */
export function naOrdemDaConsulta<T extends { id: string }>(linhas: T[], ids: string[] | null): T[] {
  if (!ids) return linhas;
  const porId = new Map(linhas.map((l) => [l.id, l]));
  return ids.flatMap((id) => (porId.has(id) ? [porId.get(id)!] : []));
}
