/**
 * Agenda (anotação do Edione, 07/12): agendar exige horário. O campo da hora já vem com a hora padrão da empresa
 * (Configuracao.agendaHoraPadrao) e a pessoa troca. Puro (tela, rota e testes).
 */
import { z } from "zod";
import { chaveDiaBR, horaBR, instanteBR } from "@/lib/fuso";

/** Padrão de fábrica: a hora que a tela já sugeria antes de virar configuração */
export const HORA_PADRAO_AGENDA_FABRICA = "08:00";

/** O mesmo título do calendário e da lista do dia para as OS antigas sem hora marcada */
export const GRUPO_A_DEFINIR_HORARIO = "A definir horário";

/** A recusa do servidor quando o agendamento chega sem hora */
export const MSG_AGENDAR_SEM_HORARIO = "Informe o horário do agendamento.";

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A hora padrão gravada, ou a de fábrica quando não há ou não é uma hora válida */
export function horaPadraoAgenda(gravada: string | null | undefined): string {
  return gravada && HORA.test(gravada) ? gravada : HORA_PADRAO_AGENDA_FABRICA;
}

export const horaPadraoAgendaSchema = z.object({
  horaPadrao: z.string().regex(HORA, "Informe a hora no formato hh:mm (00:00 a 23:59)."),
});

/** Separa os cartões do dia: com hora marcada (ou em curso desde outro dia) e "a definir horário" (a ordem de cada grupo fica como veio) */
export function separarPorHorario<T extends { hora: string | null; desde?: string | null }>(cards: T[]): { comHora: T[]; aDefinir: T[] } {
  return { comHora: cards.filter((c) => !!c.hora || !!c.desde), aDefinir: cards.filter((c) => !c.hora && !c.desde) };
}

/**
 * 17/12 (anotação do Edione: "não pode haver OS sem horário"): o instante do DIA (em Brasília) de `dia` na hora `hora`
 * ("hh:mm"). `dia` é uma chave "AAAA-MM-DD" ou um instante qualquer daquele dia. Usado pelos geradores (cronograma do
 * PMOC, obra e plano de visitas), que antes gravavam o meio-dia "sem horário".
 */
export function naHora(dia: Date | string, hora: string): Date {
  const chave = typeof dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : chaveDiaBR(dia);
  const [a, m, d] = chave.split("-").map(Number);
  const [h, min] = horaPadraoAgenda(hora).split(":").map(Number);
  return instanteBR(a, m - 1, d, h, min);
}

/**
 * A hora da visita que um gerador muda de dia: a que ela já tinha, se tinha; senão (visita antiga "sem horário" ou sem
 * data), a hora padrão da empresa. Assim a visita remarcada nunca volta a ficar sem horário.
 */
export function horaAoRemarcar(atual: { dataAgendada: Date | null; semHorario: boolean } | null | undefined, padrao: string): string {
  return atual?.dataAgendada && !atual.semHorario ? horaBR(atual.dataAgendada) : horaPadraoAgenda(padrao);
}
