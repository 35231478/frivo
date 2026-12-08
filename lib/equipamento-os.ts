import type { Prisma } from "@prisma/client";

/**
 * As OS que atenderam um equipamento, pelo mesmo critério da linha do tempo da ficha (lib/equipamento-historico):
 * a OS ligada direto ao equipamento, a atividade que tem o equipamento na lista e a atividade com serviço adicional
 * nele. Antes a aba Atendimentos da edição olhava só a ligação direta e dizia "Nenhuma ordem de serviço registrada"
 * para o equipamento atendido numa OS de vários equipamentos.
 * `escopoOs`: COM-1, com "Ver só os próprios" em OS a lista traz só as OS do escopo de quem vê.
 */
export function whereOsDoEquipamento(
  empresaId: string, equipamentoId: string, escopoOs: Prisma.OrdemServicoWhereInput = {},
): Prisma.OrdemServicoWhereInput {
  return {
    empresaId,
    AND: [
      escopoOs,
      {
        OR: [
          { equipamentoId },
          { atividades: { some: { equipamentos: { some: { equipamentoId } } } } },
          { atividades: { some: { servicosAdicionais: { some: { equipamentoId } } } } },
        ],
      },
    ],
  };
}
