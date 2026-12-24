import Anthropic from "@anthropic-ai/sdk";
import { registrarUsoServico } from "@/lib/custos/registrar";
import { avisarLimiteIa, conferirLimiteIa } from "@/lib/ia/limite-server";
import { custoDosTokens } from "@/lib/ia/precos";

/**
 * Infraestrutura comum de leitura de fotos por IA (Claude com visão), usada pelo
 * cadastro de equipamento (etiqueta / placa da sala), de veículo (CRLV) e pelo
 * "Ler documento" da Nova despesa (foto ou PDF de nota, boleto e recibo).
 * - A chave vem de ANTHROPIC_API_KEY (nunca do código).
 * - A resposta tem formato fixo (JSON Schema estrito via structured outputs).
 * - Qualquer falha (sem chave, timeout, recusa, JSON inválido) vira `ErroOcr`; a tela
 *   cai para a digitação manual — o cadastro nunca trava por causa da IA.
 */

export const MODELO_OCR = "claude-opus-5-5";
const TIMEOUT_MS = 20_000; // por tentativa; o SDK repete 1x em timeout/429/5xx
export const TAMANHO_MAX_BYTES = 3 * 1024 * 1024; // a tela já reduz para ~1600px / JPEG (~200–500 KB)
export const TIPOS_IMAGEM = ["image/jpeg", "image/png", "image/webp"] as const;

export class ErroOcr extends Error {
  /** `gasto`: a leitura que o modelo cobrou e não serviu (recusa, cortada, fora do formato) */
  constructor(message: string, public status = 502, public gasto?: { uso: UsoOcr; modelo: string; custoUsd: number }) { super(message); }
}

/** Campo de texto opcional no JSON Schema. */
export const texto = { anyOf: [{ type: "string" }, { type: "null" }] };
/** Campo de lista fechada (ou null) no JSON Schema. */
export const umDe = (valores: string[]) => ({ anyOf: [{ type: "string", enum: valores }, { type: "null" }] });

/** Separa "data:image/jpeg;base64,...." e valida tipo/tamanho. */
export function lerDataUrl(dataUrl: unknown): { mediaType: (typeof TIPOS_IMAGEM)[number]; base64: string } {
  const m = typeof dataUrl === "string" ? /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null;
  if (!m) throw new ErroOcr("Imagem inválida. Envie outra.", 400);
  const mediaType = m[1] as (typeof TIPOS_IMAGEM)[number];
  if (!TIPOS_IMAGEM.includes(mediaType)) throw new ErroOcr("Formato não suportado (use JPG, PNG ou WEBP).", 400);
  if (Math.floor((m[2].length * 3) / 4) > TAMANHO_MAX_BYTES) throw new ErroOcr("Imagem muito grande.", 413);
  return { mediaType, base64: m[2] };
}

/**
 * Leitura de foto (etiqueta, placa, CRLV). Com `empresaId`, os tokens vão para uso_servicos_frivo (o custo por empresa
 * no painel do dono do Frivo); a gravação nunca atrapalha a leitura.
 */
export async function chamarClaude(prompt: string, schema: object, imagem: { mediaType: (typeof TIPOS_IMAGEM)[number]; base64: string }, empresaId?: string): Promise<unknown> {
  // O limite de gasto do mês da empresa; a tela cai para a digitação, como em qualquer falha da leitura
  const limite = empresaId ? await conferirLimiteIa(empresaId, { automatica: true }) : null;
  if (limite) throw new ErroOcr(limite, 429);
  const registrar = async (tokens: UsoOcr) => {
    if (!empresaId) return;
    await registrarUsoServico({ empresaId, item: "leitura-foto", tokens });
    await avisarLimiteIa(empresaId);
  };
  try {
    const r = await chamarClaudeArquivo(prompt, schema, { tipo: "imagem", ...imagem });
    await registrar(r.uso);
    return r.dados;
  } catch (e) {
    if (e instanceof ErroOcr && e.gasto) await registrar(e.gasto.uso);
    throw e;
  }
}

/** A foto (JPG/PNG/WEBP) ou o PDF que vai para a leitura */
export type ArquivoOcr =
  | { tipo: "imagem"; mediaType: (typeof TIPOS_IMAGEM)[number]; base64: string }
  | { tipo: "pdf"; base64: string };

/** Tokens da leitura, para o registro de custo (`ia_uso`) */
/** Confere o que a IA leu; se não serviu, o erro leva junto o que a leitura custou */
export function conferirLeitura<T>(r: { uso: UsoOcr; modelo: string }, conferir: () => T): T {
  try { return conferir(); } catch (e) {
    if (e instanceof Error) Object.assign(e, { gasto: { uso: r.uso, modelo: r.modelo, custoUsd: custoDosTokens(r.uso) } });
    throw e;
  }
}

export interface UsoOcr { entrada: number; saida: number; cacheLeitura: number; cacheEscrita: number }

/** Cliente da API (injetável nos testes) */
export type ClienteOcr = Pick<Anthropic, "beta">;

/**
 * A mesma leitura, também para PDF, devolvendo o uso de tokens e o modelo que respondeu (o custo vai para `ia_uso`).
 * Usada pelo "Ler documento" da Nova despesa (nota, boleto, recibo); a etiqueta e o CRLV seguem pelo `chamarClaude`.
 */
export async function chamarClaudeArquivo(
  prompt: string, schema: object, arquivo: ArquivoOcr,
  opts: { cliente?: ClienteOcr; timeoutMs?: number; maxTokens?: number } = {},
): Promise<{ dados: unknown; uso: UsoOcr; modelo: string }> {
  if (!opts.cliente && !process.env.ANTHROPIC_API_KEY) throw new ErroOcr("Leitura automática indisponível. Preencha os campos.", 503);
  const client = opts.cliente ?? new Anthropic({ timeout: opts.timeoutMs ?? TIMEOUT_MS, maxRetries: 1 });
  const bloco = arquivo.tipo === "pdf"
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: arquivo.base64 } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: arquivo.mediaType, data: arquivo.base64 } };
  let resposta: Anthropic.Beta.BetaMessage;
  try {
    resposta = await client.beta.messages.create({
      model: MODELO_OCR,
      max_tokens: opts.maxTokens ?? 4000,
      // Leitura de etiqueta é tarefa simples: esforço baixo = mais rápido e barato
      output_config: { effort: "low", format: { type: "json_schema", schema: schema as Record<string, unknown> } },
      // Se o modelo recusar por política, a API refaz no modelo recomendado (sem lista fixa para manter)
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{
        role: "user",
        content: [bloco, { type: "text", text: prompt }],
      }],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new ErroOcr("A leitura demorou demais. Tente de novo ou preencha os campos.", 504);
    if (e instanceof Anthropic.AuthenticationError) throw new ErroOcr("Leitura automática indisponível. Preencha os campos.", 503);
    if (e instanceof Anthropic.RateLimitError) throw new ErroOcr("Muitas leituras ao mesmo tempo. Tente de novo em instantes.", 429);
    if (e instanceof Anthropic.APIError) throw new ErroOcr("Leitura automática indisponível. Preencha os campos.", 502);
    throw new ErroOcr("A leitura automática não respondeu. Tente de novo.", 502);
  }
  const u = resposta.usage;
  const uso: UsoOcr = { entrada: u?.input_tokens ?? 0, saida: u?.output_tokens ?? 0, cacheLeitura: u?.cache_read_input_tokens ?? 0, cacheEscrita: u?.cache_creation_input_tokens ?? 0 };
  const modelo = resposta.model || MODELO_OCR;
  const gasto = { uso, modelo, custoUsd: custoDosTokens(uso) };
  if (resposta.stop_reason === "refusal") throw new ErroOcr("A imagem não pôde ser lida. Tire outra foto ou preencha os campos.", 422, gasto);
  if (resposta.stop_reason === "max_tokens") throw new ErroOcr("A leitura veio incompleta. Tente de novo.", 502, gasto);
  const texto = resposta.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text");
  let dados: unknown;
  try { dados = JSON.parse(texto?.text ?? ""); } catch { throw new ErroOcr("A leitura não deu certo. Tente de novo ou preencha os campos.", 502, gasto); }
  return { dados, uso, modelo };
}
