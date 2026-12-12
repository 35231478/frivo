/**
 * DESFAZER A APROVAÇÃO de uma despesa de campo: regras puras (decisão do dono do produto, 12/12, regra 3). O lado do
 * banco está em lib/execucao/desfazer-despesa-server.ts.
 *
 * Aprovada, a despesa tem UMA conta a pagar ligada (o custo da OS e a conta são o mesmo registro):
 *  - pela empresa: a conta JÁ PAGA na conta ou no cartão que pagou. Desaprovar estorna o pagamento e cancela a conta
 *    (no cartão, ela sai da fatura; conciliada, a linha do extrato volta a ficar sem par);
 *  - do bolso (reembolso): a conta do colaborador. A despesa sai dela e a conta é refeita com as outras despesas, ou
 *    cancelada, se era a única. Já paga, o pagamento é estornado antes (a conta volta a ficar em aberto).
 * Conta já paga: o escritório vê o aviso e confirma antes.
 */

export const MSG_SO_APROVADA = "Só uma despesa aprovada pode ser desaprovada.";
export const MSG_CONFIRMAR_ESTORNO = "A conta desta despesa já está paga. Confirme o estorno para desaprovar.";
export const MSG_MOTIVO_DESAPROVAR = "Diga o motivo de desaprovar (pelo menos 3 letras).";

export interface ImpactoDesfazer {
  /** EMPRESA: a conta já paga é cancelada. PROPRIO: a despesa sai do reembolso. */
  pagamento: "EMPRESA" | "PROPRIO";
  conta: {
    id: string; numero: string;
    /** O que já foi pago nela (e será estornado) */
    valorPago: number;
    /** Onde foi paga: o nome da conta bancária, do caixa ou do cartão */
    onde: string | null;
    cartao: boolean;
  } | null;
  /** As outras despesas que ficam na conta do reembolso (o grupo) */
  outras: { quantas: number; valor: number };
}

const moeda = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const precisaConfirmarEstorno = (i: ImpactoDesfazer) => !!i.conta && i.conta.valorPago > 0;

/** O que acontece com a conta, numa frase (o rodapé da confirmação) */
export function efeitoDoDesfazer(i: ImpactoDesfazer): string {
  if (!i.conta) return "A despesa volta para \"A aprovar\". Ela não tem conta a pagar ligada.";
  const n = `A conta a pagar nº ${i.conta.numero}`;
  if (i.pagamento === "EMPRESA") return `${n} é cancelada e a despesa volta para "A aprovar".`;
  if (!i.outras.quantas) return `${n} do reembolso é cancelada e a despesa volta para "A aprovar".`;
  const outras = i.outras.quantas === 1 ? "a outra despesa" : `as outras ${i.outras.quantas} despesas`;
  return `A despesa sai da conta a pagar nº ${i.conta.numero} do reembolso, que fica com ${outras} (${moeda(i.outras.valor)}), e volta para "A aprovar".`;
}

/** O aviso de conta já paga (null quando não está paga) */
export function avisoDoEstorno(i: ImpactoDesfazer): string | null {
  if (!i.conta || i.conta.valorPago <= 0) return null;
  const onde = i.conta.onde ? (i.conta.cartao ? ` no cartão ${i.conta.onde}` : ` em ${i.conta.onde}`) : "";
  const base = `A conta a pagar nº ${i.conta.numero} já está paga (${moeda(i.conta.valorPago)}${onde}). O pagamento será estornado`;
  if (i.pagamento === "EMPRESA") return `${base}${i.conta.cartao ? " e sai da fatura do cartão" : ""}. Se já foi conciliado, a linha do extrato volta a ficar sem par.`;
  if (!i.outras.quantas) return `${base}. Se já foi conciliado, a linha do extrato volta a ficar sem par.`;
  return `${base} inteiro e a conta volta a ficar em aberto, só com as outras despesas: pague de novo o valor certo. Se já foi conciliado, a linha do extrato volta a ficar sem par.`;
}

/** O que fica na trilha da despesa */
export function detalheDoDesfazer(i: ImpactoDesfazer, motivo: string): string {
  const conta = !i.conta ? "" : i.pagamento === "EMPRESA" || !i.outras.quantas
    ? ` Conta a pagar nº ${i.conta.numero} cancelada${i.conta.valorPago > 0 ? ` (pagamento de ${moeda(i.conta.valorPago)} estornado)` : ""}.`
    : ` Saiu da conta a pagar nº ${i.conta.numero} do reembolso${i.conta.valorPago > 0 ? ` (pagamento de ${moeda(i.conta.valorPago)} estornado)` : ""}.`;
  return `Aprovação desfeita: ${motivo.trim()}.${conta}`.replace(/\.\./g, ".");
}

export const motivoDesaprovarValido = (m: string | undefined | null) => (m ?? "").trim().length >= 3;
