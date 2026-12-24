/**
 * Dinheiro em centavos, com o meio centavo para cima. A conta em ponto flutuante perde o meio: 55,3 × 1.391,85 =
 * 76.969,305 dá 76969,30499…, e `Math.round(v * 100) / 100` tira um centavo. Todo produto de quantidade por preço
 * passa por aqui, para a compra, a fatura, a nota e o orçamento darem o mesmo total. Puro.
 */
export const round2 = (v: number) => Math.round(Number((v * 100).toFixed(6))) / 100;

/** Quantidade × preço, em reais e centavos */
export const totalDaConta = (quantidade: number, unitario: number) => round2(quantidade * unitario);
