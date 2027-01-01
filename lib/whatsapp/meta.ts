/**
 * ATENDIMENTO WHATSAPP — o cliente da WhatsApp Cloud API (Graph API da Meta), direto, sem BSP.
 *
 * Só servidor. Recebe as credenciais já decifradas (lib/whatsapp/conta-server) e:
 *  - manda o token SÓ no cabeçalho Authorization — nunca na URL, nunca em log, nunca na mensagem de erro;
 *  - devolve os erros da Meta já em português (motivoDoErro), sem repassar cabeçalho nem corpo da requisição.
 * A versão da Graph API vem de WHATSAPP_GRAPH_VERSION (padrão abaixo).
 */
import { motivoDoErro } from "./aviso";

export const VERSAO_GRAPH_PADRAO = "v24.0";
const versao = () => (/^v\d{1,3}\.\d$/.test(process.env.WHATSAPP_GRAPH_VERSION ?? "") ? process.env.WHATSAPP_GRAPH_VERSION! : VERSAO_GRAPH_PADRAO);
export const urlGraph = (caminho: string) => `https://graph.facebook.com/${versao()}/${caminho.replace(/^\//, "")}`;

/** Prazo de cada chamada à Meta */
const PRAZO_MS = 15_000;

export interface Credenciais {
  phoneNumberId: string;
  wabaId: string;
  token: string;
}

export class ErroMeta extends Error {
  constructor(message: string, readonly codigo: number | null, readonly status: number) {
    super(message);
    this.name = "ErroMeta";
  }
}

async function chamar<T = any>(token: string, metodo: "GET" | "POST" | "DELETE", caminho: string, corpo?: unknown | FormData): Promise<T> {
  const ehForm = typeof FormData !== "undefined" && corpo instanceof FormData;
  let res: Response;
  try {
    res = await fetch(urlGraph(caminho), {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, ...(corpo !== undefined && !ehForm ? { "Content-Type": "application/json" } : {}) },
      body: corpo === undefined ? undefined : ehForm ? (corpo as FormData) : JSON.stringify(corpo),
      signal: AbortSignal.timeout(PRAZO_MS),
      cache: "no-store",
    });
  } catch {
    throw new ErroMeta("Não foi possível falar com a Meta agora. Tente de novo em instantes.", null, 0);
  }
  const json: any = await res.json().catch(() => null);
  if (!res.ok || json?.error) {
    const e = json?.error ?? {};
    throw new ErroMeta(motivoDoErro(e.code, typeof e.error_data?.details === "string" ? e.error_data.details : typeof e.message === "string" ? e.message : null), Number(e.code) || null, res.status);
  }
  return json as T;
}

/* ───────── conexão ───────── */

export interface InfoNumero { numeroExibicao: string | null; nomeVerificado: string | null; qualidade: string | null }

/** Lê o número (confere token + phone number id) */
export async function lerNumero(c: Credenciais): Promise<InfoNumero> {
  const j = await chamar(c.token, "GET", `${encodeURIComponent(c.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`);
  return { numeroExibicao: j.display_phone_number ?? null, nomeVerificado: j.verified_name ?? null, qualidade: j.quality_rating ?? null };
}

/** O número pertence à WABA informada? (evita configurar o número de uma conta com a WABA de outra) */
export async function numeroEstaNaWaba(c: Credenciais): Promise<boolean> {
  const j = await chamar(c.token, "GET", `${encodeURIComponent(c.wabaId)}/phone_numbers?fields=id&limit=100`);
  return Array.isArray(j?.data) && j.data.some((n: any) => String(n?.id) === c.phoneNumberId);
}

/** Inscreve o app na WABA: sem isso a Meta não manda os avisos deste número ao webhook */
export async function inscreverAppNaWaba(c: Credenciais): Promise<void> {
  await chamar(c.token, "POST", `${encodeURIComponent(c.wabaId)}/subscribed_apps`);
}

/* ───────── Embedded Signup (o botão "Conectar WhatsApp", PR 5) ───────── */

/**
 * Troca o `code` do Embedded Signup pelo token da empresa (business integration system user token). O segredo do app
 * vai no CORPO do POST, nunca na URL; nada disso vai para log.
 */
export async function trocarCodigoPorToken(appId: string, appSecret: string, code: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(urlGraph("oauth/access_token"), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: appId, client_secret: appSecret, code }).toString(),
      signal: AbortSignal.timeout(PRAZO_MS),
      cache: "no-store",
    });
  } catch {
    throw new ErroMeta("Não foi possível falar com a Meta agora. Tente de novo em instantes.", null, 0);
  }
  const json: any = await res.json().catch(() => null);
  if (!res.ok || json?.error || typeof json?.access_token !== "string" || !json.access_token) {
    const e = json?.error ?? {};
    throw new ErroMeta(motivoDoErro(e.code, typeof e.message === "string" ? e.message : "A Meta não concluiu a conexão. Conecte de novo."), Number(e.code) || null, res.status);
  }
  return json.access_token as string;
}

/** Registra o número na Cloud API com o PIN de 6 dígitos da verificação em duas etapas (número novo na Cloud API) */
export async function registrarNumero(c: Credenciais, pin: string): Promise<void> {
  await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/register`, { messaging_product: "whatsapp", pin });
}

/* ───────── envio ───────── */

const destino = (para: string) => ({ messaging_product: "whatsapp", recipient_type: "individual", to: para });
const wamidDa = (j: any): string => {
  const id = j?.messages?.[0]?.id;
  if (typeof id !== "string" || !id) throw new ErroMeta("A Meta não devolveu o id da mensagem.", null, 200);
  return id;
};

export async function enviarTexto(c: Credenciais, para: string, texto: string, respostaA?: string | null): Promise<string> {
  return wamidDa(await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/messages`, {
    ...destino(para), type: "text", text: { body: texto, preview_url: false },
    ...(respostaA ? { context: { message_id: respostaA } } : {}),
  }));
}

/** O texto com até 3 botões de resposta (limites da Meta: corpo 1024, título do botão 20, id 256) */
export async function enviarBotoes(c: Credenciais, para: string, texto: string, botoes: { id: string; titulo: string }[], respostaA?: string | null): Promise<string> {
  return wamidDa(await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/messages`, {
    ...destino(para), type: "interactive",
    interactive: {
      type: "button", body: { text: texto.slice(0, 1024) },
      action: { buttons: botoes.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id.slice(0, 256), title: b.titulo.slice(0, 20) } })) },
    },
    ...(respostaA ? { context: { message_id: respostaA } } : {}),
  }));
}

/** O texto com um botão que abre um endereço (limites da Meta: corpo 1024, título do botão 20) */
export async function enviarLink(c: Credenciais, para: string, texto: string, link: { titulo: string; url: string }, respostaA?: string | null): Promise<string> {
  return wamidDa(await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/messages`, {
    ...destino(para), type: "interactive",
    interactive: { type: "cta_url", body: { text: texto.slice(0, 1024) }, action: { name: "cta_url", parameters: { display_text: link.titulo.slice(0, 20), url: link.url } } },
    ...(respostaA ? { context: { message_id: respostaA } } : {}),
  }));
}

/** Sobe o arquivo para a Meta e devolve o id da mídia (vale para o envio logo em seguida) */
export async function subirMidia(c: Credenciais, bytes: Uint8Array, mime: string, nome: string): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), nome);
  const j = await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/media`, form);
  if (typeof j?.id !== "string") throw new ErroMeta("A Meta não devolveu o id do arquivo.", null, 200);
  return j.id;
}

export async function enviarMidia(
  c: Credenciais, para: string, metaTipo: string, midiaId: string, o: { legenda?: string | null; nomeArquivo?: string | null; respostaA?: string | null } = {},
): Promise<string> {
  const objeto: Record<string, string> = { id: midiaId };
  // Áudio não tem legenda; documento leva o nome do arquivo
  if (o.legenda && metaTipo !== "audio") objeto.caption = o.legenda;
  if (metaTipo === "document" && o.nomeArquivo) objeto.filename = o.nomeArquivo;
  return wamidDa(await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/messages`, {
    ...destino(para), type: metaTipo, [metaTipo]: objeto, ...(o.respostaA ? { context: { message_id: o.respostaA } } : {}),
  }));
}

/** Envia um modelo (template) aprovado. `variaveis` = os {{1}}, {{2}}… do corpo, em ordem. */
export async function enviarModelo(c: Credenciais, para: string, nome: string, idioma: string, variaveis: string[] = []): Promise<string> {
  return wamidDa(await chamar(c.token, "POST", `${encodeURIComponent(c.phoneNumberId)}/messages`, {
    ...destino(para), type: "template",
    template: {
      name: nome, language: { code: idioma },
      ...(variaveis.length ? { components: [{ type: "body", parameters: variaveis.map((t) => ({ type: "text", text: t })) }] } : {}),
    },
  }));
}

/* ───────── recebimento de mídia ───────── */

/**
 * Baixa a mídia recebida: pergunta à Meta o endereço (vale poucos minutos) e baixa com o mesmo token.
 * Recusa acima de `limite` (pelo tamanho informado e pelo que chegou) e confere o sha256 quando a Meta informa.
 */
export async function baixarMidia(token: string, midiaId: string, limite: number): Promise<{ bytes: Uint8Array; mime: string }> {
  const info = await chamar(token, "GET", encodeURIComponent(midiaId));
  if (typeof info?.url !== "string" || !/^https:\/\//.test(info.url)) throw new ErroMeta("A Meta não devolveu o endereço do arquivo.", null, 200);
  if (Number(info.file_size) > limite) throw new ErroMeta("Arquivo grande demais para guardar no Frivo: veja no celular.", null, 413);
  let res: Response;
  try {
    res = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  } catch {
    throw new ErroMeta("Não foi possível baixar o arquivo da Meta agora. Tente de novo.", null, 0);
  }
  if (!res.ok) throw new ErroMeta("A Meta recusou o download do arquivo.", null, res.status);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > limite) throw new ErroMeta("Arquivo grande demais para guardar no Frivo: veja no celular.", null, 413);
  if (typeof info.sha256 === "string" && /^[0-9a-f]{64}$/i.test(info.sha256)) {
    const { createHash } = await import("node:crypto");
    if (createHash("sha256").update(bytes).digest("hex") !== info.sha256.toLowerCase()) throw new ErroMeta("O arquivo baixado não confere com o da Meta.", null, 200);
  }
  return { bytes, mime: typeof info.mime_type === "string" ? info.mime_type : "application/octet-stream" };
}
