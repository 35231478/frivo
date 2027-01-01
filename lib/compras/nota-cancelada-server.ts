/**
 * A NF CANCELADA PELO EMITENTE DEPOIS DE LANÇADA: o que ela deixou no estoque e no Contas a pagar. Só informa: nada é
 * desfeito sozinho (decisão da coordenação, 01/01/2027). O aviso vai para quem lançou (lib/push/eventos ›
 * notificarNotaCancelada) e a tela da nota mostra a mesma lista. Empresa SEMPRE a de quem chama.
 */
import { prisma } from "@/lib/prisma";

const tres = (n: number) => Math.round(n * 1000) / 1000;

export interface ADesfazer {
  /** O que a nota pôs no estoque e ainda não foi devolvido ao fornecedor */
  estoque: { produtoId: string; nome: string; quantidade: number; unidade: string }[];
  /** As contas da nota que não foram canceladas; `pago` maior que zero = o dinheiro já saiu */
  contas: { id: string; numero: string; valor: number; pago: number }[];
  /** Vinculada numa compra já lançada: o estoque e as contas são os da compra */
  compra: { id: string; numero: string } | null;
}

export async function aDesfazerDaNota(empresaId: string, notaId: string): Promise<ADesfazer> {
  const [nota, movs] = await Promise.all([
    prisma.notaCompra.findFirst({
      where: { id: notaId, empresaId, status: "LANCADA" },
      select: {
        lancadaPelaCompra: true, pedidoCompra: { select: { id: true, numero: true } },
        vinculosPedido: { select: { pedido: { select: { id: true, numero: true } } }, take: 1 },
        contasPagar: { where: { status: { not: "CANCELADO" } }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], select: { id: true, numero: true, valorTotal: true, valorPago: true } },
      },
    }),
    prisma.movimentacaoEstoque.findMany({
      where: { empresaId, origem: "COMPRA", refId: notaId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { produtoId: true, quantidade: true, produto: { select: { nome: true, unidade: true } } },
    }),
  ]);
  if (!nota) return { estoque: [], contas: [], compra: null };
  const soma = new Map<string, ADesfazer["estoque"][number]>();
  for (const m of movs) {
    const i = soma.get(m.produtoId) ?? { produtoId: m.produtoId, nome: m.produto.nome, unidade: m.produto.unidade, quantidade: 0 };
    i.quantidade = tres(i.quantidade + Number(m.quantidade));
    soma.set(m.produtoId, i);
  }
  return {
    estoque: [...soma.values()].filter((i) => i.quantidade > 0),
    contas: nota.contasPagar.map((c) => ({ id: c.id, numero: c.numero, valor: Number(c.valorTotal), pago: Number(c.valorPago) })),
    compra: nota.lancadaPelaCompra ? nota.pedidoCompra ?? nota.vinculosPedido[0]?.pedido ?? null : null,
  };
}

/** Quem lançou: o nome da entrada no estoque; sem ela, quem trouxe a nota */
export async function quemLancouANota(empresaId: string, notaId: string): Promise<string | null> {
  const [entrada, nota] = await Promise.all([
    prisma.movimentacaoEstoque.findFirst({
      where: { empresaId, origem: "COMPRA", refId: notaId, quantidade: { gt: 0 }, usuarioId: { not: null } },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { usuarioId: true },
    }),
    prisma.notaCompra.findFirst({ where: { id: notaId, empresaId }, select: { usuarioId: true } }),
  ]);
  return entrada?.usuarioId ?? nota?.usuarioId ?? null;
}
