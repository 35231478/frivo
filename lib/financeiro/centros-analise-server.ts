/**
 * Análise por centros de custo no servidor (as regras em lib/financeiro/centros-analise.ts): só da empresa. Os
 * movimentos são os da DRE por centro de custo (movimentosPorCentro: a competência das contas e as retenções, com o
 * rateio). Sem período na URL, o ano de hoje (o saldo mês a mês precisa de mais de um mês).
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela, type PeriodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { movimentosPorCentro } from "@/lib/financeiro/dre-centros-server";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import { montarAnaliseCentros, type AnaliseCentros } from "@/lib/financeiro/centros-analise";
import { montarLancamentosCentros } from "@/lib/financeiro/centros-lancamentos";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { juntarFolhaDosCentros } from "@/lib/financeiro/sigilo-folha";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";

export interface AnaliseCentrosDaEmpresa extends AnaliseCentros {
  periodo: PeriodoTela;
  comRateio: number;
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

export async function analiseCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<AnaliseCentrosDaEmpresa> {
  const { periodo, dias } = periodoDoRelatorioAnual(sp, agora);
  const [{ movimentos, comRateio }, centros] = await Promise.all([
    movimentosPorCentro(empresaId, { ...periodo, dias }, agora, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const a = montarAnaliseCentros({ movimentos, centros, meses: mesesDoPeriodo(dias.de, dias.ate), centro: um(sp.centro) || null });
  return { ...a, periodo: periodoTela(periodo), comRateio };
}

/**
 * Lançamentos por categoria e centro de custo (centros-lancamentos.ts): os mesmos movimentos da Análise, com a origem
 * de cada um. Os nomes das categorias são os do plano da empresa e os das retenções. A tela pagina; o Exportar leva tudo.
 * `semFolha`: sem a permissão Custo de pessoal, a folha sai somada por categoria e centro.
 */
export async function lancamentosCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, o: { exportar?: boolean; semFolha?: boolean } = {}, agora: Date = new Date(), db: Db = prisma) {
  const { periodo, dias } = periodoDoRelatorioAnual(sp, agora);
  const [{ movimentos }, folha, categorias, centros] = await Promise.all([
    movimentosPorCentro(empresaId, { ...periodo, dias }, agora, db),
    folhaOculta(empresaId, o.semFolha, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  const l = montarLancamentosCentros({
    movimentos: juntarFolhaDosCentros(movimentos, folha), categorias: [...categorias, ...categoriasDeRetencao()], centros,
    centro: um(sp.centro) || null, categoria: um(sp.categoria) || null, tipo: um(sp.tipo) || null,
  });
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = o.exportar ? 1 : paginaValida(pedida, porPagina, l.linhas.length);
  return {
    ...l, periodo: periodoTela(periodo), linhasTotal: l.linhas.length, pagina, porPagina,
    linhas: o.exportar ? l.linhas : l.linhas.slice((pagina - 1) * porPagina, pagina * porPagina),
  };
}
