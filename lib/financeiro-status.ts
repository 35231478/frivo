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

/** O selo "Em aberto" da conta vencida na tela (o amarelo do Conta Azul) */
const CLASSE_EM_ABERTO = "bg-atencao-claro text-atencao-texto";

/**
 * Decisão do dono (auditoria do padrão Conta Azul, linhas 11 e 63): NA TELA, a conta vencida mostra "Em aberto"; o atraso
 * é a barra vermelha da linha e o "venceu há N dias" embaixo do vencimento. A regra (chave, cards, filtros e planilha)
 * continua a de `statusVisualReceber` e `statusVisualPagar`.
 */
export function situacaoNaTela(sv: StatusVisual): StatusVisual {
  return sv.chave === "VENCIDO" ? { ...sv, label: "Em aberto", classe: CLASSE_EM_ABERTO } : sv;
}
/** "venceu há 3 dias" (null = não venceu) */
export const textoVencida = (sv: Pick<StatusVisual, "chave" | "diasAtraso">): string | null =>
  sv.chave === "VENCIDO" && sv.diasAtraso > 0 ? `venceu há ${sv.diasAtraso} ${sv.diasAtraso === 1 ? "dia" : "dias"}` : null;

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

/**
 * A conta vem de uma fatura: a dela ou, na parcela, a do lançamento. Decisão de 24/12 (como no Conta Azul): a fatura que
 * passou do vencimento aparece como vencida mesmo sem a NFS-e (a conta ainda PREVISTO no banco). A previsão do contrato
 * que ninguém faturou continua Previsto. A régua de cobrança e o portal seguem só a liberada (A_RECEBER e ATRASADO).
 */
export const contaDeFatura = (c: { medicaoId?: string | null; lancamento?: { medicaoId?: string | null } | null }): boolean => !!(c.medicaoId ?? c.lancamento?.medicaoId);

/** O que diz se a conta, mesmo PREVISTO no banco, vence como qualquer cobrança */
export interface OrigemDaCobranca { medicaoId?: string | null; projetoId?: string | null; lancamento?: { medicaoId?: string | null; projetoId?: string | null } | null }
/** A conta do plano de recebimento da obra (a dela ou, na parcela, a do lançamento) */
export const contaDeObra = (c: OrigemDaCobranca): boolean => !!(c.projetoId ?? c.lancamento?.projetoId);
/**
 * A cobrança combinada com o cliente: a de fatura e a da obra (coordenação, 02/01/2027, como no Conta Azul). Passou da
 * data, é vencida em todo lugar, com ou sem a nota. A previsão do contrato que ninguém faturou continua Previsto.
 */
export const cobrancaCombinada = (c: OrigemDaCobranca): boolean => contaDeFatura(c) || contaDeObra(c);

/** `combinada`: a conta vem de uma fatura ou da obra (cobrancaCombinada) */
export function statusVisualReceber(status: string, dataVencimento: Date | string | null, agora: Date = new Date(), combinada = false): StatusVisual {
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
  // "Vencido" (e a linha vermelha) só valem para conta liberada (A_RECEBER/ATRASADO), de fatura ou da obra.
  const dias = diasAteVencimento(dataVencimento, agora);
  if (status === "PREVISTO" && !(combinada && dias !== null && dias < 0)) return badge("PREVISTO", "Previsto");
  if (dias === null) return badge("PREVISTO", "Previsto");
  if (dias < 0) return badge("VENCIDO", `Vencido ${-dias} ${-dias === 1 ? "dia" : "dias"}`, -dias);
  if (dias === 0) return badge("VENCE_HOJE", "Vence hoje");
  return badge("A_VENCER", "A vencer");
}

/** A conta a receber em aberto (falta receber): a previsão, a liberada e a atrasada */
export const STATUS_RECEBER_EM_ABERTO = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;

/** Os cards da conta em aberto, na ordem da faixa; o card "EM_ABERTO" (link do Painel) é a soma dos três */
export const CARDS_EM_ABERTO = ["VENCIDO", "VENCE_HOJE", "A_VENCER"] as const;
export type CardEmAberto = (typeof CARDS_EM_ABERTO)[number];

/**
 * Varredura 16/12 (item 6): o card de cada conta a receber em aberto, a regra única do Painel financeiro, da faixa de
 * Contas a receber e do filtro que o card liga (no banco: lib/listas/filtros › condCardPeriodoReceber). Cada conta em
 * aberto cai em UM card só: ATRASADO e a liberada de vencimento passado em "Vencidos"; a que vence hoje, a previsão
 * inclusive, em "Vencem hoje"; o resto em "A vencer" (a sem data e a previsão de outro dia, que não é cobrança
 * vencida: C6/F5; a de fatura e a da obra são, em "Vencidos"). null = não está em aberto.
 */
export function cardEmAbertoReceber(status: string, dataVencimento: Date | string | null, agora: Date = new Date(), combinada = false): CardEmAberto | null {
  if (!(STATUS_RECEBER_EM_ABERTO as readonly string[]).includes(status)) return null;
  if (status === "ATRASADO") return "VENCIDO";
  const dias = diasAteVencimento(dataVencimento, agora);
  if (dias === 0) return "VENCE_HOJE";
  if ((status === "A_RECEBER" || combinada) && dias !== null && dias < 0) return "VENCIDO";
  return "A_VENCER";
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
