import type { Prisma } from "@prisma/client";

/**
 * De qual equipamento é o material lançado na visita: o marcado no lançamento; sem marca, o único que a visita atendeu.
 * Com dois ou mais atendidos e sem marca, não é de nenhum (o material segue na OS).
 */
export function donoDoMaterial(m: { equipamentoId: string | null; atividade: { equipamentos: { equipamentoId: string }[] } }): string | null {
  return m.equipamentoId ?? (m.atividade.equipamentos.length === 1 ? m.atividade.equipamentos[0].equipamentoId : null);
}

/** O filtro do banco, mais largo que a regra: quem lê confere com `donoDoMaterial` (pede até 2 equipamentos da visita) */
export const materialDoEquipamento = (ids: string[]): Prisma.AtividadeMaterialWhereInput => ({
  OR: [
    { equipamentoId: { in: ids } },
    { equipamentoId: null, atividade: { equipamentos: { some: { equipamentoId: { in: ids } }, none: { equipamentoId: { notIn: ids } } } } },
  ],
});
