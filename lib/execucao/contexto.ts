/**
 * Contexto das rotas que GRAVAM a execução de uma atividade (respostas, fotos, observação, formulário,
 * serviço adicional): permissão (OS › editar ou concluir), empresa da sessão, atividade (da OS, quando
 * a rota diz qual), atividade aberta, escopo do técnico (no modo técnico, só as atividades dele) e —
 * quando pedido — o equipamento vinculado a ela. Toda gravação é incremental (só o que veio no corpo).
 * O mesmo contexto serve à tela da OS (rotas REST) e à sincronização do app do técnico.
 */
import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { STATUS_BLOQUEADOS } from "@/lib/execucao/dados";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo, type EscopoTecnico } from "@/lib/tecnico/escopo";
import { chaveDiaBR } from "@/lib/fuso";
import { ehDiaFuturo, msgDiaFuturo } from "@/lib/tecnico/aviso-cliente";

export const MSG_BLOQUEADA = "Atividade concluída: reabra a atividade para alterar a execução.";
export const MSG_CANCELADA = "Atividade cancelada: a execução não pode ser alterada.";
/** OS cancelada no escritório: nada da execução é gravado (chegada, início, equipamento, conclusão...), nem avisa o cliente */
export const MSG_OS_CANCELADA = "Esta OS está cancelada: nada foi registrado. Para continuar o serviço, a OS precisa ser reaberta no escritório.";

export type Falha = { ok: false; status: number; erro: string; resposta: Response };
/** Quem grava: empresa e usuário da sessão + o escopo (modo técnico) */
export interface Ator { empresaId: string; usuarioId: string; escopo: EscopoTecnico }
export interface ContextoExecucao {
  ok: true;
  empresaId: string;
  usuarioId: string;
  escopo: EscopoTecnico;
  atividade: {
    id: string; titulo: string; status: string; tipoOsId: string | null; tecnicoId: string | null;
    ordemServico: { id: string; clienteId: string; unidadeId: string | null };
  };
  vinculo: { id: string; feito: boolean; equipamento: { id: string; tipoEquipamentoId: string | null } } | null;
  /** Quem preenche: o app do técnico (a fila de sincronização) ou o escritório (as rotas de execução da OS) */
  canal: "app" | "escritorio";
}

export const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro, resposta: NextResponse.json({ erro }, { status }) });

export const atorDaSessao = (session: Session): Ator => ({
  empresaId: session.user.empresaId, usuarioId: session.user.id, escopo: escopoDaSessao(session),
});

/**
 * Carrega o contexto para um ator já autenticado. `osId` (rotas da OS) confere que a atividade é
 * daquela OS; `permitirBloqueada` deixa passar atividade concluída/cancelada (quem decide é a ação).
 * OS CANCELADA recusa toda gravação da execução (`MSG_OS_CANCELADA`), também com `permitirBloqueada`; só passa com
 * `permitirOsCancelada` — o que não é execução e tem regra própria (a despesa que o técnico já pagou, o comentário).
 */
export async function carregarContexto(
  ator: Ator, atividadeId: string,
  op: { osId?: string; equipamentoId?: string; permitirBloqueada?: boolean; permitirOsCancelada?: boolean; canal?: "app" | "escritorio" } = {},
): Promise<ContextoExecucao | Falha> {
  const select = {
    id: true, titulo: true, status: true, tipoOsId: true, tecnicoId: true,
    ordemServico: { select: { id: true, clienteId: true, unidadeId: true, status: true } },
  } as const;
  const where = { id: atividadeId, empresaId: ator.empresaId, ...(op.osId && { ordemServicoId: op.osId }) };
  const achada = await prisma.atividadeOs.findFirst({ where, select });
  if (!achada) return falha(404, "Atividade não encontrada");
  if (ator.escopo.restrito) {
    const minha = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ...filtroEscopo(ator.escopo) }, select: { id: true } });
    if (!minha) return falha(403, MSG_FORA_DO_ESCOPO);
  }
  const { ordemServico: { status: statusOs, ...ordemServico }, ...resto } = achada;
  if (statusOs === "CANCELADA" && !op.permitirOsCancelada) return falha(409, MSG_OS_CANCELADA);
  const atividade = { ...resto, ordemServico };
  if (!op.permitirBloqueada && STATUS_BLOQUEADOS.includes(atividade.status))
    return falha(409, atividade.status === "CANCELADA" ? MSG_CANCELADA : MSG_BLOQUEADA);
  let vinculo: ContextoExecucao["vinculo"] = null;
  if (op.equipamentoId) {
    vinculo = await prisma.atividadeEquipamento.findFirst({
      where: { atividadeId, equipamentoId: op.equipamentoId },
      select: { id: true, feito: true, equipamento: { select: { id: true, tipoEquipamentoId: true } } },
    });
    if (!vinculo) return falha(404, "Este equipamento não está vinculado a esta atividade.");
  }
  return { ok: true, ...ator, atividade, vinculo, canal: op.canal ?? "app" };
}

/**
 * N4 (decisão do Edione): no APP, a OS de dia futuro (o dia agendado, em Brasília, depois do dia do toque) não aceita
 * "Cheguei", "A caminho" nem o início da atividade — devolve o porquê (com a data). Só o canal "app" (a fila do
 * aparelho): o escritório (canal "escritorio") não passa por esta trava. Sem dia agendado: nada a travar.
 */
export async function travaDiaFuturo(ctx: ContextoExecucao, quando: Date): Promise<string | null> {
  if (ctx.canal !== "app") return null;
  const a = await prisma.atividadeOs.findFirst({ where: { id: ctx.atividade.id, empresaId: ctx.empresaId }, select: { dataAgendada: true } });
  const dia = a?.dataAgendada ? chaveDiaBR(a.dataAgendada) : null;
  return dia && ehDiaFuturo(dia, quando) ? msgDiaFuturo(dia) : null;
}

/** Rotas REST da OS: guarda de permissão + contexto. */
export async function contextoExecucao(osId: string, atividadeId: string, equipamentoId?: string): Promise<ContextoExecucao | Falha> {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]]);
  if (guard.erro) return { ok: false, status: guard.resposta.status, erro: "Sem permissão", resposta: guard.resposta };
  return carregarContexto(atorDaSessao(guard.session), atividadeId, { osId, equipamentoId, canal: "escritorio" });
}

/** Respondeu algo do equipamento: ele passa a contar como ATENDIDO nesta atividade. */
export async function marcarAtendido(vinculo: { id: string; feito: boolean }) {
  if (vinculo.feito) return;
  await prisma.atividadeEquipamento.update({ where: { id: vinculo.id }, data: { feito: true, feitoEm: new Date() } });
  vinculo.feito = true;
}

/**
 * O item pode ser respondido para este equipamento? Sim se é um item ATIVO do checklist do tipo dele,
 * ou se já foi respondido antes (item que saiu do checklist continua editável onde já tem resposta).
 */
export async function itemDoEquipamento(empresaId: string, atividadeId: string, equipamento: { id: string; tipoEquipamentoId: string | null }, itemId: string) {
  const item = await prisma.checklistTipoItem.findFirst({
    where: { id: itemId, empresaId },
    select: { id: true, texto: true, ativo: true, tipoEquipamentoId: true, tipoResposta: true, unidade: true, grandeza: true, valorMin: true, valorMax: true },
  });
  if (!item) return null;
  if (item.ativo && item.tipoEquipamentoId === equipamento.tipoEquipamentoId) return item;
  const ja = await prisma.checklistResposta.findFirst({ where: { atividadeId, equipamentoId: equipamento.id, itemId }, select: { id: true } });
  return ja ? item : null;
}
