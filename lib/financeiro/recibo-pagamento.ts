/**
 * Recibo do pagamento (Contas a pagar), como o "Emitir recibo" do Conta Azul na despesa paga: o documento que a
 * empresa entrega a quem recebeu (um técnico autônomo, um prestador sem nota) para assinar. O texto é o do recibo do
 * receber ao contrário: quem assina é o fornecedor, e quem pagou é a empresa.
 *
 * Só a conta toda paga tem recibo, como no receber: o recibo de um pagamento parcial diria um valor que não fecha a
 * conta.
 */

export const hrefReciboPagar = (id: string) => `/financeiro/contas-pagar/${id}/recibo`;

export const MSG_RECIBO_PAGAR = {
  item: "Emitir recibo",
  semPagamento: "O recibo sai depois que a conta fica toda paga.",
  parcial: "O recibo sai quando a conta fica toda paga. Confirme o pagamento parcial e emita o recibo depois.",
  indisponivelTitulo: "Recibo indisponível",
  voltar: "Voltar à conta",
} as const;

/** Por que a conta não tem recibo (null = tem): só a PAGO_TOTAL */
export function motivoNaoReciboPagar(status: string): string | null {
  return status === "PAGO_TOTAL" ? null : MSG_RECIBO_PAGAR.semPagamento;
}

/** No painel "Informar pagamento": o "Confirmar e emitir recibo" só com o valor que quita a conta */
export function motivoReciboNoPagamento(quita: boolean): string | null {
  return quita ? null : MSG_RECIBO_PAGAR.parcial;
}

/** O nome de quem recebeu: o do cadastro do fornecedor, senão o texto gravado na conta */
export function recebedorDoRecibo(conta: { fornecedor: string; fornecedorCnpj: string | null; fornecedorCadastro: { nome: string; documento: string | null } | null }) {
  return {
    nome: conta.fornecedorCadastro?.nome?.trim() || conta.fornecedor.trim() || "—",
    documento: conta.fornecedorCadastro?.documento || conta.fornecedorCnpj || null,
  };
}
