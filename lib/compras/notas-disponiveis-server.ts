/**
 * As notas que podem ser ligadas a uma compra: do mesmo fornecedor, já lançadas e ainda sem pedido, com os itens na unidade
 * do produto (a compra nova começa com eles). O vínculo é o de sempre (lib/compras/conciliacao-server › vincularNota).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { arred4 } from "@/lib/compras/conciliacao";

export interface NotaDisponivel {
  id: string; numero: string; serie: string; dataEmissao: string; valorTotal: number;
  itens: { produtoId: string | null; descricao: string; quantidade: number; unidade: string; valorUnitario: number }[];
}

/** `soEsta`: só esta nota, se ainda estiver disponível */
export async function notasDisponiveis(empresaId: string, fornecedorId: string, soEsta?: string): Promise<NotaDisponivel[]> {
  const notas = await prisma.notaCompra.findMany({
    where: { empresaId, fornecedorId, status: "LANCADA", lancadaPelaCompra: false, vinculosPedido: { none: {} }, ...(soEsta && { id: soEsta }) },
    orderBy: { dataEmissao: "desc" },
    select: {
      id: true, numero: true, serie: true, dataEmissao: true, valorTotal: true,
      itens: { orderBy: { numeroItem: "asc" }, select: { produtoId: true, descricaoFornecedor: true, quantidade: true, unidade: true, valorUnitario: true, fatorConversao: true, produto: { select: { nome: true, unidade: true } } } },
    },
  });
  return notas.map((n) => ({
    id: n.id, numero: n.numero, serie: n.serie, dataEmissao: chaveDiaCivil(n.dataEmissao), valorTotal: Number(n.valorTotal),
    itens: n.itens.map((i) => {
      const fator = Number(i.fatorConversao) || 1;
      return {
        produtoId: i.produtoId, descricao: i.produto?.nome ?? i.descricaoFornecedor, unidade: i.produto?.unidade ?? i.unidade,
        quantidade: arred4(Number(i.quantidade) * fator), valorUnitario: Math.round((Number(i.valorUnitario) / fator) * 100) / 100,
      };
    }),
  }));
}
