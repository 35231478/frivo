/**
 * A VERSÃO DE UMA OS: um texto curto que muda quando algo dela muda (campos, visitas, pausas, "A caminho" e "Cheguei", fotos,
 * equipamentos atendidos, checklist, material, adicionais, despesas, anexos, aceite e histórico). A OS aberta pergunta por
 * ele de tempos em tempos e só busca a página de novo quando ele mudou. null = a OS não é desta empresa.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export async function versaoDaOs(empresaId: string, osId: string): Promise<string | null> {
  const [l] = await prisma.$queryRaw<{ existe: boolean; v: string | null }[]>`
    WITH o AS (SELECT id, atualizado_em FROM ordens_servico WHERE id = ${osId} AND empresa_id = ${empresaId}),
         a AS (SELECT id, atualizado_em FROM atividades_os WHERE ordem_servico_id IN (SELECT id FROM o))
    SELECT EXISTS (SELECT 1 FROM o) AS existe, concat_ws('|',
      (SELECT max(atualizado_em) FROM o),
      (SELECT concat(count(*), ':', max(atualizado_em)) FROM a),
      (SELECT concat(count(*), ':', max(x.registrado_em)) FROM atividade_avisos x JOIN a ON a.id = x.atividade_id),
      (SELECT concat(count(*), ':', count(x.fim), ':', max(x.inicio)) FROM atividade_pausas x JOIN a ON a.id = x.atividade_id),
      (SELECT concat(count(*), ':', max(x.criado_em)) FROM fotos_atendimento x JOIN a ON a.id = x.atividade_id),
      (SELECT concat(count(*), ':', count(*) FILTER (WHERE x.feito)) FROM atividade_equipamentos x JOIN a ON a.id = x.atividade_id),
      (SELECT concat(count(*), ':', max(x.atualizado_em)) FROM checklist_respostas x JOIN a ON a.id = x.atividade_id),
      (SELECT concat(count(*), ':', max(x.atualizado_em)) FROM atividade_materiais x JOIN o ON o.id = x.ordem_servico_id),
      (SELECT concat(count(*), ':', max(x.atualizado_em)) FROM servicos_adicionais x JOIN o ON o.id = x.ordem_servico_id),
      (SELECT concat(count(*), ':', max(x.atualizado_em)) FROM despesas_campo x JOIN o ON o.id = x.ordem_servico_id),
      (SELECT concat(count(*), ':', max(x.criado_em)) FROM os_anexos x JOIN o ON o.id = x.ordem_servico_id),
      (SELECT concat(count(*), ':', max(x.atualizado_em)) FROM os_aceites x JOIN o ON o.id = x.ordem_servico_id),
      (SELECT concat(count(*), ':', max(x.criado_em)) FROM os_historico x JOIN o ON o.id = x.ordem_servico_id)
    ) AS v`;
  if (!l?.existe) return null;
  return createHash("sha1").update(l.v ?? "").digest("hex").slice(0, 16);
}
