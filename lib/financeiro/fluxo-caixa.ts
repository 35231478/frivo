/**
 * Regras do previsto que o Painel financeiro usa (lib/financeiro-server). O Fluxo de caixa virou o diário do Conta
 * Azul (lib/financeiro/fluxo-diario, docs/fluxo-extrato/proposta.md, Parte 4): as abas Previsto e Realizado saíram,
 * e o "Saldo previsto" ficou no painel (pergunta 3 do docs/fluxo-extrato/perguntas.md).
 */

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** Conta a pagar em aberto: ainda falta pagar (paga em parte também; vencida também). Cancelada e paga ficam fora */
export const STATUS_PAGAR_EM_ABERTO = ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] as const;

/**
 * Saldo previsto do mês (Painel financeiro): o que falta receber (A receber e Atrasado) mais o a faturar (orçamentos
 * aprovados ainda sem conta, no mês da previsão) menos o que falta pagar (A pagar).
 */
export const saldoPrevisto = (v: { aReceber: number; atrasado: number; aFaturar: number; aPagar: number }) =>
  reais(cent(v.aReceber) + cent(v.atrasado) + cent(v.aFaturar) - cent(v.aPagar));
