/**
 * Valor que chega a um centavo (VF-30). O banco guarda duas casas: 0,004 passava no "maior que zero" e virava
 * uma conta ou um pagamento de R$ 0,00.
 */
export const temCentavo = (v: number) => Number.isFinite(v) && Math.round(v * 100) > 0;

/** O maior valor que a coluna do banco guarda (12,2). Acima dele (um boleto colado no campo do valor) dava erro 500 */
export const VALOR_MAX = 9_999_999_999.99;
/** O do contrato (10,2) */
export const VALOR_MAX_CONTRATO = 99_999_999.99;
export const MSG_VALOR_ALTO = "Valor alto demais. Confira os números digitados.";
/** A quantidade da linha (10,2 no orçamento, no contrato e na fatura) */
export const QTD_MAX = 99_999_999;
export const MSG_QTD_ALTA = "Quantidade alta demais. Confira os números digitados.";
export const MSG_TOTAL_ALTO = "O total dos itens passa do limite. Confira as quantidades e os valores.";
/** Cada linha cabe sozinha, mas a soma também tem de caber na coluna do total */
export const somaCabe = (linhas: readonly { quantidade: number; valor: number | null | undefined }[], max = VALOR_MAX) =>
  linhas.reduce((s, l) => s + l.quantidade * (l.valor ?? 0), 0) <= max;
