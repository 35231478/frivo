/**
 * SEG-15: o "Sair" corta o acesso NA HORA. O token (JWT) fica no aparelho e valeria até vencer — quem copiou o
 * cookie antes do "Sair" continuaria entrando. Cada login tem um código próprio no token (no sistema e no app, o
 * nonce `sa` do login; no portal, `sid`). O "Sair" guarda esse código no cadastro (`sessoesEncerradas`) e o servidor
 * recusa o token que o traz, na leitura seguinte — a mesma conferência da senha trocada (lib/sessao-ativa,
 * lib/sessao-portal).
 *
 * Só ESTE login cai: os outros aparelhos da pessoa (o notebook e o celular do escritório) continuam. Sem imports:
 * roda em qualquer runtime. A lista guarda os últimos {@link LIMITE_SESSOES_ENCERRADAS} códigos (um token vale no
 * máximo 30 dias; ninguém sai 50 vezes nesse tempo).
 */
export const LIMITE_SESSOES_ENCERRADAS = 50;

/** O código do login que o token traz (null = token antigo, de antes do código) */
export function codigoDaSessao(token: { sa?: unknown; sid?: unknown } | null | undefined, campo: "sa" | "sid"): string | null {
  const v = token?.[campo];
  return typeof v === "string" && v ? v : null;
}

/** Este login já saiu? (lista vazia ou token sem código = segue valendo) */
export function sessaoFoiEncerrada(encerradas: readonly string[] | null | undefined, codigo: string | null): boolean {
  return !!codigo && Array.isArray(encerradas) && encerradas.includes(codigo);
}

/** A lista depois de encerrar `codigo`: sem repetir, só as últimas {@link LIMITE_SESSOES_ENCERRADAS} */
export function comSessaoEncerrada(encerradas: readonly string[] | null | undefined, codigo: string): string[] {
  const antes = (Array.isArray(encerradas) ? encerradas : []).filter((c) => c !== codigo);
  return [...antes, codigo].slice(-LIMITE_SESSOES_ENCERRADAS);
}
