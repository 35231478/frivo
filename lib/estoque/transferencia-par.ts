import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";

/**
 * A transferência de um veículo para outro é gravada em duas pontas (sai de um, entra no outro, sem local no meio). Na
 * tela, no histórico e ao editar ou excluir ela é uma só. As duas pontas nascem juntas: mesmo produto, mesma quantidade,
 * mesma pessoa e o mesmo instante.
 */
export const ORIGEM_MANUAL = "MANUAL";

export interface PontaDeTransferencia {
  id: string; produtoId: string; veiculoId: string; criadoEm: Date; quantidade: number | { toString(): string };
  localId: string | null; origem: string | null; criadoPorId: string | null;
}
export const SELECT_PONTA = { id: true, produtoId: true, veiculoId: true, criadoEm: true, quantidade: true, localId: true, origem: true, criadoPorId: true } as const;

const podeTerPar = (t: PontaDeTransferencia) => t.origem === ORIGEM_MANUAL && t.localId == null;
const chave = (t: PontaDeTransferencia) => [t.produtoId, t.criadoEm.getTime(), arred(Math.abs(Number(t.quantidade))), t.criadoPorId ?? ""].join("|");

/** De cada ponta para a outra (pelos ids). Só as de um veículo para outro têm par */
export function paresDeVeiculos<T extends PontaDeTransferencia>(pontas: readonly T[]): Map<string, T> {
  const saidas = new Map<string, T[]>(), pares = new Map<string, T>();
  const naOrdem = [...pontas].filter(podeTerPar).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const t of naOrdem) if (Number(t.quantidade) < 0) saidas.set(chave(t), [...(saidas.get(chave(t)) ?? []), t]);
  for (const t of naOrdem) {
    if (!(Number(t.quantidade) > 0)) continue;
    const livres = saidas.get(chave(t)) ?? [], n = livres.findIndex((s) => s.veiculoId !== t.veiculoId);
    if (n < 0) continue;
    const [saida] = livres.splice(n, 1);
    pares.set(t.id, saida); pares.set(saida.id, t);
  }
  return pares;
}

/** Os pares de algumas pontas, buscando a outra no banco */
export async function outrasPontas(empresaId: string, pontas: readonly PontaDeTransferencia[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<Map<string, PontaDeTransferencia>> {
  const minhas = pontas.filter(podeTerPar);
  if (!minhas.length) return new Map();
  const todas = await db.estoqueTransferencia.findMany({
    where: {
      empresaId, origem: ORIGEM_MANUAL, localId: null,
      produtoId: { in: [...new Set(minhas.map((t) => t.produtoId))] }, criadoEm: { in: [...new Set(minhas.map((t) => t.criadoEm.getTime()))].map((n) => new Date(n)) },
    },
    select: SELECT_PONTA,
  });
  return paresDeVeiculos(todas);
}
