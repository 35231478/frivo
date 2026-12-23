/** O sino dos boletos do Inter a conferir (lib/financeiro/boleto-pedido). Separado da emissão: o sino não carrega o banco */
import { prisma } from "@/lib/prisma";
import { condPedidoComAtencao, pedidoConfirmadoNoAmbiente } from "@/lib/financeiro/boleto-pedido";

export const SEM_BOLETOS_A_CONFERIR = { boletosAConferir: 0, boletoAConferirId: null as string | null };

export async function contarBoletosAConferir(empresaId: string, agora = new Date()): Promise<typeof SEM_BOLETOS_A_CONFERIR> {
  if (!pedidoConfirmadoNoAmbiente()) return SEM_BOLETOS_A_CONFERIR;
  // Chave da empresa desligada (o padrão): nem consulta as contas
  const i = await prisma.integracaoInter.findUnique({ where: { empresaId }, select: { boletoConfirmar: true } });
  if (!i?.boletoConfirmar) return SEM_BOLETOS_A_CONFERIR;
  const where = { empresaId, excluidaEm: null, ...condPedidoComAtencao(agora) };
  const [total, ultima] = await Promise.all([
    prisma.contaReceber.count({ where }),
    prisma.contaReceber.findFirst({ where, orderBy: [{ boletoPedidoEm: { sort: "desc", nulls: "last" } }, { id: "asc" }], select: { id: true } }),
  ]);
  return { boletosAConferir: total, boletoAConferirId: ultima?.id ?? null };
}
