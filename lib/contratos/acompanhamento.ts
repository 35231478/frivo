import { atendimentoDaOs, temPrazoDeAtendimento, type SituacaoAtendimento } from "@/lib/atendimento/prazo";

/**
 * Item 5 dos contratos (Visualização como no Field): o ACOMPANHAMENTO do contrato, tudo derivado das OS (ninguém
 * digita). A OS PREVISTA é a que o cronograma de um plano de manutenção ligado ao contrato gerou; a OCORRÊNCIA é a OS
 * do contrato fora do plano (o chamado, a corretiva). O contrato não gera OS (decisão de 30/11): só lê as que existem.
 */

/**
 * O prazo de atendimento da OS, dito como no Field (null = a OS não tem prazo). A concluída sai das três primeiras:
 * "Violado" é o que ainda pede ação; o que já terminou, no prazo ou não, é resultado.
 */
export type SituacaoPrazoContrato = "DENTRO" | "EM_RISCO" | "VIOLADO" | "CONCLUIDO_NO_PRAZO" | "CONCLUIDO_COM_VIOLACAO";

export const ROTULO_PRAZO_CONTRATO: Record<SituacaoPrazoContrato, string> = {
  DENTRO: "Dentro do prazo", EM_RISCO: "Em risco", VIOLADO: "Violado",
  CONCLUIDO_NO_PRAZO: "Concluído no prazo", CONCLUIDO_COM_VIOLACAO: "Concluído com violação",
};

/**
 * A OS como o motor do prazo a lê (os campos gravados vêm do select CAMPOS_PRAZO_ATENDIMENTO_OS de
 * lib/atendimento/prazo-server: os nomes das colunas não se repetem fora de lib/atendimento).
 */
export type OsParaAcompanhar = Parameters<typeof atendimentoDaOs>[0] & Parameters<typeof temPrazoDeAtendimento>[0] & {
  status: string;
  /** true = gerada pelo cronograma de um plano ligado ao contrato */
  prevista: boolean;
};

const VIOLA: SituacaoAtendimento[] = ["ESTOURADO", "CUMPRIDO_FORA"];
const DENTRO: SituacaoAtendimento[] = ["NO_PRAZO", "CUMPRIDO"];

/**
 * A situação dos dois prazos (comparecer e resolver) numa só: violou um deles = violado; um vencendo = em risco; os que
 * contam dentro = dentro. Na OS concluída, o mesmo resultado vira concluído no prazo ou com violação. Sem prazo, ou
 * encerrada sem registro do cumprimento: null (não se afirma o que ninguém mediu).
 */
export function situacaoDoPrazo(os: OsParaAcompanhar, agora: Date = new Date()): SituacaoPrazoContrato | null {
  if (!temPrazoDeAtendimento(os)) return null;
  const { comparecer, resolver } = atendimentoDaOs(os, agora);
  const s = [comparecer.situacao, resolver.situacao];
  const concluida = os.status === "CONCLUIDA";
  if (s.some((x) => VIOLA.includes(x))) return concluida ? "CONCLUIDO_COM_VIOLACAO" : "VIOLADO";
  if (s.includes("VENCENDO")) return "EM_RISCO";
  if (s.some((x) => DENTRO.includes(x))) return concluida ? "CONCLUIDO_NO_PRAZO" : "DENTRO";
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
  const r: Acompanhamento = { previstas: { total: 0, concluidas: 0 }, ocorrencias: { total: 0, concluidas: 0 }, prazos: { DENTRO: 0, EM_RISCO: 0, VIOLADO: 0, CONCLUIDO_NO_PRAZO: 0, CONCLUIDO_COM_VIOLACAO: 0 } };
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

/* ───────── as listas (Agendamentos e Ocorrências) ───────── */

/** A visita que a lista mostra: a próxima por fazer; com tudo feito, a última. A cancelada só quando não há outra. */
export function visitaDaLista<T extends { status: string; dataAgendada: Date | null }>(visitas: T[]): T | null {
  const t = (v: T) => v.dataAgendada?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const emOrdem = [...visitas].sort((a, b) => t(a) - t(b));
  const vivas = emOrdem.filter((v) => v.status !== "CANCELADA");
  return vivas.find((v) => v.status !== "CONCLUIDA") ?? vivas.at(-1) ?? emOrdem.at(-1) ?? null;
}

/** O filtro das listas. Situação vazia = todas, menos as canceladas (a mesma conta dos números do Acompanhamento). */
export interface FiltroOsContrato { situacao: string; tipo: string; prazo: string }
export const SEM_FILTRO: FiltroOsContrato = { situacao: "", tipo: "", prazo: "" };

export function filtrarOsContrato<T extends { status: string; tipo: string | null; prazo: SituacaoPrazoContrato | null }>(oss: T[], f: FiltroOsContrato): T[] {
  return oss.filter((o) => (f.situacao ? o.status === f.situacao : o.status !== "CANCELADA")
    && (!f.tipo || o.tipo === f.tipo) && (!f.prazo || o.prazo === f.prazo));
}

/** Ocorrências: da mais recente para a mais antiga pela data que a lista mostra; sem data, no alto (falta agendar) */
export const maisRecentePrimeiro = (a: { data: string | null; numero: string }, b: { data: string | null; numero: string }) =>
  (b.data ?? "9").localeCompare(a.data ?? "9") || b.numero.localeCompare(a.numero, "pt-BR", { numeric: true });
