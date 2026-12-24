/**
 * O que vem no endereço e não existe (link antigo, valor digitado) é ignorado: a lista abre sem aquele filtro. Passado
 * direto ao banco, um valor fora da lista dele derrubava a tela inteira ("Página indisponível").
 */
export const daLista = (valor: string | null | undefined, rotulos: Readonly<Record<string, unknown>>): string | null =>
  valor && Object.hasOwn(rotulos, valor) ? valor : null;

/** Mês e ano do endereço: fora da faixa vale o de hoje */
export const mesDoEndereco = (v: string | null | undefined, hoje: number) => inteiroEntre(v, 1, 12) ?? hoje;
export const anoDoEndereco = (v: string | null | undefined, hoje: number) => inteiroEntre(v, 2000, 2100) ?? hoje;

export function inteiroEntre(v: string | null | undefined, min: number, max: number): number | null {
  const n = Number(v?.trim() || NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}
