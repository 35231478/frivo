/**
 * Conta bancária obrigatória ao informar pagamento e recebimento, na linha e no lote (pergunta 7 do
 * docs/contas-pagar/perguntas.md: Edione, 10/12). Regras puras, as mesmas na tela e no servidor, nos dois lados.
 *
 * Os dois lados ligados, com as mesmas peças (o campo é components/financeiro/campo-conta-bancaria). Vale para o
 * que a pessoa informa: na linha, no lote e, no receber, ao recuperar uma perda. A baixa automática do boleto
 * continua com a conta que o banco informa, e os pagamentos e recebimentos antigos sem conta ficam como estão.
 */
export type LadoFinanceiro = "receber" | "pagar";

export const CONTA_OBRIGATORIA: Record<LadoFinanceiro, boolean> = { pagar: true, receber: true };

/** O nome do campo em cada lado (vocabulário do Conta Azul) */
export const ROTULO_CONTA: Record<LadoFinanceiro, string> = { pagar: "Conta de pagamento", receber: "Conta de recebimento" };

/** O erro do formulário sem conta (tela e rota) */
export const SEM_CONTA: Record<LadoFinanceiro, string> = {
  pagar: "Informe a conta de pagamento.",
  receber: "Informe a conta de recebimento.",
};

/** No lote com "A de cada conta": a conta sem conta bancária fica de fora, com este motivo */
export const SEM_CONTA_NO_LOTE: Record<LadoFinanceiro, string> = {
  pagar: "Sem conta de pagamento: escolha a conta no lote.",
  receber: "Sem conta de recebimento: escolha a conta no lote.",
};

/** A conta da cobrança foi encerrada ou inativada depois: o dinheiro que entra agora vai para outra */
export const msgContaInativa = (nome: string) => `A conta ${nome} está inativa. Escolha outra conta de recebimento.`;

/** O que falta para informar o pagamento ou o recebimento (null = pode). `conta` é a escolhida (ou a que vem da conta) */
export function motivoSemConta(lado: LadoFinanceiro, conta: string | null | undefined): string | null {
  return CONTA_OBRIGATORIA[lado] && !conta?.trim() ? SEM_CONTA[lado] : null;
}
