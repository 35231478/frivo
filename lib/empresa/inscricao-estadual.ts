/** O que a empresa isenta de inscrição estadual grava (sai assim no cabeçalho do orçamento) */
export const IE_ISENTA = "Isento";
/** "Isento", "ISENTA", "isento de IE"… o que as pessoas já escreviam no campo antes da caixa */
export const ieIsenta = (v: string | null | undefined) => /^\s*isent[oa]\b/i.test(v ?? "");
