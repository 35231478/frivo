import { diasAteDiaCivil } from "@/lib/fuso";

/**
 * Status visual (puro — server/client) para contas a receber e a pagar.
 * Deriva o rótulo/cor a partir do status armazenado + data de vencimento.
 */

/** FIN-12: `?aviso=pendente` na lista de contas a receber, o alerta "Vencidas sem aviso" do Painel financeiro */
export const AVISO_PENDENTE = "pendente";
/** Dias de atraso a partir dos quais a conta vencida sem aviso ao cliente vira alerta (lib/listas/filtros) */
export const DIAS_SEM_AVISO = 3;

export interface StatusVisual {
  chave: "PREVISTO" | "A_VENCER" | "VENCE_HOJE" | "VENCIDO" | "PAGO" | "CANCELADO" | "PARCIAL" | "PARCELADO" | "PERDA" | "RENEGOCIADO" | "AGENDADO";
  label: string;
  classe: string;
  diasAtraso: number;
  linhaVermelha: boolean;
}

const CLASSES: Record<string, string> = {
  PREVISTO: "bg-primary-50 text-primary-700",
  // FIN-03: em aberto no prazo é neutro; o verde fica só para a conta quitada (PAGO), que se distingue de longe
  A_VENCER: "bg-surface-alt text-ink ring-1 ring-inset ring-surface-border",
  VENCE_HOJE: "bg-atencao-claro text-atencao-texto",
  VENCIDO: "bg-atrasado-claro text-atrasado-texto",
  PAGO: "bg-success-100 text-success-700",
  CANCELADO: "bg-surface-linha text-ink-muted",
  PARCIAL: "bg-atencao-claro text-atencao-texto",
  PARCELADO: "bg-acento-claro text-acento",
  PERDA: "bg-ink/10 text-ink",
  RENEGOCIADO: "bg-acento-claro text-acento",
  AGENDADO: "bg-primary-50 text-primary-700 ring-1 ring-inset ring-primary-200",
};

/**
 * Dias de hoje (em Brasília) até o vencimento (negativo = vencida). null se sem data. O vencimento
 * é dia civil: no próprio dia é "Vence hoje" até a meia-noite de Brasília, em qualquer navegador.
 */
export function diasAteVencimento(dataVencimento: Date | string | null | undefined, agora: Date = new Date()): number | null {
  return diasAteDiaCivil(dataVencimento, agora);
}

function badge(chave: StatusVisual["chave"], label: string, diasAtraso = 0): StatusVisual {
  return { chave, label, classe: CLASSES[chave], diasAtraso, linhaVermelha: chave === "VENCIDO" };
}

export function statusVisualReceber(status: string, dataVencimento: Date | string | null, agora: Date = new Date()): StatusVisual {
  // Conta a receber quitada se diz "Recebido" (o mesmo do card "Recebidos" e do "Recebido em parte")
  if (status === "RECEBIDO") return badge("PAGO", "Recebido");
  if (status === "CANCELADO") return badge("CANCELADO", "Cancelado");
  // A conta dividida (o lançamento): a situação de cada parcela está na parcela
  if (status === "PARCELADO") return badge("PARCELADO", "Parcelado");
  // Inadimplência dada como perdida: fora do a receber (não é "vencido" — não pinta a linha)
  if (status === "PERDA") return badge("PERDA", "Perda");
  // O saldo foi para uma renegociação (a cobrança nova está na lista): não é "vencido"
  if (status === "RENEGOCIADO") return badge("RENEGOCIADO", "Renegociada");
  // C6/F5: previsão de contrato ainda não faturada NÃO é cobrança vencida — o selo
  // "Vencido" (e a linha vermelha) só valem para conta liberada (A_RECEBER/ATRASADO).
  if (status === "PREVISTO") return badge("PREVISTO", "Previsto");
  const dias = diasAteVencimento(dataVencimento, agora);
  if (dias === null) return badge("PREVISTO", "Previsto");
  if (dias < 0) return badge("VENCIDO", `Vencido ${-dias} ${-dias === 1 ? "dia" : "dias"}`, -dias);
  if (dias === 0) return badge("VENCE_HOJE", "Vence hoje");
  return badge("A_VENCER", "A vencer");
}

export function statusVisualPagar(status: string, dataVencimento: Date | string | null, agora: Date = new Date()): StatusVisual {
  if (status === "PAGO_TOTAL") return badge("PAGO", "Pago");
  if (status === "CANCELADO") return badge("CANCELADO", "Cancelado");
  const dias = diasAteVencimento(dataVencimento, agora);
  if (dias !== null && dias < 0) return badge("VENCIDO", `Vencido ${-dias} ${-dias === 1 ? "dia" : "dias"}`, -dias);
  if (status === "PAGO_PARCIAL") return badge("PARCIAL", "Pago parcial");
  if (dias === 0) return badge("VENCE_HOJE", "Vence hoje");
  if (dias === null) return badge("PREVISTO", "Em aberto");
  return badge("A_VENCER", "A vencer");
}

/**
 * A situação da conta a pagar NA TELA (lista, detalhe, exportação): a de sempre, e "Agendado" (P7, pergunta 5) na conta
 * em aberto marcada como agendada, até ser paga. Só o selo: os cards e os totais seguem `statusVisualPagar`.
 */
export function situacaoPagar(status: string, dataVencimento: Date | string | null, agendadoEm?: Date | string | null, agora: Date = new Date()): StatusVisual {
  if (agendadoEm && status !== "PAGO_TOTAL" && status !== "CANCELADO") return badge("AGENDADO", "Agendado");
  return statusVisualPagar(status, dataVencimento, agora);
}

export const LABELS_STATUS_CONTA_PAGAR: Record<string, string> = {
  PENDENTE: "Em aberto",
  PAGO_PARCIAL: "Pago parcial",
  PAGO_TOTAL: "Pago",
  VENCIDO: "Vencido",
  CANCELADO: "Cancelado",
};
