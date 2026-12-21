/** COBRANÇA C5 — receita de serviço sem NFS-e (o servidor; a regra em lib/financeiro/receitas-sem-nfse) */
import { prisma } from "@/lib/prisma";
import { whereMedicaoSemNota } from "@/lib/nfse/nota";

export const SEM_RECEITAS_SEM_NFSE = { receitasSemNfse: 0, receitasSemNfseTotal: 0, receitaSemNfseMedicaoId: null as string | null };

export async function contarReceitasSemNfse(empresaId: string) {
  const where = { empresaId, status: "PC_RECEBIDO" as const, ...whereMedicaoSemNota() };
  const [soma, maisAntiga] = await Promise.all([
    prisma.medicao.aggregate({ where, _count: { _all: true }, _sum: { valorLiquido: true } }),
    prisma.medicao.findFirst({ where, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true } }),
  ]);
  return {
    receitasSemNfse: soma._count._all,
    receitasSemNfseTotal: Number(soma._sum.valorLiquido ?? 0),
    receitaSemNfseMedicaoId: maisAntiga?.id ?? null,
  };
}
