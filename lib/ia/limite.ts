/**
 * Frivo IA: o LIMITE DE GASTO DO MÊS por empresa, na parte pura (a tela, o painel do dono e os testes leem daqui; a
 * leitura do banco está em lib/ia/limite-server).
 *
 * O limite é em dólar, como o custo gravado em cada uso, e quem define é o dono do Frivo (Admin › Assinaturas › Custos).
 * A empresa vê só a parte usada, em %. De 80% em diante, aviso. Em 100%, nada mais vai ao modelo até o mês virar; o que é
 * regra do sistema segue: telas, cartões já preparados, Sua semana, Alertas, "Contar o que foi feito" pela regra, XML da
 * nota e linha digitável.
 */
export const PARTE_AVISO_LIMITE = 0.8;

export type FaseLimite = "livre" | "aviso" | "acabou";

export interface EstadoLimite {
  usadoUsd: number;
  limiteUsd: number;
  /** A empresa tem limite próprio (senão, vale o padrão) */
  proprio: boolean;
  /** Parte usada, em % inteiro. Só chega a 100 quando o limite acabou de verdade */
  pct: number;
  fase: FaseLimite;
  /** O dia em que o mês vira: "01/01" */
  volta: string;
}

export function faseDoLimite(usadoUsd: number, limiteUsd: number): FaseLimite {
  if (usadoUsd >= limiteUsd) return "acabou";
  return usadoUsd >= limiteUsd * PARTE_AVISO_LIMITE ? "aviso" : "livre";
}

/** Arredonda para baixo: 99,9% não aparece como limite atingido */
export function pctDoLimite(usadoUsd: number, limiteUsd: number): number {
  if (usadoUsd >= limiteUsd) return 100;
  return Math.min(99, Math.floor((usadoUsd / limiteUsd) * 100 + 1e-9));
}

export const msgLimiteAcabou = (volta: string) => `Limite do mês da Frivo IA atingido. Volta em ${volta}. As telas do sistema seguem normais.`;
export const msgLimiteAviso = (pct: number, volta: string) => `Frivo IA em ${pct}% do limite do mês, que recomeça em ${volta}.`;

/** O que a conversa precisa saber do limite: a fase e o texto pronto (null = nada a dizer) */
export interface SituacaoLimite { fase: FaseLimite; texto: string | null }

/** O aviso do sino para quem gerencia as Configurações */
export function avisoDoSino(e: Pick<EstadoLimite, "fase" | "pct" | "volta">): { titulo: string; corpo: string } | null {
  if (e.fase === "livre") return null;
  if (e.fase === "aviso") return { titulo: `Frivo IA em ${e.pct}% do limite do mês`, corpo: `Em 100%, perguntas e leituras param até ${e.volta}. As telas seguem normais.` };
  return { titulo: "Limite do mês da Frivo IA atingido", corpo: `Perguntas, leituras e resumos voltam em ${e.volta}. As telas seguem normais.` };
}

/** Um minuto é o máximo da rota: o que sobra dele para uma chamada ao modelo */
export const PRAZO_ROTA_MS = 52_000;

/**
 * Quanto uma chamada pode demorar e se vale repetir. Com tempo de sobra, duas tentativas de até 25 s; perto do fim, uma
 * só, com o que resta. Assim a resposta (ou a mensagem de demora) sai antes de a hospedagem cortar o pedido.
 */
export function tempoDaChamada(decorridoMs: number): { timeout: number; maxRetries: number } {
  const resta = Math.max(1_000, PRAZO_ROTA_MS - decorridoMs);
  const metade = Math.floor(resta / 2);
  return metade >= 12_000 ? { timeout: Math.min(25_000, metade), maxRetries: 1 } : { timeout: resta, maxRetries: 0 };
}
