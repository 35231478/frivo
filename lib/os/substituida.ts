import { prisma } from "@/lib/prisma";

/** O histórico da OS cancelada cujo orçamento gerou outra no lugar (lib/orcamentos/gerar-os-server) */
export const ACAO_OS_SUBSTITUIDA = "OS substituída";

/**
 * A OS cancelada que foi substituída não reabre: os itens do orçamento já estão na OS nova, e as duas abertas cobrariam
 * o mesmo serviço. Retorna o motivo, ou null quando pode reabrir.
 */
export async function motivoNaoReabrirCancelada(osId: string): Promise<string | null> {
  const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: osId, acao: ACAO_OS_SUBSTITUIDA }, orderBy: { criadoEm: "desc" }, select: { detalhes: true } });
  return h ? `Esta OS foi substituída e não reabre. ${h.detalhes ?? ""}`.trim() : null;
}
