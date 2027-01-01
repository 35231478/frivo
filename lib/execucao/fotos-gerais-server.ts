/**
 * T2: a contagem das FOTOS GERAIS da OS no servidor (as regras estão em lib/tecnico/fotos-gerais). Foto geral = foto
 * do serviço enviada pelo app (tem atividade) sem equipamento; a foto do equipamento e o anexo do escritório não contam.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export function ondeFotosGerais(osId: string, excetoAtividadeId?: string): Prisma.OsAnexoWhereInput {
  return {
    ordemServicoId: osId, equipamentoId: null, tipo: { startsWith: "image/" },
    AND: [{ atividadeId: { not: null } }, ...(excetoAtividadeId ? [{ atividadeId: { not: excetoAtividadeId } }] : [])],
  };
}

/** As de cada atividade da OS, numa leitura só: atividadeId → quantas */
export async function fotosGeraisPorAtividade(osId: string): Promise<Map<string, number>> {
  // sem-empresa: carregarExecucoes (lib/execucao/dados) só chega aqui com visitas desta OS já lidas pela empresa
  const grupos = await prisma.osAnexo.groupBy({ by: ["atividadeId"], where: ondeFotosGerais(osId), _count: { _all: true } });
  return new Map(grupos.map((g) => [g.atividadeId!, g._count._all]));
}

/** Quantas fotos gerais a OS tem (`excetoAtividadeId`: sem as desta atividade, que o app já conta pela tela) */
export const contarFotosGerais = (osId: string, excetoAtividadeId?: string) => prisma.osAnexo.count({ where: ondeFotosGerais(osId, excetoAtividadeId) });
