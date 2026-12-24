/**
 * O preço do modelo da Frivo IA, em US$ por milhão de tokens (tabela pública da Anthropic), num arquivo sem
 * dependência de servidor: o custo gravado em cada uso (lib/ia/assistente.ts) e o valor de partida do painel de
 * custos do dono do Frivo (lib/custos/itens.ts) leem daqui.
 */
export const PRECOS_MODELO_IA = { entrada: 4, saida: 20, cacheLeitura: 0.2, cacheEscrita: 5 } as const;

/** O custo de um uso, em US$ */
export const custoDosTokens = (t: { entrada: number; saida: number; cacheLeitura: number; cacheEscrita: number }) =>
  (t.entrada * PRECOS_MODELO_IA.entrada + t.saida * PRECOS_MODELO_IA.saida + t.cacheLeitura * PRECOS_MODELO_IA.cacheLeitura + t.cacheEscrita * PRECOS_MODELO_IA.cacheEscrita) / 1_000_000;
