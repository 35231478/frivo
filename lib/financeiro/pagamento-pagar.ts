/**
 * Contas a Pagar: pagamento acima do saldo e estorno de pagamento (regras puras, sem Prisma). A tela usa estas
 * regras para montar o modal e o menu; o servidor usa as MESMAS para aceitar ou recusar.
 *
 * D11 (auditoria 05/12, F16): pagamento acima do saldo entra como JUROS OU MULTA. A diferença (valor pago menos o
 * saldo) é somada ao total da conta e gravada no próprio pagamento (`jurosMulta`); o pagamento quita a conta.
 * Pagamento menor ou igual ao saldo segue como sempre (parcial ou quitação), sem juros.
 *
 * D10 (auditoria 05/12, F16): o estorno desfaz um pagamento registrado errado. O pagamento NÃO é apagado: fica no
 * histórico, riscado, com quem estornou, quando e o motivo (obrigatório), e sai das somas. Os juros ou a multa que
 * ESSE pagamento somou ao total saem junto (o estorno desfaz o pagamento inteiro). Saldo e status voltam pela regra
 * de sempre (`recalcularContaPagar`). Permissão: Financeiro › Fluxo de caixa, a mesma de pagar.
 */
import { MOTIVO_MINIMO, motivoTextoInvalido } from "@/lib/financeiro/perda-estorno";
import { formatarDataHora } from "@/lib/utils";

export { MOTIVO_MINIMO, motivoTextoInvalido };

/** Centavos: a conta é sempre em reais com duas casas */
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Rótulo único da diferença acima do saldo (modal, histórico, ficha da conta) */
export const ROTULO_JUROS_MULTA = "Juros ou multa";

/** D11: quanto do pagamento passa do saldo (0 quando paga até o saldo) */
export function jurosMultaDoPagamento(valor: number, saldo: number): number {
  const v = centavos(Number(valor) || 0);
  const s = centavos(Math.max(0, Number(saldo) || 0));
  return v > s ? centavos(v - s) : 0;
}

/** Só os pagamentos que valem (o estornado fica no histórico, fora das somas) */
export const PAGAMENTO_VALENDO = { estornadoEm: null } as const;

export interface PagamentoEstorno { estornadoEm?: Date | string | null }

/**
 * PR C: a linha do tempo da despesa no painel "Detalhes da despesa": os dois tipos gravados em conta_pagar_eventos
 * (EDITADA, CANCELADA) e os montados das outras colunas (criada, agendada, cada pagamento e cada estorno)
 */
export const ROTULO_EVENTO_CP: Record<string, string> = {
  CRIADA: "Criada", EDITADA: "Editada", CANCELADA: "Cancelada", AGENDADA: "Marcada como agendada",
  PAGAMENTO: "Pagamento informado", ESTORNO: "Pagamento estornado",
};

/** D10: a linha do estorno no histórico (quem, quando e o motivo; o valor é o do próprio pagamento, riscado) */
export function textoDoEstorno(p: { estornadoEm?: Date | string | null; estornadoPor?: string | null; motivoEstorno?: string | null }): string | null {
  if (!p.estornadoEm) return null;
  const quem = p.estornadoPor ? ` por ${p.estornadoPor}` : "";
  return `Estornado em ${formatarDataHora(p.estornadoEm)}${quem}.${p.motivoEstorno ? ` Motivo: ${p.motivoEstorno}` : ""}`;
}

/** D10: por que este pagamento não pode ser estornado (null = pode) */
export function motivoNaoEstornarPagamento(conta: { status: string }, p?: PagamentoEstorno | null): string | null {
  if (conta.status === "CANCELADO") return "Conta cancelada: o estorno não se aplica.";
  if (!p) return "Pagamento não encontrado.";
  if (p.estornadoEm) return "Este pagamento já foi estornado.";
  return null;
}
