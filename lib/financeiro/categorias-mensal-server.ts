/**
 * Gráfico de receitas e despesas por categoria no servidor (as regras em lib/financeiro/categorias-mensal.ts): os
 * lançamentos da Análise por categorias (lancamentosDaAnalise), só da empresa. Sem período na URL, o ano de hoje.
 */
import { prisma } from "@/lib/prisma";
import { periodoTela, type PeriodoTela } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { lancamentosDaAnalise } from "@/lib/financeiro/analise-categorias-server";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import type { Base } from "@/lib/relatorios/fontes";
import type { FiltroMontado } from "@/lib/relatorios/montador";
import { montarCategoriasMensal, tipoCategoriasDaUrl, type CategoriasMensal } from "@/lib/financeiro/categorias-mensal";

export interface CategoriasMensalDaEmpresa extends CategoriasMensal {
  periodo: PeriodoTela;
  base: Base;
  filtros: FiltroMontado[];
}

export async function categoriasMensalDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma, semFolha?: boolean): Promise<CategoriasMensalDaEmpresa> {
  const semPeriodo = !["mes", "de", "ate", "periodo"].some((k) => um(sp[k]));
  const a = await lancamentosDaAnalise(empresaId, semPeriodo ? { ...sp, periodo: "ano" } : sp, { semFolha }, agora, db);
  const c = montarCategoriasMensal({ lancamentos: a.lancamentos, categorias: a.categorias, meses: mesesDoPeriodo(a.dias.de, a.dias.ate), tipo: tipoCategoriasDaUrl(um(sp.tipo)) });
  return { ...c, periodo: periodoTela(a.periodo), base: a.base, filtros: a.filtros };
}
