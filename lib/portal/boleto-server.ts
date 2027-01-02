import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { contaDoToken, conferirTokenDoBoleto } from "@/lib/financeiro/boleto-link";

/**
 * Quem abriu a página do boleto está no portal DESTE cliente? Só então a página mostra "Voltar ao portal" (como no
 * orçamento e no aceite do serviço). Lê a conta e confere a assinatura do link; não toca no boleto.
 */
export async function clienteNoPortalDoBoleto(token: string): Promise<boolean> {
  const user = (await getPortalSession().catch(() => null))?.user, id = user && contaDoToken(token);
  if (!user || !id) return false;
  const c = await prisma.contaReceber.findFirst({ where: { id, empresaId: user.empresaId, clienteId: user.clienteId }, select: { boletoId: true } });
  return !!c?.boletoId && conferirTokenDoBoleto(token, c.boletoId);
}
