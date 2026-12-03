import { prisma } from "@/lib/prisma";

/**
 * Indicadores derivados dos dados existentes (sem campos novos no banco).
 */

/**
 * Data do último atendimento de cada equipamento, em lote (para a listagem).
 * Considera: OS concluída aberta para o equipamento (dataConclusao) e o
 * equipamento marcado como atendido numa atividade (AtividadeEquipamento.feitoEm).
 */
/** `clienteId`: só os atendimentos DESTE cliente (o portal não conta o que o equipamento teve noutro cliente). */
export async function ultimosAtendimentos(empresaId: string, ids: string[], clienteId?: string): Promise<Map<string, Date>> {
  const mapa = new Map<string, Date>();
  if (ids.length === 0) return mapa;

  const [porOs, porAtividade] = await Promise.all([
    prisma.ordemServico.groupBy({
      by: ["equipamentoId"],
      where: { empresaId, equipamentoId: { in: ids }, status: "CONCLUIDA", dataConclusao: { not: null }, ...(clienteId ? { clienteId } : {}) },
      _max: { dataConclusao: true },
    }),
    prisma.atividadeEquipamento.groupBy({
      by: ["equipamentoId"],
      where: { equipamentoId: { in: ids }, feito: true, feitoEm: { not: null }, atividade: { empresaId, ...(clienteId ? { ordemServico: { clienteId } } : {}) } },
      _max: { feitoEm: true },
    }),
  ]);

  const registrar = (id: string | null, data: Date | null | undefined) => {
    if (!id || !data) return;
    const atual = mapa.get(id);
    if (!atual || data > atual) mapa.set(id, data);
  };
  porOs.forEach((r) => registrar(r.equipamentoId, r._max.dataConclusao));
  porAtividade.forEach((r) => registrar(r.equipamentoId, r._max.feitoEm));
  return mapa;
}
