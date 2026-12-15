/**
 * O término do contrato na lista (Contratos, item 4): quanto falta para o fim da vigência ("Restam 5 meses") e o
 * progresso da vigência (a barra). Tudo em dia civil (chave "AAAA-MM-DD", calendário de Brasília): quem chama passa
 * as chaves já prontas (lib/fuso › chaveDiaCivil), o que deixa a regra pura e igual na lista e na ficha.
 *
 * Derivado, nunca digitado: sai do início, do fim e de hoje. Sem fim (vigência indeterminada) não há nem um nem outro.
 */

const DIA_MS = 86_400_000;

const diaDaChave = (chave: string) => Date.UTC(Number(chave.slice(0, 4)), Number(chave.slice(5, 7)) - 1, Number(chave.slice(8, 10)));

/** Dias corridos de `de` até `ate` (negativo se `ate` já passou) */
export const diasEntre = (de: string, ate: string) => Math.round((diaDaChave(ate.slice(0, 10)) - diaDaChave(de.slice(0, 10))) / DIA_MS);

/**
 * Meses inteiros de `de` até `ate`: 15/01 → 14/03 = 1 mês; 15/01 → 15/03 = 2 meses. Nunca negativo.
 */
export function mesesInteirosEntre(de: string, ate: string): number {
  const [a, b] = [de, ate].map((k) => k.slice(0, 10).split("-").map(Number));
  if (ate.slice(0, 10) <= de.slice(0, 10)) return 0;
  const diff = (b[0] - a[0]) * 12 + (b[1] - a[1]);
  return Math.max(0, b[2] < a[2] ? diff - 1 : diff);
}

/**
 * Quanto falta para o fim, em texto: "Restam 5 meses", "Resta 1 mês"; abaixo de um mês, em dias ("Restam 12 dias",
 * "Resta 1 dia", "Termina hoje"). Sem fim ou com o fim já passado: null (a lista mostra "Indeterminado" ou o vencido).
 */
export function textoRestante(fim: string | null | undefined, hoje: string): string | null {
  if (!fim) return null;
  const dias = diasEntre(hoje, fim);
  if (dias < 0) return null;
  if (dias === 0) return "Termina hoje";
  const meses = mesesInteirosEntre(hoje, fim);
  if (meses >= 1) return meses === 1 ? "Resta 1 mês" : `Restam ${meses} meses`;
  return dias === 1 ? "Resta 1 dia" : `Restam ${dias} dias`;
}

export interface ProgressoVigencia {
  /** 0 a 100, inteiro */
  pct: number;
  /** Dias da vigência já corridos (contando o 1º dia) e o total de dias dela */
  decorridos: number;
  total: number;
}

/**
 * O progresso da vigência (a barra da lista, como no Field): a fração dos dias de início a fim já corrida até hoje.
 * Antes do início, 0; do fim em diante, 100. Sem fim (indeterminado) ou fim antes do início: null.
 */
export function progressoDaVigencia(inicio: string, fim: string | null | undefined, hoje: string): ProgressoVigencia | null {
  if (!fim || fim.slice(0, 10) < inicio.slice(0, 10)) return null;
  const total = diasEntre(inicio, fim) + 1;
  const decorridos = Math.min(total, Math.max(0, diasEntre(inicio, hoje) + 1));
  return { pct: Math.round((decorridos / total) * 100), decorridos, total };
}
