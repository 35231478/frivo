/**
 * Regra PURA de quando a conta pode ganhar boleto (sem banco nem prisma): a emissão (boleto-server) e o resumo do
 * "Emitir boletos" em lote (lib/financeiro/acoes-lote) usam a mesma.
 */
/** Por que a conta NÃO pode receber boleto (null = pode). Mesmas regras de sempre da rota. */
export function motivoSemBoleto(c: { status: string; boletoId?: string | null; boletoStatus?: string | null }): string | null {
  // F5: previsão não é cobrança — boleto só depois que a medição for aprovada e a conta liberada
  if (c.status === "PREVISTO") return "Cobrança ainda prevista: gere a fatura do mês e libere (pedido do cliente, aprovação ou nota) antes do boleto.";
  if (c.status === "RECEBIDO" || c.status === "CANCELADO") return "Conta recebida/cancelada não emite boleto.";
  if (c.status === "PERDA") return "Conta em perda: reverta a perda antes de cobrar.";
  if (c.status === "RENEGOCIADO") return "Conta renegociada: cobre pelas contas novas da renegociação.";
  if (c.status === "PARCELADO") return "Conta parcelada: emita o boleto em cada parcela.";
  if (c.boletoId && (c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO")) return "Já existe um boleto emitido para esta conta.";
  return null;
}
