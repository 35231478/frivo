/**
 * PROJETOS / OBRAS (O-5, o diário no envio) — as OPÇÕES DO LINK do cliente (relatório da obra e boletim de medição), assinadas. O
 * link leva `o=<payload>.<assinatura>`: o payload (base64url) diz se o diário de obra entra, se as anotações do
 * escritório entram e o período do diário; a assinatura é um HMAC-SHA256 (com NEXTAUTH_SECRET) do payload e do token
 * do link, cortado em 22 caracteres. Mexer no link (ligar as anotações, alargar o período, trocar o token) invalida a
 * assinatura e o diário simplesmente não aparece. Só no servidor.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface OpcoesDiario { diario: boolean; anotacoes: boolean; de: string | null; ate: string | null }
export const OPCOES_DIARIO_DESLIGADO: OpcoesDiario = Object.freeze({ diario: false, anotacoes: false, de: null, ate: null });

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const TAMANHO_ASSINATURA = 22;
/** Só nos testes, quando não há NEXTAUTH_SECRET */
const SEGREDO_DE_TESTE = "frivo-opcoes-link-segredo-de-teste";

function segredo(): string | null {
  const s = process.env.NEXTAUTH_SECRET;
  if (s) return s;
  return process.env.NODE_ENV === "test" ? SEGREDO_DE_TESTE : null;
}
const assinatura = (chave: string, payload: string, vinculo: string) =>
  createHmac("sha256", chave).update(`diario-obra:${vinculo}:${payload}`).digest("base64url").slice(0, TAMANHO_ASSINATURA);
const data = (v: unknown) => (typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

/**
 * As opções assinadas para o link de `vinculo` (o token do relatório ou da medição). Sem o diário, ou sem segredo
 * configurado, não há o que assinar: null (o link vai sem `o` e o diário fica de fora).
 */
export function assinarOpcoesDiario(o: { diario: boolean; anotacoes?: boolean; de?: string | null; ate?: string | null }, vinculo: string): string | null {
  const chave = segredo();
  if (!o.diario || !chave) return null;
  const corpo: Record<string, string | number> = { d: 1, a: o.anotacoes ? 1 : 0 };
  const de = data(o.de), ate = data(o.ate);
  if (de) corpo.de = de;
  if (ate) corpo.ate = ate;
  const payload = Buffer.from(JSON.stringify(corpo)).toString("base64url");
  return `${payload}.${assinatura(chave, payload, vinculo)}`;
}

/** As opções conferidas do link de `vinculo`. Ausentes, adulteradas ou sem segredo: tudo desligado */
export function lerOpcoesDiario(valor: string | null | undefined, vinculo: string): OpcoesDiario {
  const chave = segredo();
  if (!chave || !valor || valor.length > 400) return { ...OPCOES_DIARIO_DESLIGADO };
  const partes = valor.split(".");
  if (partes.length !== 2 || !partes[0] || partes[1].length !== TAMANHO_ASSINATURA) return { ...OPCOES_DIARIO_DESLIGADO };
  const [payload, recebida] = partes;
  const esperada = Buffer.from(assinatura(chave, payload, vinculo));
  const veio = Buffer.from(recebida);
  if (veio.length !== esperada.length || !timingSafeEqual(veio, esperada)) return { ...OPCOES_DIARIO_DESLIGADO };
  try {
    const c = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!c || typeof c !== "object" || c.d !== 1) return { ...OPCOES_DIARIO_DESLIGADO };
    return { diario: true, anotacoes: c.a === 1, de: data(c.de), ate: data(c.ate) };
  } catch { return { ...OPCOES_DIARIO_DESLIGADO }; }
}
