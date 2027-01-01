/**
 * O medidor com a IA DE VERDADE: as travas do gasto. Puro, sem banco e sem rede.
 *  - só roda com o modo, a chave própria e o teto escritos na linha de comando, fora do CI e em banco local;
 *  - antes de cada chamada reserva o PIOR custo dela: se não couber no teto, a chamada não sai;
 *  - o que não dá para saber se foi cobrado (sem resposta, tempo esgotado) conta pelo pior custo.
 */
import type { ClienteIA } from "@/lib/ia/assistente";
import { PRECOS_MODELO_IA } from "@/lib/ia/precos";

/** Nem por engano de digitação passa disto */
export const TETO_MAXIMO_USD = 20;
/** O modelo que assume uma recusa pode custar mais: a conta usa o preço mais alto entre os possíveis */
const PRECO_ALTO = { entrada: 5, saida: 25, cacheLeitura: 0.5, cacheEscrita: 6.25 };

export type Modo = "parado" | "ensaio" | "real";
export interface Pedido { modo: Modo; tetoUsd: number; amostra: number; chave: string; porta: "aberta" | "atual"; saida: string | null }

export const bancoLocal = (url = "") => { try { return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname); } catch { return false; } };

/** O que a linha de comando pediu. Falta ou sobra algo no modo real: erro, e nada roda */
export function lerPedido(env: Record<string, string | undefined>): Pedido {
  const modo = env.MEDIR_IA || "parado", amostra = Number(env.MEDIR_AMOSTRA || 50), porta = env.MEDIR_PORTA || "aberta";
  if (modo !== "parado" && modo !== "ensaio" && modo !== "real") throw new Error("MEDIR_IA aceita ensaio ou real.");
  const pedido: Pedido = { modo, tetoUsd: 0, amostra, chave: "", porta: porta === "atual" ? "atual" : "aberta", saida: env.MEDIR_SAIDA || null };
  if (modo === "parado") return pedido;
  if (!bancoLocal(env.PG_TESTE_URL)) throw new Error("PG_TESTE_URL precisa apontar para um PostgreSQL local.");
  if (!Number.isInteger(amostra) || amostra < 1 || amostra > 50) throw new Error("MEDIR_AMOSTRA vai de 1 a 50 frases por lista.");
  if (modo === "ensaio") return pedido;
  const teto = Number(env.MEDIR_TETO_USD);
  if (env.CI) throw new Error("A medida com a IA de verdade não roda no CI.");
  if (!(teto > 0 && teto <= TETO_MAXIMO_USD)) throw new Error(`MEDIR_TETO_USD é obrigatório e vai até ${TETO_MAXIMO_USD}.`);
  if (!env.MEDIDOR_ANTHROPIC_API_KEY) throw new Error("Falta MEDIDOR_ANTHROPIC_API_KEY. A chave do sistema não é usada aqui.");
  if (!pedido.saida) throw new Error("MEDIR_SAIDA é obrigatório: a pasta onde cada resposta paga fica guardada.");
  return { ...pedido, tetoUsd: teto, chave: env.MEDIDOR_ANTHROPIC_API_KEY };
}

export class TetoAtingido extends Error { constructor() { super("Teto de gasto da medida atingido."); } }

interface UsoApi { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
/** `pedido`: o modelo que a chamada pediu */
export function custoDaResposta(r: { model?: string; usage: UsoApi }, pedido: string): number {
  const p = r.model === pedido ? PRECOS_MODELO_IA : PRECO_ALTO, u = r.usage;
  return ((u.input_tokens ?? 0) * p.entrada + (u.output_tokens ?? 0) * p.saida + (u.cache_read_input_tokens ?? 0) * p.cacheLeitura + (u.cache_creation_input_tokens ?? 0) * p.cacheEscrita) / 1e6;
}
/** Dois caracteres por token (o real fica perto de 3,5), tudo como escrita de cache, e a resposta no tamanho máximo */
export const piorCusto = (req: { max_tokens: number; system?: unknown; tools?: unknown; messages: unknown }) =>
  ((JSON.stringify([req.system, req.tools, req.messages]).length / 2) * PRECO_ALTO.cacheEscrita + req.max_tokens * PRECO_ALTO.saida) / 1e6;

export interface Conta { gasto: number; reservado: number; chamadas: number; parou: boolean; uso: { entrada: number; saida: number; cacheLeitura: number; cacheEscrita: number } }

/** O cliente da API que não passa do teto, mesmo com várias perguntas ao mesmo tempo. A nova tentativa também é contada */
export function clienteComTeto(api: ClienteIA, tetoUsd: number, o: { esperar?: (ms: number) => Promise<void>; conta?: Conta } = {}) {
  const conta: Conta = o.conta ?? { gasto: 0, reservado: 0, chamadas: 0, parou: false, uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 } };
  const esperar = o.esperar ?? ((ms) => new Promise<void>((ok) => setTimeout(ok, ms)));
  const umaVez = async (req: any, opcoes: any) => {
    const pior = piorCusto(req);
    if (conta.parou || conta.gasto + conta.reservado + pior > tetoUsd) { conta.parou = true; throw new TetoAtingido(); }
    conta.reservado += pior;
    conta.chamadas++;
    try {
      const r = await (api.beta.messages.create as any)(req, { ...opcoes, maxRetries: 0 });
      conta.gasto += custoDaResposta(r, req.model);
      conta.uso.entrada += r.usage.input_tokens ?? 0; conta.uso.saida += r.usage.output_tokens ?? 0;
      conta.uso.cacheLeitura += r.usage.cache_read_input_tokens ?? 0; conta.uso.cacheEscrita += r.usage.cache_creation_input_tokens ?? 0;
      return r;
    } catch (e) {
      // Recusado antes de gerar (4xx, 429, 529): a API não cobra. O resto conta pelo pior
      const s = (e as { status?: number }).status;
      if (!(typeof s === "number" && ((s >= 400 && s < 500) || s === 529))) conta.gasto += pior;
      throw e;
    } finally { conta.reservado -= pior; }
  };
  const create = async (req: any, opcoes: any) => {
    for (let n = 0; ; n++) {
      try { return await umaVez(req, opcoes); } catch (e) {
        const s = (e as { status?: number }).status;
        if ((s !== 429 && s !== 529) || n >= 2 || opcoes?.signal?.aborted) throw e;
        await esperar(4_000 * 2 ** n);
      }
    }
  };
  return { cliente: { beta: { messages: { create } } } as unknown as ClienteIA, conta };
}

/** Uma resposta medida, como fica guardada */
export interface Medida {
  tarefa: string; n: number; lista: "pedido" | "parecida"; fala: string;
  /** Pedido: o cartão bate com o gabarito, ou a pergunta saiu onde devia. Parecida: nenhum cartão desta tarefa */
  certa: boolean;
  /** A regra por palavras (ou a dúvida de período) teria parado esta frase antes */
  regraPara: boolean;
  /** Consultou algum registro antes de preparar */
  leuAntes: boolean;
  veio: string; custoUsd: number;
}

/** Com a IA decidindo (`ia`) e com a regra por palavras por cima, como era antes (`comRegra`) */
export function placar(ms: readonly Medida[]) {
  const pedidos = ms.filter((m) => m.lista === "pedido"), fora = ms.filter((m) => m.lista === "parecida");
  return {
    pedidos: pedidos.length, parecidas: fora.length,
    ia: { certas: pedidos.filter((m) => m.certa).length, alarmes: fora.filter((m) => !m.certa).length },
    comRegra: { certas: pedidos.filter((m) => m.certa && !m.regraPara).length, alarmes: fora.filter((m) => !m.certa && !m.regraPara).length },
    leuAntes: ms.filter((m) => m.leuAntes).length, custoUsd: ms.reduce((s, m) => s + m.custoUsd, 0),
  };
}
