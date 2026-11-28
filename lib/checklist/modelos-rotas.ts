/**
 * D10 — a validação do "Vale para os tipos de OS…" de um modelo (rotas de criar, editar e reativar).
 */
import { prisma } from "@/lib/prisma";
import { tiposEmOutroModelo } from "@/lib/checklist/modelos";

/**
 * Os tipos de OS são DESTA empresa e nenhum já está em outro modelo ATIVO do mesmo tipo de equipamento (senão, qual
 * valeria?). Devolve a mensagem do problema, ou null.
 */
export async function validarTiposDoModelo(
  empresaId: string, tipoEquipamentoId: string, tiposOsIds: readonly string[], ignorarModeloId?: string,
  opcoes: { exigirExistentes?: boolean } = {},
): Promise<string | null> {
  const ids = [...new Set(tiposOsIds)];
  const tipos = await prisma.tipoOs.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } });
  if ((opcoes.exigirExistentes ?? true) && tipos.length !== ids.length) return "Escolha tipos de OS desta empresa.";
  const outros = await prisma.checklistModelo.findMany({
    where: { empresaId, tipoEquipamentoId, ativo: true, ...(ignorarModeloId && { id: { not: ignorarModeloId } }) },
    select: { id: true, nome: true, tiposOsIds: true, ativo: true },
  });
  const repetidos = tiposEmOutroModelo(outros, ids, ignorarModeloId);
  if (!repetidos.length) return null;
  const nomeDe = new Map(tipos.map((t) => [t.id, t.nome]));
  const r = repetidos[0];
  return `"${nomeDe.get(r.tipoOsId) ?? "Esse tipo de OS"}" já está no modelo "${r.modelo}". Um tipo de OS vale em um modelo só.`;
}
