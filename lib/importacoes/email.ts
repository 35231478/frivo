/**
 * IMPORTAÇÕES › e-mail de entrada (Resend) — as regras puras, sem banco e sem rede:
 *  - a configuração do servidor: domínio de recebimento, chave e segredo do webhook. Sem as três, o recebimento fica
 *    DESLIGADO (o webhook responde 404 e a tela não mostra a caixa);
 *  - o endereço de cada empresa (`notas-<sorteio>@<domínio>`) e o de quem mandou, tirados dos cabeçalhos;
 *  - o remetente autorizado (e-mail inteiro ou @domínio, cadastrado pela empresa);
 *  - a assinatura do webhook (padrão Standard Webhooks / Svix, que o Resend usa), conferida no corpo cru;
 *  - quais anexos entram: só PDF, imagem e XML, até 10 MB cada, até 10 por e-mail; a imagem pequena colada no corpo
 *    (logo, assinatura) fica de fora.
 * O e-mail é DADO, nunca instrução: o assunto e o corpo não são lidos nem guardados; só os anexos entram na fila.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { MAX_ARQUIVOS_POR_ENVIO, MIMES_PARA_FILA, TAMANHO_MAX_DOCUMENTO } from "@/lib/importacoes/fila";
import { mimeBase } from "@/lib/whatsapp/midia";

export interface ConfigRecebimento { dominio: string; chave: string; segredo: string }

/** As três variáveis de ambiente; faltando uma, o recebimento está desligado (null) */
export function configRecebimento(env: Record<string, string | undefined> = process.env): ConfigRecebimento | null {
  const dominio = (env.RESEND_RECEBIMENTO_DOMINIO ?? "").trim().toLowerCase();
  const chave = (env.RESEND_RECEBIMENTO_CHAVE ?? "").trim();
  const segredo = (env.RESEND_RECEBIMENTO_SEGREDO ?? "").trim();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dominio) || !chave || !segredo) return null;
  return { dominio, chave, segredo };
}

/* ───────── Endereços ───────── */

const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";
/** A parte antes do @, sorteada: `notas-` e 10 letras/números (sem 0/o/1/l/i, que se confundem) */
export function novoEndereco(sorteio: Uint8Array = randomBytes(10)): string {
  return `notas-${Array.from(sorteio.slice(0, 10), (b) => ALFABETO[b % ALFABETO.length]).join("")}`;
}
export const enderecoValido = (e: string) => /^notas-[a-z0-9]{10}$/.test(e);

/** O endereço de um cabeçalho ("Ana Souza <Ana@X.com>" ou "ana@x.com"), em minúsculas; inválido: null */
export function enderecoDoCabecalho(bruto: string | null | undefined): string | null {
  const s = (bruto ?? "").trim();
  const m = /<([^<>\s]+)>\s*$/.exec(s);
  const e = (m ? m[1] : s).trim().toLowerCase();
  return /^[^\s@<>"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e) && e.length <= 254 ? e : null;
}

/** A caixa (parte antes do @) a que o e-mail foi mandado, entre os destinatários do nosso domínio; `+algo` é ignorado */
export function caixaDoDestino(destinos: (string | null | undefined)[], dominio: string): string | null {
  for (const d of destinos) {
    const e = enderecoDoCabecalho(d);
    if (!e) continue;
    const [local, dom] = e.split("@");
    if (dom !== dominio) continue;
    const caixa = local.split("+")[0];
    if (enderecoValido(caixa)) return caixa;
  }
  return null;
}

/* ───────── Remetentes autorizados ───────── */

export const MAX_REMETENTES = 20;

/** Uma linha da lista: o e-mail inteiro ou o domínio com @ na frente; o resto é recusado (null) */
export function remetenteNormalizado(bruto: string): string | null {
  const s = bruto.trim().toLowerCase();
  if (/^@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return s;
  return enderecoDoCabecalho(s);
}

/** A lista que a empresa salvou: normalizada, sem repetir; uma linha inválida volta em `invalidos` */
export function listaDeRemetentes(linhas: string[]): { lista: string[]; invalidos: string[] } {
  const lista: string[] = [];
  const invalidos: string[] = [];
  for (const l of linhas) {
    if (!l.trim()) continue;
    const r = remetenteNormalizado(l);
    if (!r) invalidos.push(l.trim().slice(0, 80));
    else if (!lista.includes(r)) lista.push(r);
  }
  return { lista, invalidos };
}

/** Quem mandou está na lista (o e-mail igual ou o domínio igual; subdomínio NÃO vale) */
export function remetenteAutorizado(remetente: string | null, lista: string[]): boolean {
  if (!remetente) return false;
  const dominio = `@${remetente.split("@")[1]}`;
  return lista.includes(remetente) || lista.includes(dominio);
}

/* ───────── Assinatura do webhook ───────── */

/** O webhook vale por 5 minutos (reenvio antigo ou repetido de fora não entra) */
export const TOLERANCIA_ASSINATURA_S = 5 * 60;

export interface CabecalhosAssinatura { id: string | null; timestamp: string | null; assinatura: string | null }

/**
 * Confere a assinatura do Resend (Standard Webhooks): HMAC-SHA256 de `id.timestamp.corpo` com o segredo `whsec_…`
 * (base64), comparado em tempo constante com cada `v1,<base64>` do cabeçalho. Fora dos 5 minutos: inválida.
 */
export function assinaturaDoWebhookValida(corpo: string, c: CabecalhosAssinatura, segredo: string, agoraS = Math.floor(Date.now() / 1000)): boolean {
  if (!c.id || !c.timestamp || !c.assinatura || !segredo) return false;
  const ts = Number(c.timestamp);
  if (!Number.isInteger(ts) || Math.abs(agoraS - ts) > TOLERANCIA_ASSINATURA_S) return false;
  const chave = Buffer.from(segredo.startsWith("whsec_") ? segredo.slice(6) : segredo, "base64");
  if (!chave.length) return false;
  const esperada = createHmac("sha256", chave).update(`${c.id}.${c.timestamp}.${corpo}`).digest();
  return c.assinatura.split(" ").some((parte) => {
    const [versao, valor] = parte.split(",");
    if (versao !== "v1" || !valor) return false;
    const recebida = Buffer.from(valor, "base64");
    return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
  });
}

/* ───────── Anexos ───────── */

/** Imagem colada no corpo abaixo disto é logo ou assinatura, não documento */
export const TAMANHO_MIN_IMAGEM_EM_LINHA = 20 * 1024;
export const MAX_ANEXOS_POR_EMAIL = MAX_ARQUIVOS_POR_ENVIO;

export interface AnexoDoEmail { id: string; filename?: string | null; size: number; content_type: string; content_disposition?: string | null }

/** Os anexos que vão para a fila e, separados, os que ficaram de fora com o motivo (para a recusa na tela) */
export function anexosParaFila<T extends AnexoDoEmail>(anexos: T[]): { aceitos: T[]; recusados: { nome: string; motivo: string }[] } {
  const aceitos: T[] = [];
  const recusados: { nome: string; motivo: string }[] = [];
  for (const a of anexos) {
    const nome = (a.filename ?? "").trim() || "anexo";
    const mime = mimeBase(a.content_type);
    const emLinha = (a.content_disposition ?? "").toLowerCase() === "inline";
    if (emLinha && mime.startsWith("image/") && a.size < TAMANHO_MIN_IMAGEM_EM_LINHA) continue;
    if (!MIMES_PARA_FILA.includes(mime)) { recusados.push({ nome, motivo: "tipo de arquivo não aceito" }); continue; }
    if (a.size > TAMANHO_MAX_DOCUMENTO) { recusados.push({ nome, motivo: "maior que 10 MB" }); continue; }
    if (aceitos.length >= MAX_ANEXOS_POR_EMAIL) { recusados.push({ nome, motivo: `mais de ${MAX_ANEXOS_POR_EMAIL} anexos` }); continue; }
    aceitos.push(a);
  }
  return { aceitos, recusados };
}
