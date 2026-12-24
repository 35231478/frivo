/**
 * PROJETOS / OBRAS (D-64) — um percentual para todos os itens da medição. Regra PURA: o % é do contratado de cada item, no
 * período, e para no saldo do item (o acumulado nunca passa de 100%).
 */
import { percentualDe, quantidadeDoPercentual } from "@/lib/projetos/medicao";

export interface ItemMedido { id: string; quantidadeContratada: number; /** o que ainda pode ser medido */ limite: number }

/** A quantidade do % digitado. O % que é o saldo arredondado (33,33) vale o saldo inteiro, sem sobra nem passar de 100% */
export function quantidadeNoSaldo(pct: number, l: Pick<ItemMedido, "quantidadeContratada" | "limite">): number {
  return pct > 0 && pct === percentualDe(l.limite, l.quantidadeContratada) ? l.limite : quantidadeDoPercentual(pct, l.quantidadeContratada);
}

export const MSG_PERCENTUAL_TODOS = "O percentual vai de 0 a 100.";
export const percentualValido = (p: number | null): p is number => p !== null && Number.isFinite(p) && p >= 0 && p <= 100;

/** A quantidade de cada item com o mesmo %, e quantos pararam no saldo */
export function percentualEmTodos(linhas: readonly ItemMedido[], pct: number): { quantidades: Record<string, number>; noSaldo: number } {
  let noSaldo = 0;
  const quantidades = Object.fromEntries(linhas.map((l) => {
    const q = quantidadeNoSaldo(pct, l), limite = Math.max(0, l.limite);
    if (q > limite) noSaldo++;
    return [l.id, Math.min(q, limite)];
  }));
  return { quantidades, noSaldo };
}
export const textoPercentualEmTodos = (pct: string, n: number, noSaldo: number) =>
  `${pct}% em ${n} ${n === 1 ? "item" : "itens"}.${noSaldo ? ` ${noSaldo} ${noSaldo === 1 ? "parou no saldo do item" : "pararam no saldo do item"}.` : ""}`;
