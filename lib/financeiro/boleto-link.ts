import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * O link do boleto no e-mail ao cliente. O Inter não entrega URL do boleto (só o PDF pela API), então o
 * Frivo assina um link próprio: id da conta + HMAC do id e do boleto atual, com o segredo do Auth. Sem
 * tabela e sem validade fixa: o link morre quando o boleto deixa de valer (cancelado, pago, vencido no
 * banco) ou é trocado por outro (alterar vencimento, nova emissão), porque a assinatura é do boleto.
 */
/** O PDF do banco (links de antes, que já foram por e-mail, continuam abrindo) */
const PREFIXO = "/api/publico/boleto/";
/** A página do boleto (Pix com QR, linha digitável e o PDF), legível no celular */
const PREFIXO_PAGINA = "/boleto/";

function segredo(): string | null {
  return process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? null;
}

const assinatura = (chave: string, contaId: string, boletoId: string) =>
  createHmac("sha256", chave).update(`boleto:${contaId}:${boletoId}`).digest("base64url");

/** O token do link (conta.assinatura); null sem segredo configurado. */
export function tokenDoBoleto(contaId: string, boletoId: string): string | null {
  const chave = segredo();
  return chave ? `${contaId}.${assinatura(chave, contaId, boletoId)}` : null;
}

/** O link da página do boleto; vazio sem endereço do sistema, sem segredo ou sem boleto (o e-mail sai sem o botão). */
export function linkDoBoleto(base: string, c: { id: string; boletoId: string | null }): string {
  if (!base || !c.boletoId) return "";
  const t = tokenDoBoleto(c.id, c.boletoId);
  return t ? `${base}${PREFIXO_PAGINA}${t}` : "";
}

/** O caminho da página do boleto dentro do próprio sistema (o "Pagar" das Faturas do portal); null sem boleto ou sem segredo */
export function paginaDoBoleto(c: { id: string; boletoId: string | null }): string | null {
  const t = c.boletoId ? tokenDoBoleto(c.id, c.boletoId) : null;
  return t ? `${PREFIXO_PAGINA}${t}` : null;
}

/** O link direto do PDF (o mesmo token) */
export function linkPdfDoBoleto(base: string, c: { id: string; boletoId: string | null }): string {
  if (!base || !c.boletoId) return "";
  const t = tokenDoBoleto(c.id, c.boletoId);
  return t ? `${base}${PREFIXO}${t}` : "";
}

/** O id da conta que o token diz ser; quem chama confere com conferirTokenDoBoleto depois de ler o boleto. */
export function contaDoToken(token: string): string | null {
  const [id, sig, ...resto] = token.split(".");
  return id && sig && resto.length === 0 ? id : null;
}

export function conferirTokenDoBoleto(token: string, boletoId: string): boolean {
  const chave = segredo();
  const [id, sig] = token.split(".");
  if (!chave || !id || !sig) return false;
  const esperado = Buffer.from(assinatura(chave, id, boletoId));
  const veio = Buffer.from(sig);
  return esperado.length === veio.length && timingSafeEqual(esperado, veio);
}
