/**
 * Análise por categorias no servidor (regras em analise-categorias.ts), só da empresa: os valores do período pela data de
 * "Filtrar período por" (a baixa, sem escolha) e pelas pílulas, com o em aberto, o vencido e o baixado de cada categoria.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, mesAtual, type Periodo } from "@/lib/periodo";
import type { ParamsUrl } from "@/lib/listagem";
import { um } from "@/lib/listagem";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { analiseDaBase, baseDaAnalise, marcadosDaAnalise } from "@/lib/financeiro/analise-base-server";
import { lancamentosDosRegistros, montarAnalise, type AnaliseCategorias } from "@/lib/financeiro/analise-categorias";
import { COR_SEM_CATEGORIA } from "@/lib/financeiro/categoria";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { categoriasDePerda } from "@/lib/financeiro/perdas-dre";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import type { Base } from "@/lib/relatorios/fontes";
import type { FiltroMontado } from "@/lib/relatorios/montador";
import { comCodigoNoNome } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

export interface AnaliseDaEmpresa extends AnaliseCategorias {
  periodo: Periodo;
  /** Os dias do período ("AAAA-MM-DD") */
  dias: { de: string; ate: string };
  base: Base;
  filtros: FiltroMontado[];
}
export interface OpcoesDaAnalise { semFolha?: boolean; comSituacao?: boolean }

/** Os lançamentos da análise por categorias, do período, da data e das pílulas da URL. Sem período, o mês de hoje */
export async function lancamentosDaAnalise(empresaId: string, sp: ParamsUrl, o: OpcoesDaAnalise = {}, agora: Date = new Date(), db: Db = prisma) {
  const periodo = lerPeriodo({ de: um(sp.de), ate: um(sp.ate), mes: um(sp.mes), periodo: um(sp.periodo), ref: um(sp.ref) }, agora);
  const dias = { de: periodo.dias?.de ?? `${mesAtual(agora)}-01`, ate: periodo.dias?.ate ?? hojeBR(agora) };
  const base = baseDaAnalise(sp, "baixa");
  const [a, plano, centros] = await Promise.all([
    analiseDaBase(empresaId, { base, dias, marcados: marcadosDaAnalise(sp), ...o }, agora, db),
    categoriasDaEmpresa(empresaId, db),
    centrosDaEmpresa(empresaId, db).then(comCodigoNoNome),
  ]);
  // As retenções e a perda não são do plano, mas entram na competência com o nome da DRE
  const categorias = [...plano, ...[...categoriasDeRetencao(), ...categoriasDePerda()].filter((c) => !c.grupo).map((c) => ({ id: c.id, nome: c.nome, cor: COR_SEM_CATEGORIA, ativo: true }))];
  return { lancamentos: lancamentosDosRegistros(a.registros), plano, categorias, centros, periodo, dias, base, filtros: a.filtros };
}

export async function analiseCategoriasDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma, semFolha?: boolean): Promise<AnaliseDaEmpresa> {
  const { lancamentos, plano, categorias, centros, ...resto } = await lancamentosDaAnalise(empresaId, sp, { semFolha, comSituacao: true }, agora, db);
  const a = montarAnalise(lancamentos, categorias, centros);
  // Só a categoria do plano abre a lista
  const doPlano = new Set(plano.map((c) => c.id));
  const abre = (l: AnaliseCategorias["receitas"]) => l.map((i) => (i.categoriaId && !doPlano.has(i.categoriaId) ? { ...i, categoriaId: null } : i));
  return { ...a, receitas: abre(a.receitas), despesas: abre(a.despesas), ...resto };
}
