/** A soma dos orçamentos de um recorte, cada um pelo valor que a tela mostra (`valorDaNegociacao`), feita no banco. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/orcamentos/calculo";
import { PROPOSTA_COM_VALOR } from "@/lib/orcamentos/valor-da-negociacao";

export async function somaDasNegociacoes(empresaId: string, recorte: Prisma.OrcamentoWhereInput): Promise<{ quantidade: number; valor: number }> {
  const [todos, propostas] = await Promise.all([
    prisma.orcamento.aggregate({ where: { empresaId, AND: [recorte] }, _sum: { totalGeral: true }, _count: { _all: true } }),
    prisma.orcamento.aggregate({ where: { empresaId, AND: [recorte, PROPOSTA_COM_VALOR] }, _sum: { totalGeral: true, valorMensal: true } }),
  ]);
  const valor = Number(todos._sum.totalGeral ?? 0) - Number(propostas._sum.totalGeral ?? 0) + Number(propostas._sum.valorMensal ?? 0);
  return { quantidade: todos._count._all, valor: round2(valor) };
}
