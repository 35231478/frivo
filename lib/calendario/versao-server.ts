/**
 * A VERSÃO DA AGENDA num período: um texto curto que muda quando qualquer visita ou OS do período muda (hora, dia, equipe,
 * situação, "A caminho", pausa). A Agenda e a Linha do tempo perguntam por ele de tempos em tempos e só buscam a tela de
 * novo quando ele mudou: dois despachantes veem o mesmo quadro sem recarregar 60 OS a cada pergunta. A visita em andamento
 * conta sempre, porque pode ter atravessado a meia-noite.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export async function versaoDaAgenda(empresaId: string, periodo: { gte: Date; lt: Date }): Promise<string> {
  const { gte, lt } = periodo;
  const [l] = await prisma.$queryRaw<{ v: string }[]>`
    WITH v AS (
      SELECT id, atualizado_em FROM atividades_os WHERE empresa_id = ${empresaId} AND ((data_agendada >= ${gte} AND data_agendada < ${lt}) OR status = 'EM_ANDAMENTO')
    )
    SELECT concat_ws('|',
      (SELECT concat(count(*), ':', max(atualizado_em)) FROM v),
      (SELECT concat(count(*), ':', max(a.registrado_em)) FROM atividade_avisos a JOIN v ON v.id = a.atividade_id),
      (SELECT concat(count(*), ':', count(p.fim), ':', max(p.inicio)) FROM atividade_pausas p JOIN v ON v.id = p.atividade_id),
      (SELECT concat(count(*), ':', max(o.atualizado_em)) FROM ordens_servico o WHERE o.empresa_id = ${empresaId}
        AND ((o.previsao_conclusao >= ${new Date(gte.getTime() - 86_400_000)} AND o.previsao_conclusao < ${lt}) OR o.id IN (SELECT ordem_servico_id FROM atividades_os WHERE id IN (SELECT id FROM v))))
    ) AS v`;
  return createHash("sha1").update(l?.v ?? "").digest("hex").slice(0, 16);
}
