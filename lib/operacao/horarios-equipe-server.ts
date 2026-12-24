import { prisma } from "@/lib/prisma";
import type { QuemVe } from "@/lib/escopo/proprios";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { atividadesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { horariosDaEquipe, type HorarioDaPessoa } from "@/lib/operacao/horarios-equipe";

/** Os horários do dia de quem é de campo e está ativo (lib/operacao/horarios-equipe). Só nome, foto e jornada saem da ficha. */
export async function carregarHorariosDaEquipe(empresaId: string, quem: QuemVe, dia: string, agora = new Date()): Promise<(HorarioDaPessoa & { foto: string | null })[]> {
  const [atividades, pessoas] = await Promise.all([
    atividadesDoDia(empresaId, quem, dia, agora, { emCurso: true }),
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true, tipoEquipe: "CAMPO" }, orderBy: { nome: "asc" },
      select: { id: true, nome: true, statusColaborador: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true },
    }),
  ]);
  const fotos = await fotosDosColaboradores(pessoas.map((p) => p.id));
  return horariosDaEquipe(pessoas, atividades, dia).map((h) => ({ ...h, foto: fotos.get(h.id) ?? null }));
}
