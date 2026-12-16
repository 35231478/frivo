/**
 * "1 conta", "2 contas": o número e a palavra no singular ou no plural, no lugar do "conta(s)".
 * Zero vai no plural ("0 registros selecionados"), como se fala.
 */
export function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}
