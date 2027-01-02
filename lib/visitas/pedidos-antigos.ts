import { prisma } from "@/lib/prisma";
import { valeParaAVisita } from "@/lib/visitas/confirmacao";

/**
 * A visita foi remarcada ou trocou de horário: os pedidos de confirmação do dia antigo se encerram, e não voltam a valer
 * se ela voltar para ele. O link já diz isso antes, porque confere o dia e a hora a cada abertura (lib/visitas/confirmacao).
 */
export async function encerrarPedidosAntigos(empresaId: string, atividadeId: string, agora = new Date()): Promise<void> {
  const v = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId },
    select: { dataAgendada: true, semHorario: true, confirmacoes: { where: { encerradaEm: null }, select: { id: true, dataAgendada: true, semHorario: true, encerradaEm: true } } },
  });
  const antigos = v?.confirmacoes.filter((p) => !valeParaAVisita(p, v)).map((p) => p.id) ?? [];
  if (antigos.length) await prisma.atividadeConfirmacao.updateMany({ where: { id: { in: antigos }, empresaId, encerradaEm: null }, data: { encerradaEm: agora } });
}
