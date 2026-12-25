/**
 * CE-04 e CE-05: a conta cancelada por engano volta a valer. Só a que alguém lançou (ou cuja origem segue de pé): a que
 * outro registro criou e cancelou (fatura, contrato, orçamento, obra, reembolso, desempenho) volta por ele, senão a mesma
 * cobrança passaria a existir duas vezes. Regras puras: o menu mostra o motivo e o servidor recusa com a mesma frase.
 */
const NAO_CANCELADA = "A conta não está cancelada.";

export interface PagarReabrir {
  /** Excluída (evento EXCLUIDA): não volta */
  excluida?: boolean;
  status: string; valorTotal: unknown;
  motivoCancelamento?: string | null;
  reembolsoTipo?: string | null;
  temDespesaCampo?: boolean;
  temFechamento?: boolean;
  /** Nasceu da folha do mês (Lançar no financeiro) */
  daFolha?: boolean;
  notaStatus?: string | null;
  /** A compra sem nota que gerou a conta foi alterada, cancelada ou voltou a pedido: as contas que valem já são outras */
  compraDesfeita?: boolean;
}
export function motivoNaoReabrirPagar(c: PagarReabrir): string | null {
  if (c.excluida) return "A conta foi excluída.";
  if (c.status !== "CANCELADO") return NAO_CANCELADA;
  if (c.reembolsoTipo || c.temDespesaCampo) return "A conta vem de despesa de campo. Aprove a despesa de novo na OS.";
  if (c.temFechamento) return "A conta vem do fechamento do desempenho. Feche o mês de novo.";
  if (c.daFolha) return "A conta vem da folha. Lance o mês de novo em Custo de pessoal.";
  if (c.motivoCancelamento?.startsWith("Importação desfeita")) return "A importação foi desfeita. Importe a planilha de novo.";
  if (c.notaStatus && c.notaStatus !== "LANCADA") return "A nota de compra não está lançada. Lance a nota de novo.";
  if (c.compraDesfeita) return "A compra mudou depois desta conta. Lance pela compra.";
  // Excluída, a compra não aponta mais para a conta: sobra o motivo que a exclusão gravou (lib/exclusao/servidor)
  if (/^Compra .+ excluída$/.test(c.motivoCancelamento ?? "")) return "A compra foi excluída. Lance a compra de novo.";
  if (Number(c.valorTotal) <= 0) return "Conta sem valor.";
  return null;
}

export interface ReceberReabrir {
  status: string;
  excluidaEm?: unknown;
  medicaoId?: string | null; contratoId?: string | null; orcamentoId?: string | null; projetoId?: string | null;
  lancamentoId?: string | null; renegociadaEmId?: string | null; renegociacao?: boolean;
  boletoStatus?: string | null;
  /** A fatura (ou o lançamento, na parcela) segue de pé e está sem esta cobrança: cancelaram só a cobrança */
  origemDePe?: boolean;
}
export function motivoNaoReabrirReceber(c: ReceberReabrir): string | null {
  if (c.status !== "CANCELADO") return NAO_CANCELADA;
  if (c.excluidaEm) return "A conta foi excluída.";
  if (c.boletoStatus === "EMITIDO") return "Há boleto em aberto no banco. Cancele o boleto antes.";
  if (c.origemDePe && !c.renegociadaEmId && !c.renegociacao) return null;
  if (c.medicaoId) return "A conta vem de fatura. Emita a fatura de novo.";
  if (c.contratoId) return "A conta vem de contrato. Fature o mês pelo contrato.";
  if (c.orcamentoId) return "A conta vem de orçamento. Reabra o orçamento.";
  if (c.projetoId) return "A conta vem de obra. Gere a cobrança pela obra.";
  if (c.lancamentoId) return "É parcela de um lançamento. Lance a cobrança de novo.";
  if (c.renegociadaEmId || c.renegociacao) return "A conta vem de renegociação desfeita. Renegocie de novo.";
  return null;
}
