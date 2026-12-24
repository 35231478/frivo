import { inicioHojeBR } from "@/lib/fuso";
import { prisma } from "@/lib/prisma";
import { calcularMetricas, metricasPorTecnico, type AtividadeBase, type MetricasApp, type PeriodoDias } from "@/lib/metricas-app/painel";

export interface PainelMetricasApp {
  dias: PeriodoDias;
  total: MetricasApp;
  tecnicos: ReturnType<typeof metricasPorTecnico>;
}

/**
 * As métricas do app de uma empresa nos últimos `dias` (a base: as atividades concluídas no período; ver
 * lib/metricas-app/painel.ts). Tudo pelo `empresaId`: nada de outra empresa entra.
 */
export async function carregarPainelMetricas(empresaId: string, dias: PeriodoDias, agora = new Date()): Promise<PainelMetricasApp> {
  // Dias inteiros de Brasília, com hoje (a regra dos "Últimos N dias" de lib/periodo): o número não muda ao longo do dia
  const desde = inicioHojeBR(agora, 1 - dias);
  const linhas = await prisma.atividadeOs.findMany({
    where: { empresaId, status: "CONCLUIDA", concluidaEm: { gte: desde, lte: agora } },
    select: {
      id: true, ordemServicoId: true, tecnicoId: true, acompanhanteNome: true,
      materiaisCampo: { where: { removidoEm: null }, select: { id: true }, take: 1 },
    },
  });
  const atividades: AtividadeBase[] = linhas.map((a) => ({
    id: a.id, ordemServicoId: a.ordemServicoId, tecnicoId: a.tecnicoId,
    acompanhante: !!a.acompanhanteNome?.trim(), materiais: a.materiaisCampo.length > 0,
  }));
  const ids = atividades.map((a) => a.id);
  const osIds = [...new Set(atividades.map((a) => a.ordemServicoId))];
  const tecnicoIds = [...new Set(atividades.flatMap((a) => (a.tecnicoId ? [a.tecnicoId] : [])))];
  const [medicoes, aceites, tecnicos] = await Promise.all([
    ids.length ? prisma.appMetrica.findMany({
      where: { empresaId, atividadeId: { in: ids } },
      select: { atividadeId: true, tipo: true, equipamentoId: true, toques: true, segundos: true, fotos: true, fotosCorrigidas: true, fimServicoEm: true, concluidoEm: true, registradoEm: true },
    }) : [],
    osIds.length ? prisma.osAceite.findMany({ where: { empresaId, ordemServicoId: { in: osIds }, situacao: "CONFIRMADO" }, select: { ordemServicoId: true } }) : [],
    tecnicoIds.length ? prisma.tecnico.findMany({ where: { empresaId, id: { in: tecnicoIds } }, select: { id: true, nome: true } }) : [],
  ]);
  const comAceite = new Set(aceites.map((a) => a.ordemServicoId));
  return {
    dias,
    total: calcularMetricas(atividades, medicoes, comAceite),
    tecnicos: metricasPorTecnico(atividades, medicoes, comAceite, new Map(tecnicos.map((t) => [t.id, t.nome]))),
  };
}
