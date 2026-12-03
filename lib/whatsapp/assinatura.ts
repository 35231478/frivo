/**
 * ATENDIMENTO WHATSAPP — a autenticação do webhook da Meta (puro: servidor e testes).
 *
 *  - X-Hub-Signature-256: "sha256=<hex>" = HMAC-SHA256 do CORPO CRU (os bytes como chegaram, antes de qualquer parse)
 *    com o segredo do app da Meta. Sem ela, ou errada, nada do aviso é lido.
 *  - Verify token: o texto combinado com a Meta na hora de cadastrar a URL (o GET com hub.challenge). No banco fica só
 *    o hash; a comparação é sempre em tempo constante.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const iguais = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** A assinatura do cabeçalho confere com o corpo cru e o segredo do app? */
export function assinaturaValida(corpoCru: string | Uint8Array, cabecalho: string | null | undefined, segredoApp: string | null | undefined): boolean {
  if (!cabecalho || !segredoApp) return false;
  const m = /^sha256=([0-9a-f]{64})$/i.exec(cabecalho.trim());
  if (!m) return false;
  const esperado = createHmac("sha256", segredoApp).update(typeof corpoCru === "string" ? Buffer.from(corpoCru, "utf8") : corpoCru).digest();
  return iguais(Buffer.from(m[1].toLowerCase(), "hex"), esperado);
}

/** A assinatura que a Meta mandaria (para os testes e o simulador) */
export const assinar = (corpoCru: string, segredoApp: string) => `sha256=${createHmac("sha256", segredoApp).update(corpoCru, "utf8").digest("hex")}`;

/** O hash guardado do verify token (sha256 em hexadecimal) */
export const hashVerifyToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** O token informado pela Meta confere com o hash guardado? */
export function verifyTokenConfere(informado: string | null | undefined, hashGuardado: string | null | undefined): boolean {
  if (!informado || !hashGuardado || !/^[0-9a-f]{64}$/.test(hashGuardado)) return false;
  return iguais(Buffer.from(hashVerifyToken(informado), "hex"), Buffer.from(hashGuardado, "hex"));
}

/** O token informado confere com um texto (o verify token do app do Frivo, no ambiente)? */
export function textoConfere(informado: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!informado || !esperado) return false;
  return iguais(Buffer.from(hashVerifyToken(informado), "hex"), Buffer.from(hashVerifyToken(esperado), "hex"));
}

/** Um verify token novo: 32 caracteres, só letras e números (a Meta aceita e é fácil de colar) */
export const novoVerifyToken = () => randomBytes(24).toString("base64url").replace(/[-_]/g, "x").slice(0, 32);

/** O identificador público da URL do webhook de uma conta (`?c=…`): não é segredo, só não é adivinhável */
export const novaChaveWebhook = () => randomBytes(16).toString("hex");
