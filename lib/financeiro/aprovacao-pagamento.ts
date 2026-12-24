/**
 * APROVAR PAGAMENTO: a empresa pode exigir que outra pessoa aprove a conta a pagar antes da baixa (Configurações ›
 * Aprovar pagamento). Desligada, nada aparece e nada trava. Aqui, as regras puras que a tela e o servidor dividem:
 *  - a conta lançada fica Aguardando aprovação; quem tem Financeiro › Aprovar pagamento aprova ou recusa com motivo;
 *  - quem lançou não decide a própria (a lançada pelo Frivo, sem autor, qualquer pessoa com a permissão decide);
 *  - mudou o valor, quem recebe ou os dados de pagamento: volta a aguardar;
 *  - a baixa só sai da aprovada. A paga e a cancelada não têm mais o que aprovar.
 */
export type SituacaoAprovacao = "AGUARDANDO" | "APROVADA" | "RECUSADA";

export const SITUACOES_APROVACAO = ["AGUARDANDO", "APROVADA", "RECUSADA"] as const;
export const ROTULO_APROVACAO: Record<SituacaoAprovacao, string> = { AGUARDANDO: "Aguardando aprovação", APROVADA: "Aprovada", RECUSADA: "Recusada" };
export const situacaoDaUrl = (v: string | undefined): SituacaoAprovacao | null =>
  ((SITUACOES_APROVACAO as readonly string[]).includes(v ?? "") ? (v as SituacaoAprovacao) : null);

/** Por que a conta não recebe baixa (null = recebe, ou a empresa não exige aprovação) */
export function motivoSemAprovacao(s: SituacaoAprovacao | null | undefined): string | null {
  if (s === "AGUARDANDO") return "Aguardando aprovação.";
  if (s === "RECUSADA") return "Pagamento recusado.";
  return null;
}

export const MSG_APROVACAO = {
  propria: "Você lançou esta conta: outra pessoa aprova.",
  semExigencia: "A empresa não exige aprovação de pagamento.",
  jaAprovada: "Já está aprovada.",
  jaRecusada: "Já está recusada.",
  motivo: "Informe o motivo da recusa.",
  /** Nova despesa e conciliação: criar já paga pularia a aprovação */
  criarPaga: "A empresa exige aprovação: lance a despesa em aberto. O pagamento entra depois de aprovada.",
} as const;

export interface ContaParaAprovar {
  status: string; saldoRestante: unknown;
  /** Null = a empresa não exige aprovação (ou a conta já saiu do em aberto) */
  situacaoAprovacao?: SituacaoAprovacao | null;
  /** Quem está decidindo é quem lançou a conta */
  lancadaPorMim?: boolean;
}

/** Por que esta pessoa não aprova nem recusa esta conta (null = pode) */
export function motivoNaoDecidir(decisao: "aprovar" | "recusar", c: ContaParaAprovar): string | null {
  if (c.status === "CANCELADO") return "Conta cancelada.";
  if (c.status === "PAGO_TOTAL" || Number(c.saldoRestante) <= 0) return "Esta conta já foi paga.";
  if (!c.situacaoAprovacao) return MSG_APROVACAO.semExigencia;
  if (c.lancadaPorMim) return MSG_APROVACAO.propria;
  if (decisao === "aprovar" && c.situacaoAprovacao === "APROVADA") return MSG_APROVACAO.jaAprovada;
  if (decisao === "recusar" && c.situacaoAprovacao === "RECUSADA") return MSG_APROVACAO.jaRecusada;
  return null;
}

/** A aba de Contas a pagar com o que espera aprovação, de qualquer vencimento */
export const HREF_AGUARDANDO_APROVACAO = "/financeiro/contas-pagar?periodo=todos&aprovacao=AGUARDANDO";

export const CLASSE_APROVACAO: Record<SituacaoAprovacao, string> = {
  AGUARDANDO: "bg-atencao-claro text-atencao-texto", APROVADA: "bg-ok-claro text-ok-texto", RECUSADA: "bg-atrasado-claro text-atrasado-texto",
};
/**
 * O selo da coluna Situação com a exigência ligada: Aguardando aprovação e Recusada no lugar do "Em aberto"; a aprovada
 * também, mas a agendada e a paga em parte seguem com o nome delas. O vermelho da linha vencida não muda.
 */
export function seloComAprovacao<T extends { chave: string; label: string; classe: string }>(sv: T, s: SituacaoAprovacao | null | undefined): T {
  if (!s || (s === "APROVADA" && (sv.chave === "AGENDADO" || sv.chave === "PARCIAL"))) return sv;
  return { ...sv, label: ROTULO_APROVACAO[s], classe: CLASSE_APROVACAO[s] };
}

/** O que ainda falta pagar: só aí há o que aprovar */
export const STATUS_A_APROVAR = ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] as const;
