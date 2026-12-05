import { motivoPedidoInvalido } from "@/lib/financeiro/acoes-lote";

/**
 * Decisão D12 (05/12): o motivo do cancelamento da conta a pagar é pedido e guardado (coluna motivo_cancelamento),
 * na própria conta e em lote. A regra é a mesma do lote (lib/financeiro/acoes-lote: pelo menos 3 letras) e o
 * tamanho, o mesmo do campo da tela (500).
 */
export const MAX_MOTIVO_CANCELAMENTO = 500;

/** O motivo que veio no corpo, ou o erro para a tela */
export function lerMotivoCancelamento(corpo: unknown): { motivo: string; erro?: undefined } | { erro: string; motivo?: undefined } {
  const bruto = corpo && typeof corpo === "object" ? (corpo as { motivo?: unknown }).motivo : undefined;
  const motivo = typeof bruto === "string" ? bruto.trim() : "";
  const erro = motivoPedidoInvalido("cancelar", { motivo });
  if (erro) return { erro };
  if (motivo.length > MAX_MOTIVO_CANCELAMENTO) return { erro: `O motivo vai até ${MAX_MOTIVO_CANCELAMENTO} caracteres.` };
  return { motivo };
}
