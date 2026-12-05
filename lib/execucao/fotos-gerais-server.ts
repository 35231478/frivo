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

/** Quantas fotos gerais a OS tem (`excetoAtividadeId`: sem as desta atividade, que o app já conta pela tela) */
export const contarFotosGerais = (osId: string, excetoAtividadeId?: string) => prisma.osAnexo.count({ where: ondeFotosGerais(osId, excetoAtividadeId) });
