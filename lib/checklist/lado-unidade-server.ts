/** O lado (interna ou externa) dos equipamentos de uma atividade, pelas ligações do cadastro (lib/checklist/lado-unidade). */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ladosDasUnidades, type LadoUnidade } from "@/lib/checklist/lado-unidade";

/** `equipamentoIds` da empresa. Lê só as ligações das condensadoras deles (as internas inativas não contam). */
export async function ladosDosEquipamentos(empresaId: string, equipamentoIds: readonly string[], db: Prisma.TransactionClient = prisma): Promise<Map<string, LadoUnidade>> {
  const ids = [...new Set(equipamentoIds)];
  if (!ids.length) return new Map();
  const meus = await db.equipamento.findMany({ where: { empresaId, id: { in: ids }, ligadaAId: { not: null } }, select: { ligadaAId: true } });
  const externas = [...new Set([...ids, ...meus.map((m) => m.ligadaAId!)])];
  const ligacoes = await db.equipamento.findMany({ where: { empresaId, ativo: true, ligadaAId: { in: externas } }, select: { id: true, ligadaAId: true } });
  return ladosDasUnidades(ligacoes);
}
