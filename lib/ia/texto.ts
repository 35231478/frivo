import Anthropic from "@anthropic-ai/sdk";
import { ErroIA, MODELO_IA, custoUsd, type ClienteIA, type RespostaIA, type Uso } from "@/lib/ia/assistente";

/**
 * Um pedido de TEXTO à IA do Frivo (sem ferramentas e sem fotos): o Resumo da OS e o "Reescrever texto" da descrição
 * (OS igual ao Field, parte 7). Os mesmos cuidados da descrição do orçamento: o modelo da casa, o fallback do lado do
 * servidor quando o modelo recusa, os erros em português e o uso para o registro. O cliente da API é injetável nos
 * testes.
 */
/** Duas tentativas cabem no minuto da rota */
const TIMEOUT_MS = 25_000;

export async function pedirTextoIA(opts: { instrucoes: string; texto: string; cliente?: ClienteIA; maxTokens?: number; recusa: string }): Promise<RespostaIA> {
  if (!opts.cliente && !process.env.ANTHROPIC_API_KEY) throw new ErroIA("IA não configurada.", 503);
  const client = opts.cliente ?? new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });

  let resp: Anthropic.Beta.BetaMessage;
  try {
    resp = await client.beta.messages.create({
      model: MODELO_IA,
      max_tokens: opts.maxTokens ?? 3000,
      system: opts.instrucoes,
      output_config: { effort: "low" },
      // Se o modelo recusar por política, a API refaz no modelo recomendado
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: opts.texto }],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new ErroIA("A IA demorou demais para responder. Tente de novo.", 504);
    if (e instanceof Anthropic.AuthenticationError) throw new ErroIA("IA não configurada: chave da Anthropic inválida.", 503);
    if (e instanceof Anthropic.RateLimitError) throw new ErroIA("Muitos pedidos à IA ao mesmo tempo. Tente de novo em instantes.", 429);
    if (e instanceof Anthropic.APIError) throw new ErroIA("A IA está indisponível no momento. Tente de novo em alguns minutos.", 502);
    throw e;
  }

  const uso: Uso = {
    entrada: resp.usage.input_tokens ?? 0,
    saida: resp.usage.output_tokens ?? 0,
    cacheLeitura: resp.usage.cache_read_input_tokens ?? 0,
    cacheEscrita: resp.usage.cache_creation_input_tokens ?? 0,
  };
  const modelo = resp.model || MODELO_IA;
  const gasto = { uso, modelo, custoUsd: custoUsd(uso, modelo) };
  if (resp.stop_reason === "refusal") throw new ErroIA(opts.recusa, 422, gasto);
  const texto = resp.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
  if (!texto) throw new ErroIA("A IA não devolveu texto. Tente de novo.", 502, gasto);
  return { resposta: texto, ferramentas: [], ...gasto };
}
