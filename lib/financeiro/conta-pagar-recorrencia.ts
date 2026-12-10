/**
 * DESPESA RECORRENTE (contas a pagar) — as regras puras vêm do módulo comum (lib/financeiro/recorrencia.ts, P4); aqui
 * ficam só as mensagens e a validação com as palavras da despesa.
 */
import { validarRegraComum, type RegraRecorrencia } from "./recorrencia";

export * from "./recorrencia";

export const MSG_ENCERRADA = "Esta despesa recorrente já foi encerrada.";
export const MSG_JA_RECORRENTE = "Esta conta já faz parte de uma despesa recorrente.";

/** Valida a regra da despesa; `comFim` na regra nova (sempre com fim, até MAX_OCORRENCIAS). */
export function validarRegra(r: Partial<RegraRecorrencia> & { valor?: unknown; descricao?: string }, o: { comFim?: boolean } = {}): string | null {
  return validarRegraComum(r, { msgDescricao: "Descreva a despesa (ex.: Aluguel do galpão).", comFim: o.comFim });
}
