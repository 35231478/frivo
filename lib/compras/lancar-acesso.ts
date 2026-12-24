import { pode, type Permissoes } from "@/lib/permissoes";

/**
 * Lançar a nota de compra gera conta a pagar: quem lança contas a pagar (Fluxo de caixa) ou quem tem "Compras › Lançar
 * notas de compra" (o almoxarife, sem o resto do financeiro). Estoque › Gerenciar é pedido à parte.
 */
export const podeLancarNotaDeCompra = (permissoes: Permissoes | null | undefined, role?: string) =>
  pode(permissoes, "financeiro", "fluxoCaixa", role) || pode(permissoes, "compras", "lancarNotas", role);
