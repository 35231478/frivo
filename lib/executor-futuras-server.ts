/**
 * D-19 e D-23 (22/12) — levar o novo técnico ou a nova equipe às OS futuras que ainda não começaram.
 *
 * Vale para o executor padrão do PMOC, o do item do cronograma e o da etapa da obra. Só muda a OS que ainda está com o
 * executor anterior (ou sem ninguém): quem foi escolhido à mão na OS fica. A composição é a mesma da OS gerada
 * (lib/pmoc-executor-server › composicaoParaGerar): técnico ativo e com competência, equipe com o líder respondendo.
 */
import type { Prisma } from "@prisma/client";
import { agendarLote, notificarAtribuicao } from "@/lib/push/eventos";
import { notificarSaidaDaVisita } from "@/lib/push/saida-visita";
import { composicaoParaGerar, type Composicao } from "@/lib/pmoc-executor-server";
import type { Executor } from "@/lib/pmoc-executor";
import { placasDe, veioDoExecutor } from "@/lib/veiculos/sugerido-server";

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
 * O veículo acompanha quando a OS estava sem ou com o do executor anterior; o escolhido à mão fica. `veiculo`: a frase
 * para o Histórico da OS ("" = não mudou).
 * `avisos` junta quem entrou e quem saiu: quem chama solta depois da gravação (avisarTrocas).
 */
export async function trocarExecutorDaAtividade(
  tx: Tx, empresaId: string, atividade: { id: string; tecnicoId: string | null; equipeId: string | null }, para: Executor, tipoOsId: string, avisos?: TrocaFeita[],
): Promise<(Composicao & { veiculo: string }) | { motivo: string }> {
  const comp = await composicaoParaGerar(tx, empresaId, para, tipoOsId);
  if (!("responsavel" in comp)) return comp;
  const antes = avisos ? await quemEstaNa(tx, atividade.id) : [];
  if (atividade.equipeId) {
    const membros = await tx.tecnico.findMany({ where: { empresaId, equipesMembro: { some: { id: atividade.equipeId } } }, select: { id: true } });
    if (membros.length) await tx.atividadeTecnico.deleteMany({ where: { atividadeId: atividade.id, tecnicoId: { in: membros.map((m) => m.id) } } });
  }
  // O novo responsável não fica repetido entre os acompanhantes
  await tx.atividadeTecnico.deleteMany({ where: { atividadeId: atividade.id, tecnicoId: comp.responsavel } });
  const { veiculoId: atual } = await tx.atividadeOs.findFirstOrThrow({ where: { id: atividade.id, empresaId }, select: { veiculoId: true } });
  const acompanha = atual !== comp.veiculoId && (!atual || await veioDoExecutor(tx, empresaId, atual, { responsavel: atividade.tecnicoId, equipeId: atividade.equipeId }));
  const placa = acompanha ? await placasDe(tx, empresaId, [atual, comp.veiculoId]) : null;
  await tx.atividadeOs.update({ where: { id: atividade.id }, data: { tecnicoId: comp.responsavel, equipeId: comp.equipeId, ...(acompanha && { veiculoId: comp.veiculoId }) } });
  // A lista de equipes da visita acompanha (antes, a lista de OS seguia mostrando a equipe anterior)
  if (atividade.equipeId && atividade.equipeId !== comp.equipeId) await tx.atividadeEquipe.deleteMany({ where: { atividadeId: atividade.id, equipeId: atividade.equipeId } });
  if (comp.equipeId) await tx.atividadeEquipe.createMany({ data: [{ atividadeId: atividade.id, equipeId: comp.equipeId }], skipDuplicates: true });
  if (comp.outros.length) await tx.atividadeTecnico.createMany({ data: comp.outros.map((tecnicoId) => ({ atividadeId: atividade.id, tecnicoId })), skipDuplicates: true });
  if (avisos) {
    const depois = await quemEstaNa(tx, atividade.id);
    avisos.push({ atividadeId: atividade.id, entraram: depois.filter((t) => !antes.includes(t)), sairam: antes.filter((t) => !depois.includes(t)) });
  }
  return { ...comp, veiculo: placa ? ` Veículo: ${placa(atual)} → ${placa(comp.veiculoId)}.` : "" };
}

export interface TrocaFeita { atividadeId: string; entraram: string[]; sairam: string[] }

async function quemEstaNa(tx: Tx, atividadeId: string): Promise<string[]> {
  const a = await tx.atividadeOs.findUnique({ where: { id: atividadeId }, select: { tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } } });
  return [...new Set([a?.tecnicoId, ...(a?.tecnicosEquipe ?? []).map((t) => t.tecnicoId)].filter((t): t is string => !!t))];
}

/** Depois da gravação: quem entrou recebe as visitas novas e quem saiu, um aviso só com todas as que deixou */
export async function avisarTrocas(empresaId: string, trocas: TrocaFeita[]): Promise<void> {
  const sairam = new Map<string, string[]>();
  for (const t of trocas) for (const tecnicoId of t.sairam) sairam.set(tecnicoId, [...(sairam.get(tecnicoId) ?? []), t.atividadeId]);
  await agendarLote([
    ...trocas.filter((t) => t.entraram.length).map((t) => () => notificarAtribuicao(t.atividadeId, t.entraram)),
    ...[...sairam].map(([tecnicoId, atividadeIds]) => () => notificarSaidaDaVisita({ empresaId, tecnicoId, atividadeIds, trocou: true })),
  ]);
}
