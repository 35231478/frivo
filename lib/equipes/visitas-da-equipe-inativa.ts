/**
 * A VISITA PRESA NA EQUIPE INATIVA (01/01): atrasada, não iniciada e ainda com a equipe que foi inativada. Nada muda
 * sozinho: ela aparece nas Pendências para alguém assumir. A do colaborador inativo já está em "OS sem técnico".
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { inicioHojeBR } from "@/lib/fuso";
import { daOs } from "@/lib/escopo/proprios";
import { STATUS_OS_EM_ABERTO } from "@/lib/os/sem-tecnico";

/** `equipeId`: as atrasadas de uma equipe que ainda vai ser inativada (o aviso antes de confirmar) */
export const whereVisitaDaEquipeInativa = (empresaId: string, agora: Date = new Date(), equipeId?: string) => ({
  empresaId, status: "AGENDADA", dataAgendada: { lt: inicioHojeBR(agora) }, ...(equipeId ? { equipeId } : { equipe: { status: "INATIVA" as const } }),
  AND: [{ ordemServico: { status: { in: [...STATUS_OS_EM_ABERTO] } } }],
}) satisfies Prisma.AtividadeOsWhereInput;

export async function contarVisitasDaEquipeInativa(empresaId: string, agora: Date, escopo: Prisma.OrdemServicoWhereInput = {}) {
  const where = { ...whereVisitaDaEquipeInativa(empresaId, agora), ...daOs(escopo) };
  const [visitasEquipeInativa, antiga] = await Promise.all([
    prisma.atividadeOs.count({ where }),
    prisma.atividadeOs.findFirst({ where, orderBy: { dataAgendada: "asc" }, select: { ordemServicoId: true } }),
  ]);
  return { visitasEquipeInativa, visitaEquipeInativaOsId: antiga?.ordemServicoId ?? null };
}
