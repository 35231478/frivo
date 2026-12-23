/**
 * D-19 e D-23 (22/12) — levar o novo técnico ou a nova equipe às OS futuras que ainda não começaram.
 *
 * Vale para o executor padrão do PMOC, o do item do cronograma e o da etapa da obra. Só muda a OS que ainda está com o
 * executor anterior (ou sem ninguém): quem foi escolhido à mão na OS fica. A composição é a mesma da OS gerada
 * (lib/pmoc-executor-server › composicaoParaGerar): técnico ativo e com competência, equipe com o líder respondendo.
 */
import type { Prisma } from "@prisma/client";
import { composicaoParaGerar, type Composicao } from "@/lib/pmoc-executor-server";
import type { Executor } from "@/lib/pmoc-executor";

type Tx = Prisma.TransactionClient;

export interface AtividadeComExecutor { tecnicoId: string | null; equipeId: string | null }

/** A atividade está com este executor? (null = sem ninguém) */
export function comOExecutor(a: AtividadeComExecutor, ex: Executor | null): boolean {
  if (!ex || (!ex.tecnicoId && !ex.equipeId)) return !a.tecnicoId && !a.equipeId;
  if (ex.equipeId) return a.equipeId === ex.equipeId;
  return a.tecnicoId === ex.tecnicoId && !a.equipeId;
}

/** A atividade entra na troca: está com o executor anterior ou sem ninguém, e o novo é outro */
export function entraNaTroca(a: AtividadeComExecutor, de: Executor | null, para: Executor | null): boolean {
  if (!para || (!para.tecnicoId && !para.equipeId)) return false;
  if (comOExecutor(a, para)) return false;
  return comOExecutor(a, de) || comOExecutor(a, null);
}


/**
 * Troca o executor de uma atividade pela composição nova. Os membros da equipe anterior saem da lista de técnicos da
 * visita; quem foi acrescentado à mão fica. `null` = ninguém apto (a OS fica como estava).
 */
export async function trocarExecutorDaAtividade(
  tx: Tx, empresaId: string, atividade: { id: string; tecnicoId: string | null; equipeId: string | null }, para: Executor, tipoOsId: string,
): Promise<Composicao | { motivo: string }> {
  const comp = await composicaoParaGerar(tx, empresaId, para, tipoOsId);
  if (!("responsavel" in comp)) return comp;
  if (atividade.equipeId) {
    const membros = await tx.tecnico.findMany({ where: { empresaId, equipesMembro: { some: { id: atividade.equipeId } } }, select: { id: true } });
    if (membros.length) await tx.atividadeTecnico.deleteMany({ where: { atividadeId: atividade.id, tecnicoId: { in: membros.map((m) => m.id) } } });
  }
  // O novo responsável não fica repetido entre os acompanhantes
  await tx.atividadeTecnico.deleteMany({ where: { atividadeId: atividade.id, tecnicoId: comp.responsavel } });
  await tx.atividadeOs.update({ where: { id: atividade.id }, data: { tecnicoId: comp.responsavel, equipeId: comp.equipeId } });
  if (comp.outros.length) await tx.atividadeTecnico.createMany({ data: comp.outros.map((tecnicoId) => ({ atividadeId: atividade.id, tecnicoId })), skipDuplicates: true });
  return comp;
}
