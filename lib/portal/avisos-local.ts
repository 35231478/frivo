/**
 * AVISOS POR LOCAL (#607, item g; PC2-16 e PC2-17). Regra pura: o servidor (lib/email) e os testes importam daqui.
 *
 * Os avisos ao cliente saem para os contatos de cada assunto (aba Comunicação: Ordens, Orçamentos, Financeiro). Este
 * filtro vem DEPOIS da escolha por assunto, num lugar só:
 *  - contato sem papel (todos os de hoje) e Administrador: recebem como sempre;
 *  - Usuário de local: só o que é de um dos locais dele. Aviso financeiro nunca. O que é do cliente inteiro (medição,
 *    pacote de documentos) ou não tem local, também não: abriria o que é dos outros locais.
 * Quem abriu o chamado recebe os avisos dele por outro caminho (`contatoOrigem`), sem passar por aqui.
 */
import type { TipoComunicacao } from "@prisma/client";

/** De onde é o aviso: de um local (o da OS, do orçamento...) ou do cliente inteiro */
export type AlvoDoAviso = { unidadeId: string | null | undefined } | "CLIENTE";

export interface ContatoDoAviso {
  papelPortal?: string | null;
  locais?: readonly string[] | null;
}

export function recebeAvisoDoLocal(c: ContatoDoAviso, tipo: TipoComunicacao | `${TipoComunicacao}`, alvo: AlvoDoAviso = "CLIENTE"): boolean {
  if (c.papelPortal !== "LOCAL") return true;
  if (tipo === "FINANCEIRO" || alvo === "CLIENTE") return false;
  return !!alvo.unidadeId && (c.locais ?? []).includes(alvo.unidadeId);
}

/**
 * O filtro do banco para o que é do cliente inteiro (cobrança, obra, medição): fora o Usuário de local, mesmo quando ele é
 * o contato principal ou está marcado no Financeiro. A mesma regra de `recebeAvisoDoLocal` com o alvo "CLIENTE".
 */
export const CONTATO_DO_CLIENTE_INTEIRO = { OR: [{ papelPortal: null }, { papelPortal: { not: "LOCAL" } }] };
