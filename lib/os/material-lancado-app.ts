import { prisma } from "@/lib/prisma";

/**
 * O que o técnico já lançou no app e não se lança de novo: o que baixou do estoque e o material do cliente, somado por
 * produto. O uso antigo, gravado sem baixa (de quando o estoque do veículo desligado só registrava), fica de fora.
 */
export async function lancadosNoApp(empresaId: string, ordemServicoId: string, produtoIds?: string[]): Promise<Map<string, number>> {
  const g = await prisma.atividadeMaterial.groupBy({
    by: ["produtoId"], where: { empresaId, ordemServicoId, removidoEm: null, produtoId: produtoIds ? { in: produtoIds } : { not: null }, OR: [{ baixado: { gt: 0 } }, { doCliente: true }] }, _sum: { quantidade: true },
  });
  return new Map(g.map((x) => [x.produtoId!, Number(x._sum.quantidade ?? 0)]));
}
