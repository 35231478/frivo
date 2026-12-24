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
