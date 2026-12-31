/**
 * O CHOQUE DE HORÁRIO de quem executa, no servidor: as outras visitas marcadas no dia que cruzam a hora escolhida. Uma conta
 * só para arrastar na Agenda (app/api/ordens/[id]) e para o aceite da solicitação (app/api/solicitacoes/[id]/aceitar).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, partesBR } from "@/lib/fuso";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { conflitosNoHorario, type VisitaMarcada } from "@/lib/linha-do-tempo/regras";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { rotuloDaOs } from "@/lib/os/rotulo";

export async function conflitosDosExecutores(
  db: Prisma.TransactionClient | typeof prisma, empresaId: string,
  v: { executores: readonly (string | null | undefined)[]; quando: Date; duracaoMin: number | null; /** A própria visita */ exceto?: string },
): Promise<VisitaMarcada[]> {
  const executores = [...new Set(v.executores.filter((x): x is string => !!x))];
  if (!executores.length) return [];
  const outras = await visitasDosTecnicosNoDia(db, empresaId, executores, limitesDoDia(chaveDiaBR(v.quando)), v.exceto);
  const p = partesBR(v.quando);
  return conflitosNoHorario(
    outras.map((o) => { const q = partesBR(o.dataAgendada!); return { id: o.id, inicioMin: q.hora * 60 + q.minuto, duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.ordemServico.numero) }; }),
    p.hora * 60 + p.minuto, v.duracaoMin,
  );
}
