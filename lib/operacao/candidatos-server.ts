/** Os dados de "quem pode ir" (lib/operacao/candidatos): competências, ausência e o dia de hoje de cada colaborador de campo */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { atividadesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { SELECT_AUSENCIA } from "@/lib/operacao/ausencia";
import { foraAgora, horarioAgora, type Candidato } from "@/lib/operacao/candidatos";

export async function candidatosDaOs(empresaId: string, osId: string, tipoOsId: string | null, agora: Date = new Date()): Promise<Record<string, Candidato>> {
  const [pessoas, atividades] = await Promise.all([
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true, tipoEquipe: "CAMPO" },
      select: { id: true, especialidades: true, ...SELECT_AUSENCIA, competencias: { where: { id: tipoOsId ?? "" }, select: { id: true } } },
    }),
    // Sem o "Ver só os próprios": sai daqui só o horário, para ninguém ocupado aparecer como livre
    atividadesDoDia(empresaId, {}, chaveDiaBR(agora), agora, { emCurso: true }),
  ]);
  return Object.fromEntries(pessoas.map((p) => [p.id, {
    competente: tipoOsId ? p.competencias.length > 0 : null, especialidades: p.especialidades ?? [], fora: foraAgora(p, agora), ...horarioAgora(atividades, p.id, osId, agora),
  }]));
}
