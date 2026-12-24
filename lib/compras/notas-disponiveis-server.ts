import { chaveDiaCivil } from "@/lib/fuso";
import { prisma } from "@/lib/prisma";

/** As notas que podem ser vinculadas a uma compra: do mesmo fornecedor, já lançadas e ainda sem pedido */
export async function notasDisponiveis(empresaId: string, fornecedorId: string) {
  const notas = await prisma.notaCompra.findMany({
    where: { empresaId, fornecedorId, status: "LANCADA", vinculosPedido: { none: {} } },
    orderBy: { dataEmissao: "desc" },
    select: { id: true, numero: true, serie: true, dataEmissao: true, valorTotal: true },
  });
  return notas.map((n) => ({ id: n.id, numero: n.numero, serie: n.serie, dataEmissao: chaveDiaCivil(n.dataEmissao)!, valorTotal: Number(n.valorTotal) }));
}
export type NotaDisponivel = Awaited<ReturnType<typeof notasDisponiveis>>[number];
