/**
 * Assinatura do Frivo: o SOMENTE LEITURA por falta de pagamento (depois da carência), no middleware. Regra pura e segura
 * para o Edge: sem banco e sem node:crypto.
 *
 * Como o perfil Contador (lib/acesso/somente-leitura), mas por um motivo que não é do perfil:
 *  - o token traz `assinaturaBloqueada`, do cadastro de agora (lib/sessao-ativa, a cada leitura da sessão no servidor);
 *    quando a situação muda, o cookie é regravado (SincronizarAcesso), sem derrubar a sessão de ninguém;
 *  - todo pedido que grava (POST, PUT, PATCH, DELETE) é recusado com 403, menos o que é da própria conta e a assinatura
 *    (ver as faturas e pagar), que destrava o resto;
 *  - as telas abrem todas: consultar e exportar continua valendo. Nada é apagado.
 */
import { LIBERADOS_SOMENTE_LEITURA } from "@/lib/acesso/somente-leitura";
import { MENSAGEM_ASSINATURA_BLOQUEADA } from "@/lib/assinatura/regras";

export { MENSAGEM_ASSINATURA_BLOQUEADA };

const METODOS_DE_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

/** O que grava mesmo com a assinatura em atraso: a própria conta e a assinatura (para pagar e trocar a forma). */
export const LIBERADOS_ASSINATURA_BLOQUEADA = [...LIBERADOS_SOMENTE_LEITURA, "/api/assinatura"] as const;

const sob = (pathname: string, r: string) => pathname === r || pathname.startsWith(`${r}/`);

export function assinaturaBloqueadaNoToken(user: unknown): boolean {
  return !!user && typeof user === "object" && (user as { assinaturaBloqueada?: unknown }).assinaturaBloqueada === true;
}

/** null = segue; "grava" = recusar com 403 (API em JSON; página, que só seria um POST de server action, em texto). */
export function decisaoAssinatura(pathname: string, metodo: string, user: unknown): { tipo: "grava"; api: boolean } | null {
  if (!assinaturaBloqueadaNoToken(user)) return null;
  if (METODOS_DE_LEITURA.has(metodo.toUpperCase())) return null;
  if (LIBERADOS_ASSINATURA_BLOQUEADA.some((r) => sob(pathname, r))) return null;
  return { tipo: "grava", api: pathname === "/api" || pathname.startsWith("/api/") };
}
