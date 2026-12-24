/**
 * Comparadores de texto em português criados uma vez. `a.localeCompare(b, "pt-BR", opções)` monta o comparador a cada
 * comparação: ordenar os cinco mil clientes de uma empresa grande no filtro da DRE levava meio segundo. A ordem é a mesma.
 */

/** O mesmo que `a.localeCompare(b, "pt-BR")` */
export const compararTexto = new Intl.Collator("pt-BR").compare;

/** O mesmo que `a.localeCompare(b, "pt-BR", { sensitivity: "base" })`: maiúscula e acento não separam */
export const compararSemAcento = new Intl.Collator("pt-BR", { sensitivity: "base" }).compare;
