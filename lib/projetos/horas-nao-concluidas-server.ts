/**
 * AS HORAS DA OS REABERTA QUE TERMINA COMO NÃO CONCLUÍDA (decisão de 01/01): continuam no custo da obra e na Margem.
 * Ao sair como "Não concluída", a visita volta para a Agenda sem início nem fim (lib/pausas/servidor ›
 * naoConcluirAtividade). O que foi trabalhado fica na própria pausa do impedimento: desde quando (`trabalhoDesde`), até o
 * início da pausa, e quem trabalhou. Aqui cada trecho vira uma atividade já encerrada, no formato que o custo lê, com as
 * pausas e o custo por hora congelado da visita. A visita marcada de novo soma as horas novas: os trechos não se cruzam.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient | typeof prisma;

/** O trecho não é a visita: o id dele leva o da pausa junto */
const SEPARADOR = "#";
export const atividadeDoTrecho = (id: string) => id.split(SEPARADOR)[0];

const SELECT_TRECHO = {
  id: true, atividadeId: true, inicio: true, trabalhoDesde: true, trabalhoTecnicoIds: true,
  atividade: { select: { ordemServicoId: true, pausas: { select: { inicio: true, fim: true } }, apontamentosObra: { select: { tecnicoId: true, custoHora: true } } } },
} as const;

/** Os trechos como atividades encerradas. `where`: o recorte (a OS, o período, as pessoas); a visita cancelada fica fora */
export async function trechosNaoConcluidos(db: Db, empresaId: string, where: Prisma.AtividadePausaWhereInput) {
  const l = await db.atividadePausa.findMany({
    where: { AND: [{ empresaId, naoConcluida: true, trabalhoDesde: { not: null }, atividade: { status: { not: "CANCELADA" } } }, where] },
    select: SELECT_TRECHO, orderBy: { inicio: "asc" },
  });
  return l.map((p) => ({
    id: `${p.atividadeId}${SEPARADOR}${p.id}`, ordemServicoId: p.atividade.ordemServicoId, iniciadaEm: p.trabalhoDesde, concluidaEm: p.inicio as Date | null,
    tecnicoId: p.trabalhoTecnicoIds[0] ?? null, tecnicosEquipe: p.trabalhoTecnicoIds.slice(1).map((tecnicoId) => ({ tecnicoId })),
    presentesEm: null, presentes: [] as { tecnicoId: string }[],
    pausas: p.atividade.pausas, apontamentosObra: p.atividade.apontamentosObra,
  }));
}
