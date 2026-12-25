/**
 * DRE e Visão de caixa no servidor (lib/financeiro/dre.ts): só da empresa.
 * - DRE (competência): as linhas da Visão de competência do ano (as mesmas regras da tela de Competência) e as
 *   retenções na fonte das faturas: a receita bruta vai pelo valor da nota e as retenções saem em Deduções (17/12).
 *   A perda de contas a receber sai em linha própria, em Outras despesas, as não operacionais (D-13 e 23/12, lib/financeiro/perdas-dre).
 *   Juros, multa, desconto e tarifa entram na data da baixa, cada um na categoria padrão dele (22/12).
 * - Visão de caixa (realizado): as linhas realizadas do extrato do ano que mexem no saldo, sem transferência e sem
 *   saldo inicial (as mesmas do Fluxo de caixa realizado).
 */
import { prisma } from "@/lib/prisma";
import { anoBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { anosDoSeletor } from "@/lib/financeiro/fluxo-mensal";
import { montarDre, type BaseDre, type Dre, type MovimentoDre } from "@/lib/financeiro/dre";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { movimentosCompetencia, movimentosDoCaixa } from "@/lib/financeiro/dre-centros-server";
import { estruturaDaDre } from "@/lib/financeiro/dre-config-server";
import { comCodigoNoNome } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

export interface DreDaEmpresa extends Dre {
  base: BaseDre;
  anos: number[];
  centro: string | null;
  centros: { id: string; nome: string }[];
}

export function lerAnoDre(v: string | undefined, anoAtual: number): number {
  const n = Number(v);
  return /^\d{4}$/.test(v ?? "") && n >= 2000 && n <= 2100 ? n : anoAtual;
}

/**
 * Os valores do ano, cada um dividido pelo rateio da conta de onde veio (a mesma fonte da DRE por centro de custo):
 * a conta com rateio entra em cada categoria e centro na proporção gravada, e o filtro de centro pega a parte dele.
 */
export async function movimentosDoAno(empresaId: string, base: BaseDre, ano: number, agora: Date, db: Db = prisma): Promise<MovimentoDre[]> {
  return movimentosDaDre(empresaId, base, { de: `${ano}-01-01`, ate: `${ano}-12-31` }, agora, db);
}

/** Os mesmos valores, só dos dias pedidos */
export async function movimentosDaDre(empresaId: string, base: BaseDre, faixa: { de: string; ate: string }, agora: Date, db: Db = prisma): Promise<MovimentoDre[]> {
  return (base === "competencia" ? await movimentosCompetencia(empresaId, faixa, agora, db) : await movimentosDoCaixa(empresaId, faixa, agora, db)).movimentos;
}

export async function dreDaEmpresa(empresaId: string, base: BaseDre, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<DreDaEmpresa> {
  const anoAtual = anoBR(agora);
  const ano = lerAnoDre(um(sp.ano), anoAtual);
  const [movimentos, estrutura, centrosDb] = await Promise.all([
    movimentosDoAno(empresaId, base, ano, agora, db),
    categoriasDaEmpresa(empresaId, db).then((plano) => estruturaDaDre(empresaId, base, plano, db)),
    centrosDaEmpresa(empresaId, db).then(comCodigoNoNome),
  ]);
  const pedido = um(sp.centro) || null;
  const centro = pedido && centrosDb.some((c) => c.id === pedido) ? pedido : null;
  const dre = montarDre({ ano, movimentos, ...estrutura, centro });
  return {
    ...dre, base, anos: anosDoSeletor(anoAtual, ano), centro,
    centros: centrosDb.filter((c) => c.ativo || c.id === centro).map((c) => ({ id: c.id, nome: c.nome })),
  };
}
