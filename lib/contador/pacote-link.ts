import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * O link do pacote é de CADA contador: envio + contador + HMAC dos dois e do nonce do envio (o `token_hash`), com o
 * segredo do Auth. Assim revogar um contador derruba só o link dele, e o dos outros segue até vencer.
 */
function segredo(): string {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Não foi possível gerar o link do pacote. Fale com o suporte do Frivo.");
  return s;
}

const assinatura = (envioId: string, contadorId: string, nonce: string) =>
  createHmac("sha256", segredo()).update(`pacote-contador:${envioId}:${contadorId}:${nonce}`).digest("base64url");

export const tokenDoPacote = (envioId: string, contadorId: string, nonce: string) =>
  `${envioId}.${contadorId}.${assinatura(envioId, contadorId, nonce)}`;

/** O envio e o contador que o token diz ser; vale só depois de `conferirTokenDoPacote` */
export function lerTokenDoPacote(token: string): { envioId: string; contadorId: string; sig: string } | null {
  const m = /^([\w-]{1,64})\.([\w-]{1,64})\.([\w-]{43})$/.exec(token);
  return m ? { envioId: m[1], contadorId: m[2], sig: m[3] } : null;
}

export function conferirTokenDoPacote(t: { envioId: string; contadorId: string; sig: string }, nonce: string): boolean {
  const esperado = Buffer.from(assinatura(t.envioId, t.contadorId, nonce)), veio = Buffer.from(t.sig);
  return esperado.length === veio.length && timingSafeEqual(esperado, veio);
}
