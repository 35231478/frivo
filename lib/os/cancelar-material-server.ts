import { prisma } from "@/lib/prisma";
import { avisosDoMaterial } from "@/lib/os/cancelar-material";
import { temModulo } from "@/lib/modulos/servidor";

/** Os avisos do material desta OS antes de cancelar. Sem o módulo Estoque, nenhum. */
export async function avisosDoMaterialAoCancelar(empresaId: string, osId: string): Promise<string[]> {
  if (!(await temModulo(empresaId, "estoque"))) return [];
  const razao = await prisma.movimentacaoEstoque.groupBy({
    by: ["produtoId", "tipo"], where: { empresaId, origem: "OS", refId: osId, tipo: { in: ["RESERVA", "SAIDA", "DEVOLUCAO"] } }, _sum: { quantidade: true },
  });
  return avisosDoMaterial(razao.map((r) => ({ produtoId: r.produtoId, tipo: r.tipo, quantidade: Number(r._sum.quantidade ?? 0) })));
}
