/**
 * O tamanho da letra de um valor em R$ dentro de um cartão estreito (celular, dois cartões por linha): o de sempre ou,
 * se o valor não couber na largura do cartão, o maior que cabe. Assim um valor de nove dígitos não passa da borda nem é
 * cortado. O cartão precisa ser a medida (`[container-type:inline-size]`); navegador sem `cqi` fica com o de sempre.
 */

/** A largura do texto em `em`, pelo tipo de caractere (algarismos tabulares; medida nas fontes Inter e Archivo) */
export function larguraEmEm(texto: string): number {
  let soma = 0;
  for (const c of texto) soma += /\d/.test(c) ? 0.64 : /[.,\s]/.test(c) ? 0.3 : /[-–•]/.test(c) ? 0.5 : 0.68;
  return Math.max(1, Math.round(soma * 100) / 100);
}

export const tamanhoQueCabe = (texto: string) => `min(1em, calc(100cqi / ${larguraEmEm(texto)}))`;
