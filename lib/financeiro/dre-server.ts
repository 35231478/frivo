/**
 * DRE e Visão de caixa no servidor (lib/financeiro/dre.ts): só da empresa.
 * - DRE (competência): as linhas da Visão de competência do ano (as mesmas regras da tela de Competência) e as
 *   retenções na fonte das faturas: a receita bruta vai pelo valor da nota e as retenções saem em Deduções (17/12).
 * - Visão de caixa (realizado): as linhas realizadas do extrato do ano que mexem no saldo, sem transferência e sem
 *   saldo inicial (as mesmas do Fluxo de caixa realizado).
 */
import { prisma } from "@/lib/prisma";
import { anoBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { foraDosTotais } from "@/lib/financeiro/extrato";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { anosDoSeletor } from "@/lib/financeiro/fluxo-mensal";
import { montarDre, type BaseDre, type Dre, type MovimentoDre } from "@/lib/financeiro/dre";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { categoriasDeRetencao, movimentosDeRetencao } from "@/lib/financeiro/relatorio-retencoes";

export interface DreDaEmpresa extends Dre {
  base: BaseDre;
  anos: number[];
  centro: string | null;
  centros: { id: string; nome: string }[];
  /** O plano da empresa (DRE configurável: a tela Linhas da DRE) */
  categorias: CategoriaFinanceiraOpcao[];
}

export function lerAnoDre(v: string | undefined, anoAtual: number): number {
  const n = Number(v);
  return /^\d{4}$/.test(v ?? "") && n >= 2000 && n <= 2100 ? n : anoAtual;
}

export async function movimentosDoAno(empresaId: string, base: BaseDre, ano: number, agora: Date, db: Db = prisma): Promise<MovimentoDre[]> {
  const faixa = { de: `${ano}-01-01`, ate: `${ano}-12-31` };
  if (base === "competencia") {
    const [c, retencoes] = await Promise.all([competenciaDaEmpresa(empresaId, faixa, agora, db), retencoesDoPeriodo(empresaId, faixa, agora, db)]);
    return [
      ...c.todas.map((l) => ({ tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId })),
      ...movimentosDeRetencao(retencoes),
    ];
  }
  const e = await extratoDaEmpresa(empresaId, faixa, agora, db);
  return e.linhas.filter((l) => l.realizada && l.movimentaSaldo && !foraDosTotais(l))
    .map((l) => ({ tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId }));
}

export async function dreDaEmpresa(empresaId: string, base: BaseDre, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<DreDaEmpresa> {
  const anoAtual = anoBR(agora);
  const ano = lerAnoDre(um(sp.ano), anoAtual);
  const [movimentos, categorias, centrosDb] = await Promise.all([
    movimentosDoAno(empresaId, base, ano, agora, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const pedido = um(sp.centro) || null;
  const centro = pedido && centrosDb.some((c) => c.id === pedido) ? pedido : null;
  // As retenções na fonte entram em Deduções num grupo próprio (só a DRE de competência tem esses movimentos)
  const dre = montarDre({ ano, movimentos, categorias: [...categorias, ...categoriasDeRetencao()], centro });
  return {
    ...dre, base, anos: anosDoSeletor(anoAtual, ano), centro, categorias,
    centros: centrosDb.filter((c) => c.ativo || c.id === centro).map((c) => ({ id: c.id, nome: c.nome })),
  };
}
