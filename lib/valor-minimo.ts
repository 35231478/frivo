/**
 * Valor que chega a um centavo (VF-30). O banco guarda duas casas: 0,004 passava no "maior que zero" e virava
 * uma conta ou um pagamento de R$ 0,00.
 */
export const temCentavo = (v: number) => Number.isFinite(v) && Math.round(v * 100) > 0;
