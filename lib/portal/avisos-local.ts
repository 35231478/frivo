/**
 * AVISOS POR LOCAL (#607, item g; PC2-16 e PC2-17). Regra pura: o servidor (lib/email) e os testes importam daqui.
 *
 * Os avisos ao cliente saem para os contatos de cada assunto (aba Comunicação: Ordens, Orçamentos, Financeiro). Este
 * filtro vem DEPOIS da escolha por assunto, num lugar só:
 *  - contato sem papel (todos os de hoje) e Administrador: recebem como sempre;
 *  - Usuário de local: só o que é de um dos locais dele. Aviso financeiro nunca. O que é do cliente inteiro (medição,
 *    pacote de documentos) ou não tem local, também não: abriria o que é dos outros locais.
 * Quem abriu o chamado recebe os avisos dele por outro caminho (`contatoOrigem`), que confere só `acessoEncerrado`.
 *
 * Quem saiu (24/12): o Usuário de local com o acesso inativado ou bloqueado não recebe mais aviso nenhum, nem o do
 * chamado que abriu. O contato segue no cadastro e volta a receber quando o acesso é reativado.
 */
import type { TipoComunicacao } from "@prisma/client";

/** De onde é o aviso: de um local (o da OS, do orçamento...) ou do cliente inteiro */
export type AlvoDoAviso = { unidadeId: string | null | undefined } | "CLIENTE";

export interface ContatoDoAviso {
  papelPortal?: string | null;
  locais?: readonly string[] | null;
  /** O acesso dele foi inativado ou bloqueado (`acessoEncerrado`) */
  saiu?: boolean;
}

/** O que diz se o acesso acabou: vai no `select` do contato de cada consulta de destinatário */
export const SELECT_ACESSO_DO_AVISO = { papelPortal: true, senha: true, acessoBloqueadoEm: true } as const;

/**
 * O acesso por local que foi tirado: inativado no portal ou revogado pela empresa (sem senha) ou bloqueado. Só vale para
 * o Usuário de local: o contato sem papel e o Administrador recebem pelo que a empresa marcou na aba Comunicação.
 */
export function acessoEncerrado(c: { papelPortal?: string | null; senha?: string | null; acessoBloqueadoEm?: Date | null } | null | undefined): boolean {
  return c?.papelPortal === "LOCAL" && (!c.senha || !!c.acessoBloqueadoEm);
}

export function recebeAvisoDoLocal(c: ContatoDoAviso, tipo: TipoComunicacao | `${TipoComunicacao}`, alvo: AlvoDoAviso = "CLIENTE"): boolean {
  if (c.papelPortal !== "LOCAL") return true;
  if (c.saiu || tipo === "FINANCEIRO" || alvo === "CLIENTE") return false;
  return !!alvo.unidadeId && (c.locais ?? []).includes(alvo.unidadeId);
}

/**
 * O filtro do banco para o que é do cliente inteiro (cobrança, obra, medição): fora o Usuário de local, mesmo quando ele é
 * o contato principal ou está marcado no Financeiro. A mesma regra de `recebeAvisoDoLocal` com o alvo "CLIENTE".
 */
export const CONTATO_DO_CLIENTE_INTEIRO = { OR: [{ papelPortal: null }, { papelPortal: { not: "LOCAL" } }] };
