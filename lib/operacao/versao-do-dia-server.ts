/**
 * A VERSÃO DO DIA no mapa: muda quando uma atividade, a OS dela ou um "A caminho / Cheguei" muda. O mapa aberto o dia
 * inteiro pergunta só isto a cada minuto e recarrega a página do servidor quando a resposta é outra.
 */
import { prisma } from "@/lib/prisma";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { diaCivilDeChave } from "@/lib/fuso";

export async function versaoDoDia(empresaId: string, dia: string): Promise<string> {
  const { gte, lt } = limitesDoDia(dia);
  const [r] = await prisma.$queryRaw<{ v: string }[]>`
    SELECT concat_ws('|', count(*), max(a.atualizado_em), max(o.atualizado_em),
      (SELECT concat(count(*), '/', max(v.registrado_em)) FROM atividade_avisos v WHERE v.empresa_id = ${empresaId} AND v.dia = ${diaCivilDeChave(dia)}::date)) AS v
    FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id
    WHERE a.empresa_id = ${empresaId} AND ((a.data_agendada >= ${gte} AND a.data_agendada < ${lt}) OR a.status::text = 'EM_ANDAMENTO')`;
  return r?.v ?? "";
}
