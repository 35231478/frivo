import { prisma } from "@/lib/prisma";
import { notaDaOs } from "./notas";

/** A situação e a visita das poucas OS que a pesquisa do topo mostra: a em curso ou a próxima marcada; sem ela, a última */
export async function notasDasOs(empresaId: string, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const lista = await prisma.ordemServico.findMany({
    where: { empresaId, id: { in: ids } },
    select: {
      id: true, status: true, dataConclusao: true,
      atividades: { where: { status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, dataAgendada: { not: null } }, orderBy: { dataAgendada: "asc" }, take: 1, select: { dataAgendada: true, semHorario: true } },
    },
  });
  return new Map(lista.map((o) => {
    const v = o.atividades[0];
    return [o.id, notaDaOs({ status: o.status, conclusao: o.dataConclusao, visita: v?.dataAgendada ? { quando: v.dataAgendada, semHorario: v.semHorario } : null })];
  }));
}
