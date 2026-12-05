/**
 * Link público do relatório de ATIVIDADE: /relatorio/atividade/<id>?t=<token>.
 *
 * O token é o segredo (32 bytes aleatórios em base64url = 43 caracteres); o id sozinho não abre
 * nada. Sem token, com token errado ou com id inexistente a página responde a MESMA 404, então
 * não dá para descobrir (nem enumerar) quais relatórios existem trocando o id.
 *
 * Só no servidor (usa node:crypto). As telas recebem o link já montado.
 */
import { createHash, randomBytes } from "node:crypto";

export const BYTES_TOKEN_RELATORIO = 32;
const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Token novo ("Gerar novo link"). As atividades novas já nascem com um, gerado pelo banco. */
export function novoTokenRelatorio(): string {
  return randomBytes(BYTES_TOKEN_RELATORIO).toString("base64url");
}

/** Só um token no formato certo chega a ser procurado no banco (o resto já é 404). */
export function tokenRelatorioNoFormato(token: unknown): token is string {
  return typeof token === "string" && FORMATO_TOKEN.test(token);
}

export function linkRelatorioAtividade(atividade: { id: string; tokenRelatorio: string }): string {
  return `/relatorio/atividade/${encodeURIComponent(atividade.id)}?t=${atividade.tokenRelatorio}`;
}

/**
 * R4 (teste de campo 05/12): o CÓDIGO DE VERIFICAÇÃO do relatório ("4F2A-91C3"). Sai no PDF (com o QR que abre o
 * original, o mesmo link do relatório) e no rodapé da página do link: quem tem o papel lê o QR e confere que o código
 * é o mesmo. Vem do token por sha256 (não revela o token); "Gerar novo link" troca o código junto.
 */
export function codigoVerificacao(token: string): string {
  const h = createHash("sha256").update(`verificacao:${token}`).digest("hex").slice(0, 8).toUpperCase();
  return `${h.slice(0, 4)}-${h.slice(4)}`;
}
