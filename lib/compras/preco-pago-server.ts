/**
 * O PREÇO pago em cada entrada por compra, na unidade do produto: o valor unitário do item da nota (÷ fator) ou o do
 * recebimento sem nota. O custo que a entrada grava no estoque é outro número: já leva a parte do frete, do IPI, da ST e
 * do desconto. Repetir o custo como preço numa compra nova contaria esses valores duas vezes.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

interface EntradaDeCompra { produtoId: string; refId: string | null; custoUnitario: unknown }

/** O preço de uma entrada. A entrada à mão, sem nota nem recebimento, só tem o custo digitado: vale ele */
export async function precosPagos(empresaId: string, entradas: readonly EntradaDeCompra[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<(e: EntradaDeCompra) => number> {
  const refs = [...new Set(entradas.map((e) => e.refId).filter((x): x is string => !!x))];
  const produtos = [...new Set(entradas.map((e) => e.produtoId))];
  const [daNota, semNota] = refs.length ? await Promise.all([
    db.notaCompraItem.findMany({
      where: { notaId: { in: refs }, produtoId: { in: produtos }, valorUnitario: { gt: 0 }, nota: { empresaId } },
      select: { notaId: true, produtoId: true, quantidade: true, valorUnitario: true, fatorConversao: true },
    }),
    db.pedidoCompraRecebimentoItem.findMany({
      where: { recebimentoId: { in: refs }, produtoId: { in: produtos }, valorUnitario: { gt: 0 }, recebimento: { empresaId } },
      select: { recebimentoId: true, produtoId: true, quantidade: true, valorUnitario: true },
    }),
  ]) : [[], []];
  // O mesmo produto em duas linhas do documento: a média pela quantidade
  const somas = new Map<string, { quantidade: number; valor: number }>();
  const somar = (ref: string, produtoId: string | null, quantidade: number, preco: number) => {
    const chave = `${ref}:${produtoId}`, s = somas.get(chave) ?? { quantidade: 0, valor: 0 };
    somas.set(chave, { quantidade: s.quantidade + quantidade, valor: s.valor + quantidade * preco });
  };
  for (const i of daNota) {
    const fator = Number(i.fatorConversao) > 0 ? Number(i.fatorConversao) : 1;
    somar(i.notaId, i.produtoId, Number(i.quantidade) * fator, Number(i.valorUnitario) / fator);
  }
  for (const i of semNota) somar(i.recebimentoId, i.produtoId, Number(i.quantidade), Number(i.valorUnitario));
  return (e) => {
    const s = e.refId ? somas.get(`${e.refId}:${e.produtoId}`) : undefined;
    return s && s.quantidade > 0 ? Math.round((s.valor / s.quantidade) * 10_000) / 10_000 : Number(e.custoUnitario);
  };
}
