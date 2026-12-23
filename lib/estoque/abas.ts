/**
 * Lacunas de Compras e Estoque: as ABAS da lista, como no Conta Azul. Disponível = com saldo; Reservado = com material
 * separado para OS ainda não usado nem devolvido; Esgotado = saldo zero ou negativo; Todos (padrão).
 */
export const ABAS_ESTOQUE = [
  { id: "disponivel", label: "Disponível" }, { id: "reservado", label: "Reservado" }, { id: "esgotado", label: "Esgotado" }, { id: "todos", label: "Todos" },
] as const;
export type AbaEstoque = (typeof ABAS_ESTOQUE)[number]["id"];
export const ehAbaEstoque = (v: string): v is AbaEstoque => ABAS_ESTOQUE.some((a) => a.id === v);
/** Em qual aba (além de Todos) o produto entra, pelo disponível (saldo) e pelo reservado */
export function abaDoProduto(aba: AbaEstoque, saldo: number, reservado: number): boolean {
  if (aba === "disponivel") return saldo > 0;
  if (aba === "reservado") return reservado > 0;
  if (aba === "esgotado") return !(saldo > 0);
  return true;
}
