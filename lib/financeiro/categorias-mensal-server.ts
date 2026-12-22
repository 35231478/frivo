/**
 * Gráfico de receitas e despesas por categoria no servidor (as regras em lib/financeiro/categorias-mensal.ts): os
 * lançamentos da Análise por categorias (lancamentosDaAnalise), só da empresa. Sem período na URL, o ano de hoje.
 */
import { prisma } from "@/lib/prisma";
import { periodoTela, type PeriodoTela } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { lancamentosDaAnalise } from "@/lib/financeiro/fluxo-caixa-server";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import type { LadoAnalise } from "@/lib/financeiro/analise-categorias";
import { montarCategoriasMensal, tipoCategoriasDaUrl, type CategoriasMensal } from "@/lib/financeiro/categorias-mensal";

export interface CategoriasMensalDaEmpresa extends CategoriasMensal {
  periodo: PeriodoTela;
  lado: LadoAnalise;
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  contasParam: string;
  /** Os nomes das contas escolhidas (o filtro do Exportar); null = todas */
  nomesContas: string | null;
}

export async function categoriasMensalDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<CategoriasMensalDaEmpresa> {
  const semPeriodo = !["mes", "de", "ate", "periodo"].some((k) => um(sp[k]));
  const a = await lancamentosDaAnalise(empresaId, semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, db);
  const c = montarCategoriasMensal({ lancamentos: a.lancamentos, categorias: a.categorias, meses: mesesDoPeriodo(a.dias.de, a.dias.ate), tipo: tipoCategoriasDaUrl(um(sp.tipo)) });
  const ativas = a.contas.filter((x) => x.ativo).map((x) => ({ id: x.id, nome: x.nome }));
  const escolhidas = [...a.escolhidas];
  const nomesContas = a.contasParam ? a.contas.filter((x) => a.escolhidas.has(x.id)).map((x) => x.nome).join(", ") || null : null;
  return { ...c, periodo: periodoTela(a.periodo), lado: a.lado, contas: ativas, escolhidas, contasParam: a.contasParam, nomesContas };
}
