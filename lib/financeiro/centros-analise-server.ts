/**
 * Análise por centros de custo e Lançamentos por categoria e centro no servidor (regras em centros-analise.ts e
 * centros-lancamentos.ts): só da empresa. Os dois leem de analise-base-server.ts, com a data de "Filtrar período por" e
 * as pílulas. Sem período na URL, o ano de hoje (o saldo mês a mês precisa de mais de um mês).
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela, type PeriodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { analiseDaBase, baseDaAnalise, marcadosDaAnalise } from "@/lib/financeiro/analise-base-server";
import { categoriasDePerda } from "@/lib/financeiro/perdas-dre";
import type { Base } from "@/lib/relatorios/fontes";
import { SEM, type FiltroMontado } from "@/lib/relatorios/montador";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import { BASE_CENTROS, montarAnaliseCentros, type AnaliseCentros } from "@/lib/financeiro/centros-analise";
import { SEM_CATEGORIA, montarLancamentosCentros } from "@/lib/financeiro/centros-lancamentos";
import { SEM_CENTRO_ID } from "@/lib/financeiro/dre-centros";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { juntarFolhaDosCentros } from "@/lib/financeiro/sigilo-folha";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import { comCodigoNoNome } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

export interface AnaliseCentrosDaEmpresa extends AnaliseCentros {
  periodo: PeriodoTela;
  comRateio: number;
  base: Base;
  filtros: FiltroMontado[];
}

/** O período da tela (o ano sem nada na URL) e os dias fechados (o intervalo aberto vai até o fim do ano) */
export function periodoDoRelatorioAnual(sp: ParamsUrl, agora: Date) {
  const semPeriodo = !["mes", "de", "ate", "periodo"].some((k) => um(sp[k]));
  const periodo = lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora);
  const hoje = hojeBR(agora);
  const de = periodo.dias?.de ?? `${(periodo.dias?.ate ?? hoje).slice(0, 4)}-01-01`;
  const ate = periodo.dias?.ate ?? (de <= hoje ? hoje : `${de.slice(0, 4)}-12-31`);
  return { periodo, dias: { de, ate } };
}

/** O endereço antigo com `centro` e `categoria` vira a pílula; o centro que não é da empresa vale como todos */
async function pedido(empresaId: string, sp: ParamsUrl, agora: Date, db: Db) {
  const { periodo, dias } = periodoDoRelatorioAnual(sp, agora);
  const [centros, plano] = await Promise.all([
    centrosDaEmpresa(empresaId, db).then(comCodigoNoNome),
    categoriasDaEmpresa(empresaId, db),
  ]);
  const categorias = [...plano, ...categoriasDeRetencao(), ...categoriasDePerda()].filter((c) => !c.grupo);
  const marcados = marcadosDaAnalise(sp), centro = um(sp.centro), categoria = um(sp.categoria);
  if (!marcados.centro && centro) {
    if (centro === SEM || centro === SEM_CENTRO_ID) marcados.centro = [SEM];
    else if (centros.some((c) => c.id === centro)) marcados.centro = [centro];
  }
  if (!marcados.categoria && categoria) {
    if (categoria === SEM_CATEGORIA) marcados.categoria = [SEM];
    else if (categorias.some((c) => c.id === categoria)) marcados.categoria = [categoria];
  }
  return { periodo, dias, centros, categorias, marcados, base: baseDaAnalise(sp, BASE_CENTROS) };
}

export async function analiseCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma, semFolha?: boolean): Promise<AnaliseCentrosDaEmpresa> {
  const { periodo, dias, centros, categorias, marcados, base } = await pedido(empresaId, sp, agora, db);
  const { registros, filtros, comRateio } = await analiseDaBase(empresaId, { base, dias, marcados, semFolha, comSituacao: true }, agora, db);
  return { ...montarAnaliseCentros({ registros, centros, categorias, meses: mesesDoPeriodo(dias.de, dias.ate) }), periodo: periodoTela(periodo), comRateio, base, filtros };
}

/**
 * Lançamentos por categoria e centro de custo (centros-lancamentos.ts): os mesmos valores da Análise, com a origem de
 * cada um. A tela pagina; o Exportar leva tudo. `semFolha`: sem a permissão Custo de pessoal, a folha sai somada por
 * categoria e centro.
 */
export async function lancamentosCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, o: { exportar?: boolean; semFolha?: boolean } = {}, agora: Date = new Date(), db: Db = prisma) {
  const { periodo, dias, centros, categorias, marcados, base } = await pedido(empresaId, sp, agora, db);
  const [a, folha] = await Promise.all([analiseDaBase(empresaId, { base, dias, marcados, semFolha: o.semFolha }, agora, db), folhaOculta(empresaId, o.semFolha, db)]);
  const l = montarLancamentosCentros({ movimentos: juntarFolhaDosCentros(a.registros.map((r) => r.m), folha), categorias, centros, tipo: um(sp.tipo) || null });
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = o.exportar ? 1 : paginaValida(pedida, porPagina, l.linhas.length);
  return {
    ...l, base, pilulas: a.filtros, periodo: periodoTela(periodo), linhasTotal: l.linhas.length, pagina, porPagina,
    linhas: o.exportar ? l.linhas : l.linhas.slice((pagina - 1) * porPagina, pagina * porPagina),
  };
}
