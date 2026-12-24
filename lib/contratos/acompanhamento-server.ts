import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeDiaCivil } from "@/lib/fuso";
import { CAMPOS_PRAZO_ATENDIMENTO_OS } from "@/lib/atendimento/prazo-server";
import { acompanhamentoDoContrato, maisRecentePrimeiro, situacaoDoPrazo, visitaDaLista, type Acompanhamento, type SituacaoPrazoContrato } from "@/lib/contratos/acompanhamento";

/** Uma linha das listas "Agendamentos" e "Ocorrências" do contrato */
export interface OsDaLista {
  id: string;
  numero: string;
  descricao: string;
  status: string;
  /** O agendamento da visita (ISO), ou a previsão da OS; null = ainda não agendada */
  data: string | null;
  /** A data tem hora marcada (a visita agendada com horário) */
  comHora: boolean;
  tipo: string | null;
  local: string | null;
  /** Quem executa a visita: o técnico responsável ou, sem ele, a equipe */
  responsavel: string | null;
  /** O plano de manutenção que gerou a OS (só nos agendamentos) */
  plano: { id: string; nome: string } | null;
  prazo: SituacaoPrazoContrato | null;
}

export interface OsDoContrato extends Acompanhamento {
  listas: { previstas: OsDaLista[]; ocorrencias: OsDaLista[] };
  /** Uma das listas passou do teto: a tela avisa que não mostra todas */
  cortada: boolean;
}

/** Teto de leitura de cada lista (os números contam todas). Nos agendamentos: as próximas primeiro, depois as mais recentes. */
export const LIMITE_OS_CONTRATO = 300;

/**
 * As OS do contrato: as dele (contratoId) e as que o cronograma de um plano ligado a ele gerou (o plano
 * guarda o contrato; a OS do plano pode não ter o contratoId). Multiempresa: sempre pela empresa da sessão. `escopo` é o
 * "Ver só os próprios" de quem olha (lib/escopo/proprios: filtroOrdens), que vale aqui como nas outras listas de OS.
 */
export async function osDoContrato(
  empresaId: string, contratoId: string, escopo: Prisma.OrdemServicoWhereInput = {}, agora: Date = new Date(),
): Promise<OsDoContrato> {
  const doPlano: Prisma.OrdemServicoWhereInput = { pmocExecucoes: { some: { pmoc: { contratoId, empresaId } } } };
  const daEmpresa = (w: Prisma.OrdemServicoWhereInput): Prisma.OrdemServicoWhereInput => ({ AND: [{ empresaId }, w, escopo] });
  const execucao = { where: { pmoc: { contratoId } }, select: { pmoc: { select: { id: true, nome: true } } }, take: 1 } as const;
  const select = {
    ...CAMPOS_PRAZO_ATENDIMENTO_OS, id: true, numero: true, descricao: true, previsaoConclusao: true, criadoEm: true,
    tipoOs: { select: { nome: true } }, unidade: { select: { nome: true } }, pmocExecucoes: execucao,
    atividades: { select: { status: true, dataAgendada: true, semHorario: true, tecnico: { select: { nome: true } }, equipe: { select: { nome: true } } } },
  } as const;
  const hoje = hojeDiaCivil(agora);
  // "hoje" só separa as próximas visitas das anteriores, para o teto de leitura; quem diz se a OS atrasou é situacaoDoPrazo
  // Cada lista tem o seu teto: um contrato com muitas visitas por vir não esconde o chamado do cliente
  const ler = (w: Prisma.OrdemServicoWhereInput, orderBy: Prisma.OrdemServicoOrderByWithRelationInput[]) =>
    prisma.ordemServico.findMany({ where: daEmpresa(w), select, orderBy, take: LIMITE_OS_CONTRATO });
  const [contagem, porVir, passadas, avulsas] = await Promise.all([
    // Os números contam todas (o select mínimo)
    prisma.ordemServico.findMany({ where: daEmpresa({ OR: [{ contratoId }, doPlano] }), select: { ...CAMPOS_PRAZO_ATENDIMENTO_OS, pmocExecucoes: execucao } }),
    ler({ AND: [doPlano, { previsaoConclusao: { gte: hoje } }] }, [{ previsaoConclusao: "asc" }, { id: "asc" }]),
    ler({ AND: [doPlano, { OR: [{ NOT: { previsaoConclusao: { gte: hoje } } }, { previsaoConclusao: null }] }] }, [{ previsaoConclusao: { sort: "desc", nulls: "last" } }, { id: "desc" }]),
    ler({ AND: [{ contratoId }, { NOT: doPlano }] }, [{ criadoEm: "desc" }, { id: "desc" }]),
  ]);
  const linha = (o: (typeof porVir)[number], prevista: boolean): OsDaLista => {
    const v = visitaDaLista(o.atividades);
    return {
      id: o.id, numero: o.numero, descricao: o.descricao, status: o.status,
      data: (v?.dataAgendada ?? o.previsaoConclusao)?.toISOString() ?? null, comHora: !!v?.dataAgendada && !v.semHorario,
      tipo: o.tipoOs?.nome ?? null, local: o.unidade?.nome ?? null,
      responsavel: v?.tecnico?.nome ?? v?.equipe?.nome ?? null,
      plano: prevista ? o.pmocExecucoes[0]?.pmoc ?? null : null,
      prazo: situacaoDoPrazo({ ...o, prevista }, agora),
    };
  };
  // Na ordem do calendário, como no Field
  const previstas = [...passadas.slice(0, Math.max(0, LIMITE_OS_CONTRATO - porVir.length)), ...porVir].map((o) => linha(o, true))
    .sort((a, b) => (a.data ?? "9").localeCompare(b.data ?? "9") || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  return {
    ...acompanhamentoDoContrato(contagem.map((o) => ({ ...o, prevista: o.pmocExecucoes.length > 0 })), agora),
    listas: { previstas, ocorrencias: avulsas.map((o) => linha(o, false)).sort(maisRecentePrimeiro) },
    cortada: porVir.length + passadas.length > LIMITE_OS_CONTRATO || avulsas.length >= LIMITE_OS_CONTRATO,
  };
}
