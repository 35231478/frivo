/**
 * DE QUEM É A VISITA do contrato (decisão do Edione, 31/12): a que ainda vai acontecer conta para quem atende o contrato; a
 * feita (iniciada ou concluída) fica com quem a fez, mesmo que o contrato passe para outra equipe. É a régua das colunas
 * Visitas no mês e Ocupação do mês, da carga e do "como fica" ao passar.
 *
 * Quem fez é a equipe registrada na OS; com mais de uma, conta para cada uma. Sem equipe na OS, é o colaborador
 * responsável, e a equipe dele: a do contrato, se ele for dela. Sem ninguém registrado, segue o contrato.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { condContratoAtivo } from "@/lib/contratos/vigencia";
import { TIPO_USA_EQUIPE_DO_CONTRATO } from "@/lib/contratos/equipe-preventiva-server";

/** Os tipos de OS que contam como visita da equipe do contrato */
export const tiposQueUsamAEquipe = async (db: Prisma.TransactionClient | typeof prisma, empresaId: string) =>
  (await db.tipoOs.findMany({ where: { empresaId, ...TIPO_USA_EQUIPE_DO_CONTRATO }, select: { id: true } })).map((t) => t.id);

/** Quem atende o contrato: o id da equipe, "t:<id>" do colaborador ou null */
export const quemAtende = (c: { equipePreventivaId: string | null; tecnicoPreventivaId: string | null }) => (c.tecnicoPreventivaId ? `t:${c.tecnicoPreventivaId}` : c.equipePreventivaId);

/** As visitas de alguém num contrato, num mês e num local. `quem` null = contrato sem equipe. `sem` = as que não têm duração na OS */
export interface VisitasDeQuem { quem: string | null; contrato: string; feita: boolean; mes: string; unidade: string | null; visitas: number; equipamentos: number; minutos: number; sem: number }

/** As visitas dos contratos ativos da empresa (ou só de `contratoIds`) agendadas de `de` até antes de `ate`, por quem conta */
export async function visitasPorQuem(empresaId: string, de: Date, ate: Date, contratoIds?: string[]): Promise<{ linhas: VisitasDeQuem[]; tipos: string[] }> {
  const [tipos, contratos, equipes] = await Promise.all([
    tiposQueUsamAEquipe(prisma, empresaId),
    prisma.contrato.findMany({ where: { empresaId, ...condContratoAtivo(), ...(contratoIds && { id: { in: contratoIds } }) }, select: { id: true, equipePreventivaId: true, tecnicoPreventivaId: true } }),
    prisma.equipe.findMany({ where: { empresaId }, select: { id: true, membros: { select: { id: true } } }, orderBy: [{ status: "asc" }, { nome: "asc" }] }),
  ]);
  if (!tipos.length || !contratos.length) return { linhas: [], tipos };
  const doBanco = await prisma.$queryRaw<(Omit<VisitasDeQuem, "quem"> & { fez: string | null })[]>`
    SELECT o.contrato_id AS contrato, v.feita, q.fez, to_char(a.data_agendada AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') AS mes, o.unidade_id AS unidade,
           COUNT(*)::int AS visitas, COALESCE(SUM(e.n), 0)::int AS equipamentos,
           COALESCE(SUM(a.duracao_min) FILTER (WHERE a.duracao_min > 0), 0)::int AS minutos, (COUNT(*) FILTER (WHERE COALESCE(a.duracao_min, 0) <= 0))::int AS sem
      FROM ordens_servico o JOIN atividades_os a ON a.ordem_servico_id = o.id AND a.empresa_id = o.empresa_id
      CROSS JOIN LATERAL (SELECT a.status <> 'AGENDADA'::"StatusAtividade" OR a.iniciada_em IS NOT NULL AS feita) v
      CROSS JOIN LATERAL (
        SELECT a.equipe_id AS fez WHERE v.feita AND a.equipe_id IS NOT NULL
        UNION SELECT ae.equipe_id FROM atividade_equipes ae WHERE v.feita AND ae.atividade_id = a.id
        UNION SELECT 't:' || a.tecnico_id WHERE v.feita AND a.equipe_id IS NULL AND NOT EXISTS (SELECT 1 FROM atividade_equipes ae WHERE ae.atividade_id = a.id)
        UNION SELECT NULL WHERE NOT v.feita
      ) q
      LEFT JOIN LATERAL (SELECT COUNT(*) AS n FROM atividade_equipamentos ae WHERE ae.atividade_id = a.id) e ON TRUE
     WHERE o.empresa_id = ${empresaId} AND o.contrato_id = ANY(${contratos.map((c) => c.id)}::text[]) AND o.status <> 'CANCELADA'::"StatusOS"
       AND a.status <> 'CANCELADA'::"StatusAtividade" AND a.tipo_os_id = ANY(${tipos}::text[])
       AND a.data_agendada >= ${de} AND a.data_agendada < ${ate}
     GROUP BY 1, 2, 3, 4, 5`;
  const equipeDoColaborador = (id: string, atende: string | null) => {
    const dele = equipes.filter((e) => e.membros.some((m) => m.id === id));
    return (dele.find((e) => e.id === atende) ?? dele[0])?.id ?? null;
  };
  const dono = new Map(contratos.map((c) => [c.id, quemAtende(c)]));
  return {
    tipos,
    linhas: doBanco.flatMap(({ fez, ...l }) => {
      const atende = dono.get(l.contrato) ?? null;
      if (!fez) return [{ ...l, quem: atende }];
      const daEquipe = fez.startsWith("t:") && fez !== atende ? equipeDoColaborador(fez.slice(2), atende) : null;
      return [{ ...l, quem: fez }, ...(daEquipe ? [{ ...l, quem: daEquipe }] : [])];
    }),
  };
}
