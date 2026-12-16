import { atendimentoDaOs, temPrazoDeAtendimento, type SituacaoAtendimento } from "@/lib/atendimento/prazo";

/**
 * Item 5 dos contratos (Visualização como no Field): o ACOMPANHAMENTO do contrato, tudo derivado das OS (ninguém
 * digita). A OS PREVISTA é a que o cronograma de um plano de manutenção ligado ao contrato gerou; a OCORRÊNCIA é a OS
 * do contrato fora do plano (o chamado, a corretiva). O contrato não gera OS (decisão de 30/11): só lê as que existem.
 */

/** O prazo de atendimento da OS, dito como no Field: dentro, em risco ou violado (null = a OS não tem prazo) */
export type SituacaoPrazoContrato = "DENTRO" | "EM_RISCO" | "VIOLADO";

export const ROTULO_PRAZO_CONTRATO: Record<SituacaoPrazoContrato, string> = { DENTRO: "Dentro do prazo", EM_RISCO: "Em risco", VIOLADO: "Violado" };

export interface OsParaAcompanhar {
  status: string;
  origem?: string | null;
  contratoId?: string | null;
  chamadoAbertoEm?: Date | string | null;
  atendimentoComparecerAte?: Date | string | null;
  atendimentoResolverAte?: Date | string | null;
  atendimentoComparecidoEm?: Date | string | null;
  dataConclusao?: Date | string | null;
  /** true = gerada pelo cronograma de um plano ligado ao contrato */
  prevista: boolean;
}

const VIOLA: SituacaoAtendimento[] = ["ESTOURADO", "CUMPRIDO_FORA"];
const DENTRO: SituacaoAtendimento[] = ["NO_PRAZO", "CUMPRIDO"];

/**
 * A situação dos dois prazos (comparecer e resolver) numa só: violou um deles = violado; um vencendo = em risco; os que
 * contam dentro = dentro. Sem prazo, ou encerrada sem registro do cumprimento: null (não se afirma o que ninguém mediu).
 */
export function situacaoDoPrazo(os: OsParaAcompanhar, agora: Date = new Date()): SituacaoPrazoContrato | null {
  if (!temPrazoDeAtendimento(os)) return null;
  const { comparecer, resolver } = atendimentoDaOs(os, agora);
  const s = [comparecer.situacao, resolver.situacao];
  if (s.some((x) => VIOLA.includes(x))) return "VIOLADO";
  if (s.includes("VENCENDO")) return "EM_RISCO";
  if (s.some((x) => DENTRO.includes(x))) return "DENTRO";
  return null;
}

export interface ContagemOs { total: number; concluidas: number }
export interface Acompanhamento {
  previstas: ContagemOs;
  ocorrencias: ContagemOs;
  prazos: Record<SituacaoPrazoContrato, number>;
}

/** Os números da aba Acompanhamento. A OS cancelada não entra no total (não era para acontecer). */
export function acompanhamentoDoContrato(oss: OsParaAcompanhar[], agora: Date = new Date()): Acompanhamento {
  const r: Acompanhamento = { previstas: { total: 0, concluidas: 0 }, ocorrencias: { total: 0, concluidas: 0 }, prazos: { DENTRO: 0, EM_RISCO: 0, VIOLADO: 0 } };
  for (const os of oss) {
    if (os.status === "CANCELADA") continue;
    const c = os.prevista ? r.previstas : r.ocorrencias;
    c.total++;
    if (os.status === "CONCLUIDA") c.concluidas++;
    const p = situacaoDoPrazo(os, agora);
    if (p) r.prazos[p]++;
  }
  return r;
}

/** "3 de 12" com o percentual (null = nada previsto) */
export const percentualConcluido = (c: ContagemOs): number | null => (c.total ? Math.round((c.concluidas / c.total) * 100) : null);
