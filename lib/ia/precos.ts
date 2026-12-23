/**
 * O preço do modelo da Frivo IA, em US$ por milhão de tokens (tabela pública da Anthropic), num arquivo sem
 * dependência de servidor: o custo gravado em cada uso (lib/ia/assistente.ts) e o valor de partida do painel de
 * custos do dono do Frivo (lib/custos/itens.ts) leem daqui.
 */
export const PRECOS_MODELO_IA = { entrada: 4, saida: 20, cacheLeitura: 0.2, cacheEscrita: 5 } as const;
