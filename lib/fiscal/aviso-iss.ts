import { numeroDigitado } from "@/lib/forms/erros";

/** O teto do ISS (LC 116/2003, art. 8º, II). Acima dele o sistema avisa e não impede, como em Multa e juros */
export const TETO_ISS = 5;

/** O aviso da alíquota acima do teto, pelo texto digitado; null = dentro do teto, vazio ou ilegível (o erro é do campo) */
export function avisoIssAlto(texto: string | null | undefined): string | null {
  const n = numeroDigitado(texto ?? "");
  return n != null && n > TETO_ISS ? `ISS de ${n.toLocaleString("pt-BR")}%: acima do teto de ${TETO_ISS}% (LC 116, art. 8º). Confira a alíquota.` : null;
}
