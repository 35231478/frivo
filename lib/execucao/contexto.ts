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
import { horaDoCancelamento } from "@/lib/execucao/feito-antes-do-cancelamento";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo, type EscopoTecnico } from "@/lib/tecnico/escopo";
import { ehDiaFuturo, msgDiaFuturo } from "@/lib/tecnico/aviso-cliente";
import { STATUS_JA_CONCLUIDA, STATUS_TECNICO_TROCADO } from "@/lib/tecnico/offline/trava";
import { chaveDiaBR, horaBR, meioDiaBR } from "@/lib/fuso";
import { toqueSemSinal } from "@/lib/execucao/sem-sinal";
import type { RelogioDaConclusao } from "@/lib/os/conclusao-atividade";
import { ultimaVisita } from "@/lib/os/visitas";
import { formatarDataHora, formatarInstante } from "@/lib/utils";

export const MSG_BLOQUEADA = "Atividade concluída: reabra a atividade para alterar a execução.";
export const MSG_CANCELADA = "Atividade cancelada: a execução não pode ser alterada. Atualize a tela.";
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
    /** Só a OS do que já foi feito tem o término antes de concluir (lib/os/ja-feita): as horas informadas valem */
    concluidaEm?: Date | null;
    ordemServico: { id: string; clienteId: string; unidadeId: string | null };
  };
  vinculo: { id: string; feito: boolean; equipamento: { id: string; tipoEquipamentoId: string | null; temperaturaMin?: number | null; temperaturaMax?: number | null } } | null;
  /** Quem preenche: o app do técnico (a fila de sincronização) ou o escritório (as rotas de execução da OS) */
  canal: "app" | "escritorio";
  /** D-80: a OS está cancelada, e isto foi feito antes do cancelamento: fica guardado, sem baixar estoque nem cobrar */
  osCancelada?: boolean;
  /** 23/12: quem grava saiu desta atividade (o escritório trocou o técnico); o que ele fez antes, sem sinal, entra */
  saiu?: boolean;
  /** N9: a atividade foi concluída enquanto quem grava estava sem sinal */
  atrasada?: boolean;
  /** A hora do toque no aparelho (a fila pode chegar horas depois); ausente = gravado agora, no escritório */
  momento?: Date;
}

/** A hora do que está sendo gravado: a do toque no aparelho ou, sem ela, agora */
export const horaDaGravacao = (ctx: Pick<ContextoExecucao, "momento">): Date => ctx.momento ?? new Date();

/** 23/12: por quantos dias a gravação guardada no celular do técnico trocado ainda entra */
export const DIAS_DEPOIS_DA_TROCA = 3;
export const textoTecnicoTrocado = (oque: string) => `OS com outro técnico: ${oque} não entra mais. Fotos, respostas e medições entram.`;

/** A marca da operação reservada pela sincronização (lib/tecnico/sync), antes de ser aplicada */
export const EM_GRAVACAO = { emGravacao: true };

/**
 * 23/12: a atividade era do técnico trocado? A prova é uma gravação aceita (o servidor só aceita de quem está nela) ou a
 * saída registrada pelo escritório (lib/execucao/saida-atividade), para quem ficou sem sinal o dia todo. Quem nunca
 * esteve continua recusado, como sempre. A reserva da operação que está sendo gravada agora não conta: ela existe antes
 * de o servidor aceitar.
 */
const estavaNaAtividade = async (ator: Ator, atividadeId: string) => !!(await prisma.syncOperacao.findFirst({
  where: { empresaId: ator.empresaId, usuarioId: ator.usuarioId, atividadeId, resultado: { not: EM_GRAVACAO }, processadoEm: { gte: new Date(Date.now() - DIAS_DEPOIS_DA_TROCA * 86_400_000) } },
  select: { id: true },
}));

export const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro, resposta: NextResponse.json({ erro }, { status }) });

/** N9: o que ainda entra numa atividade já concluída (gravação atrasada do app) */
export const MSG_ENTRAM_DEPOIS = "Fotos e respostas do checklist entram.";

/**
 * N9: a recusa da gravação atrasada (a atividade foi concluída enquanto o técnico estava sem sinal) diz quem concluiu
 * e quando — "Atividade concluída por Ana às 14:32: o serviço extra não entra mais. Fotos e respostas do checklist
 * entram." Outro dia: "em 03/12 às 14:32". Sem o registro de quem foi, só a hora.
 */
export function textoConcluidaAntes(p: { quem: string | null; em: Date | null; oque: string; agora?: Date }): string {
  const agora = p.agora ?? new Date();
  const quando = !p.em ? ""
    : chaveDiaBR(p.em) === chaveDiaBR(agora) ? ` às ${horaBR(p.em)}`
      : ` em ${chaveDiaBR(p.em).split("-").reverse().slice(0, 2).join("/")} às ${horaBR(p.em)}`;
  return `Atividade concluída${p.quem ? ` por ${p.quem}` : ""}${quando}: ${p.oque} não entra mais. ${MSG_ENTRAM_DEPOIS}`;
}

/** Quem concluiu a atividade (a última conclusão no histórico da OS) e quando — para a mensagem da gravação atrasada */
async function recusaConcluidaAntes(ator: Ator, a: { id: string; titulo: string; ordemServico: { id: string } }, oque: string): Promise<Falha> {
  const [atividade, registro] = await Promise.all([
    prisma.atividadeOs.findUnique({ where: { id: a.id }, select: { concluidaEm: true } }),
    prisma.osHistorico.findFirst({
      where: { ordemServicoId: a.ordemServico.id, acao: "Status da atividade alterado", detalhes: { startsWith: `"${a.titulo}":`, endsWith: "→ CONCLUIDA" } },
      orderBy: { criadoEm: "desc" }, select: { usuarioId: true, criadoEm: true, usuario: { select: { nome: true } } },
    }),
  ]);
  const quem = !registro ? null : registro.usuarioId === ator.usuarioId ? "você" : registro.usuario.nome;
  return falha(STATUS_JA_CONCLUIDA, textoConcluidaAntes({ quem, em: atividade?.concluidaEm ?? registro?.criadoEm ?? null, oque }));
}

export const atorDaSessao = (session: Session): Ator => ({
  empresaId: session.user.empresaId, usuarioId: session.user.id, escopo: escopoDaSessao(session),
});

/**
 * Carrega o contexto para um ator já autenticado. `osId` (rotas da OS) confere que a atividade é
 * daquela OS; `permitirBloqueada` deixa passar atividade concluída/cancelada (quem decide é a ação).
 * OS CANCELADA recusa toda gravação da execução (`MSG_OS_CANCELADA`), também com `permitirBloqueada`; só passa com
 * `feitoEm` anterior ao cancelamento (D-80) ou `permitirOsCancelada` — o que não é execução e tem regra própria (a despesa que o técnico já pagou, o comentário).
 * `depoisDeConcluida` (N9, só o app): a gravação atrasada numa atividade CONCLUÍDA — a que `entra` (foto, resposta do
 * checklist) passa; a outra volta com STATUS_JA_CONCLUIDA e quem concluiu (`oque` = o que não entrou). Cancelada não.
 */
export async function carregarContexto(
  ator: Ator, atividadeId: string,
  op: {
    osId?: string; equipamentoId?: string; permitirBloqueada?: boolean; permitirOsCancelada?: boolean; canal?: "app" | "escritorio";
    depoisDeConcluida?: { entra: boolean; oque: string };
    /** 23/12 (só o app): a gravação do técnico que saiu da atividade; ausente = recusada, como nas rotas do escritório */
    depoisDaTroca?: { entra: boolean; oque: string };
    /** D-80 (só o app): a hora do toque no aparelho; feito antes do cancelamento da OS, entra (lib/execucao/feito-antes-do-cancelamento) */
    feitoEm?: Date;
  } = {},
): Promise<ContextoExecucao | Falha> {
  const select = {
    id: true, titulo: true, status: true, tipoOsId: true, tecnicoId: true, concluidaEm: true,
    ordemServico: { select: { id: true, clienteId: true, unidadeId: true, status: true } },
  } as const;
  const where = { id: atividadeId, empresaId: ator.empresaId, ...(op.osId && { ordemServicoId: op.osId }) };
  const achada = await prisma.atividadeOs.findFirst({ where, select });
  if (!achada) return falha(404, "Atividade não encontrada. Atualize a página.");
  let saiu = false;
  if (ator.escopo.restrito) {
    const minha = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ...filtroEscopo(ator.escopo) }, select: { id: true } });
    if (!minha) {
      if (!op.depoisDaTroca || !(await estavaNaAtividade(ator, atividadeId))) return falha(403, MSG_FORA_DO_ESCOPO);
      if (!op.depoisDaTroca.entra) return falha(STATUS_TECNICO_TROCADO, textoTecnicoTrocado(op.depoisDaTroca.oque));
      saiu = true;
    }
  }
  const { ordemServico: { status: statusOs, ...ordemServico }, ...resto } = achada;
  const guardar = statusOs === "CANCELADA" && !op.permitirOsCancelada && !!op.feitoEm && op.feitoEm < ((await horaDoCancelamento(ordemServico.id)) ?? op.feitoEm);
  if (statusOs === "CANCELADA" && !op.permitirOsCancelada && !guardar) return falha(409, MSG_OS_CANCELADA);
  const atividade = { ...resto, ordemServico };
  const atrasada = atividade.status === "CONCLUIDA" && op.depoisDeConcluida;
  if (atrasada && !atrasada.entra) return recusaConcluidaAntes(ator, atividade, atrasada.oque);
  if (!op.permitirBloqueada && !atrasada && STATUS_BLOQUEADOS.includes(atividade.status))
    return falha(409, atividade.status === "CANCELADA" ? MSG_CANCELADA : MSG_BLOQUEADA);
  let vinculo: ContextoExecucao["vinculo"] = null;
  if (op.equipamentoId) {
    vinculo = await prisma.atividadeEquipamento.findFirst({
      where: { atividadeId, equipamentoId: op.equipamentoId },
      select: { id: true, feito: true, equipamento: { select: { id: true, tipoEquipamentoId: true, temperaturaMin: true, temperaturaMax: true } } },
    });
    if (!vinculo) return falha(404, "Este equipamento não está vinculado a esta atividade.");
  }
  return { ok: true, ...ator, atividade, vinculo, canal: op.canal ?? "app", ...(saiu && { saiu }), ...(atrasada && { atrasada: true }), ...(guardar && { osCancelada: true }) };
}

/**
 * N4 (decisão do Edione): no APP, a OS de dia futuro (o dia agendado, em Brasília, depois do dia do toque) não aceita
 * "Cheguei", "A caminho" nem o início da atividade — devolve o porquê (com a data). Só o canal "app" (a fila do
 * aparelho): o escritório (canal "escritorio") não passa por esta trava. Sem dia agendado: nada a travar.
 * O toque dado sem sinal passa: o aparelho já conferiu o dia que conhecia, e a visita foi feita antes da remarcação.
 */
export async function travaDiaFuturo(ctx: ContextoExecucao, quando: Date, relogio: RelogioDaConclusao = {}): Promise<string | null> {
  if (ctx.canal !== "app" || toqueSemSinal(relogio)) return null;
  const a = await prisma.atividadeOs.findFirst({ where: { id: ctx.atividade.id, empresaId: ctx.empresaId }, select: { dataAgendada: true } });
  const dia = a?.dataAgendada ? chaveDiaBR(a.dataAgendada) : null;
  return dia && ehDiaFuturo(dia, quando) ? msgDiaFuturo(dia) : null;
}

/**
 * A visita começou sem sinal num dia e, antes de subir, o escritório a remarcou para outro: a data agendada volta para o
 * dia em que foi feita (a hora é a do início), e o histórico diz de onde e para onde. Sem isto, ela seguia na Agenda do
 * dia novo, com ninguém para ir. A data prevista da OS acompanha, como ao reagendar.
 */
export async function registrarFeitaAntesDaRemarcacao(ctx: ContextoExecucao, inicio: Date) {
  const { id, titulo, ordemServico: { id: ordemServicoId } } = ctx.atividade;
  const a = await prisma.atividadeOs.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { dataAgendada: true, semHorario: true } });
  const de = a?.dataAgendada;
  if (!a || !de || !ehDiaFuturo(chaveDiaBR(de), inicio)) return;
  // A visita só com o dia continua sem hora
  const para = a.semHorario ? meioDiaBR(inicio) : inicio;
  const texto = (d: Date) => (a.semHorario ? formatarInstante(d) : formatarDataHora(d));
  await prisma.$transaction(async (tx) => {
    // Só a partir da data lida: o escritório que mexeu de novo nesse instante não perde a alteração
    const { count } = await tx.atividadeOs.updateMany({ where: { id, empresaId: ctx.empresaId, dataAgendada: de }, data: { dataAgendada: para } });
    if (!count) return;
    const visitas = await tx.atividadeOs.findMany({ where: { ordemServicoId, empresaId: ctx.empresaId }, select: { status: true, dataAgendada: true } });
    await tx.ordemServico.update({ where: { id: ordemServicoId, empresaId: ctx.empresaId }, data: { previsaoConclusao: ultimaVisita(visitas) } });
    await tx.osHistorico.create({ data: {
      ordemServicoId, usuarioId: ctx.usuarioId, acao: "Data da visita voltou para o dia em que foi feita",
      detalhes: `"${titulo}": de ${texto(de)} para ${texto(para)}. Iniciada sem sinal em ${formatarInstante(inicio)} às ${horaBR(inicio)}, antes da remarcação.`,
      alteracoes: { atividadeId: id, mudancas: [{ campo: "Data agendada", antes: texto(de), depois: texto(para) }] },
    } });
  });
}

/** Rotas REST da OS: guarda de permissão + contexto. */
export async function contextoExecucao(osId: string, atividadeId: string, equipamentoId?: string): Promise<ContextoExecucao | Falha> {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]]);
  if (guard.erro) return { ok: false, status: guard.resposta.status, erro: "Sem permissão para esta ação. Fale com o administrador.", resposta: guard.resposta };
  return carregarContexto(atorDaSessao(guard.session), atividadeId, { osId, equipamentoId, canal: "escritorio" });
}

/** Respondeu algo do equipamento: ele passa a contar como ATENDIDO nesta atividade. */
export async function marcarAtendido(vinculo: { id: string; feito: boolean }, quando: Date = new Date()) {
  if (vinculo.feito) return;
  await prisma.atividadeEquipamento.update({ where: { id: vinculo.id }, data: { feito: true, feitoEm: quando } });
  vinculo.feito = true;
}

/**
 * O item pode ser respondido para este equipamento? Sim se é um item ATIVO do checklist do tipo dele,
 * ou se já foi respondido antes (item que saiu do checklist continua editável onde já tem resposta).
 * Pelo app, também o que saiu do checklist com a visita já no celular: o técnico sem sinal respondeu o que a tela mostrava.
 */
export async function itemDoEquipamento(empresaId: string, atividadeId: string, equipamento: { id: string; tipoEquipamentoId: string | null }, itemId: string, canal: ContextoExecucao["canal"] = "escritorio") {
  const item = await prisma.checklistTipoItem.findFirst({
    where: { id: itemId, empresaId },
    select: { id: true, texto: true, ativo: true, tipoEquipamentoId: true, tipoResposta: true, formatoResposta: true, unidade: true, grandeza: true, valorMin: true, valorMax: true },
  });
  if (!item) return null;
  if ((item.ativo || canal === "app") && item.tipoEquipamentoId === equipamento.tipoEquipamentoId) return item;
  const ja = await prisma.checklistResposta.findFirst({ where: { atividadeId, equipamentoId: equipamento.id, itemId }, select: { id: true } });
  return ja ? item : null;
}
