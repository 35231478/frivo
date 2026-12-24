/**
 * A regra pura do status financeiro do cliente (sem banco: serve à lista, aos filtros e ao cálculo de
 * lib/status-financeiro). Uma parcela está "em aberto" quando não foi recebida nem cancelada; o cliente é
 * inadimplente com ao menos uma em aberto vencida antes de hoje (dia civil de Brasília).
 */
import { hojeDiaCivil } from "@/lib/fuso";

export type StatusFinanceiroCalc = "SEM_HISTORICO" | "ADIMPLENTE" | "INADIMPLENTE";

export const STATUS_EM_ABERTO = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;

/**
 * O status como filtro do banco (where do Cliente), para a lista filtrar sem ler todos os clientes e calcular um por
 * um (varredura VEL-07).
 */
export function whereStatusFinanceiroCliente(status: StatusFinanceiroCalc, hoje: Date = hojeDiaCivil()) {
  const vencidaEmAberto = { status: { in: [...STATUS_EM_ABERTO] }, dataVencimento: { lt: hoje } };
  if (status === "INADIMPLENTE") return { contasReceber: { some: vencidaEmAberto } };
  if (status === "ADIMPLENTE") return { contasReceber: { some: {}, none: vencidaEmAberto } };
  return { contasReceber: { none: {} } };
}

// Rótulo e cor ficam aqui, sem o banco: a tela do orçamento usa a cor
export const LABELS_STATUS_FINANCEIRO_CALC: Record<StatusFinanceiroCalc, string> = {
  SEM_HISTORICO: "Sem histórico financeiro",
  ADIMPLENTE: "Adimplente",
  INADIMPLENTE: "Inadimplente",
};

export const COR_STATUS_FINANCEIRO_CALC: Record<StatusFinanceiroCalc, string> = {
  SEM_HISTORICO: "bg-surface-linha text-ink-muted",
  ADIMPLENTE: "bg-success-50 text-success-700",
  INADIMPLENTE: "bg-atrasado-claro text-atrasado-texto",
};
