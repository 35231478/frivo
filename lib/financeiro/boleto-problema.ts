/**
 * Boletos com problema: o que o escritório precisa resolver, num lugar só (filtro "Boleto" de Contas a receber, a marca
 * na linha e a contagem no cartão do banco). Regra PURA: a lista, o filtro no banco e o cartão usam as mesmas.
 *  - SEM_CODIGO: emitido há mais de 1 h e o banco ainda não devolveu a linha digitável (o cliente não tem o que pagar);
 *  - PAGO_SEM_BAIXA: pago no banco e a conta continua em aberto (a baixa não entrou);
 *  - RECEBIDO_POR_FORA: a conta foi recebida por outro meio e o boleto ainda vale: o cliente consegue pagar de novo;
 *  - PAGO_EM_DOBRO: pago no banco e a conta já tinha sido baixada à mão (o cliente pode ter pago duas vezes);
 *  - PAGO_ENCERRADA: pago no banco e a conta não cobra mais nada (cancelada, renegociada ou em perda): o dinheiro entrou
 *    e nenhuma conta mostra. O banco não mexe nessa conta: a pessoa reabre ou devolve;
 *  - VENCIDO: o banco deu o boleto por vencido e a conta continua em aberto (falta a segunda via).
 *  - o pedido que o banco não confirmou, recusou ou tem em dobro (lib/financeiro/boleto-pedido; na linha, o selo).
 * A falha da rotina dos contratos vira pendência no contrato, e o erro de conversa com o banco aparece no cartão do
 * banco: não entram aqui.
 */
import { condPedidoComAtencao } from "@/lib/financeiro/boleto-pedido";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { partesDoRecebimento } from "@/lib/financeiro/boleto-situacao";

export const BOLETO_PROBLEMA = "problema";
/**
 * Filtro "Boleto › Pago no banco" e o alerta "Boletos pagos hoje" (caçada da cobrança K-2): o sino contava os boletos
 * pagos hoje e o link abria TODAS as contas recebidas, de sempre. Agora os dois são a mesma lista.
 */
export const BOLETO_PAGO = "pago";
export const condBoletoPago = () => ({ boletoStatus: "PAGO" as const });
/** A lista que o alerta abre: recebidas hoje (dia de Brasília), pelo boleto pago no banco */
export function hrefBoletosPagosHoje(agora = new Date()): string {
  const dia = chaveDiaCivil(hojeDiaCivil(agora));
  return `/financeiro/contas-receber?card=RECEBIDO&periodo=todos&boleto=${BOLETO_PAGO}&recDe=${dia}&recAte=${dia}`;
}
/** Depois disso sem linha digitável, o boleto é problema (antes, o banco ainda pode estar registrando) */
export const HORAS_SEM_CODIGO = 1;

export type ProblemaBoleto = "SEM_CODIGO" | "PAGO_SEM_BAIXA" | "RECEBIDO_POR_FORA" | "PAGO_EM_DOBRO" | "PAGO_ENCERRADA" | "VENCIDO";
export const TEXTO_PROBLEMA: Record<ProblemaBoleto, string> = {
  SEM_CODIGO: "O banco ainda não devolveu a linha digitável: confira o boleto no banco.",
  PAGO_SEM_BAIXA: "Pago no banco e a conta não baixou: confira o boleto no banco.",
  RECEBIDO_POR_FORA: "Conta já recebida e o boleto ainda vale no banco: cancele o boleto.",
  PAGO_EM_DOBRO: "Pago no banco e já baixado à mão: veja se o cliente pagou duas vezes.",
  PAGO_ENCERRADA: "Pago no banco com a conta já encerrada: reabra a conta ou devolva o valor.",
  VENCIDO: "Boleto vencido no banco: emita a segunda via.",
};

const EM_ABERTO = ["A_RECEBER", "ATRASADO"] as const;
/** As contas que o boleto pago não baixa: não cobram mais nada */
export const ENCERRADAS = ["CANCELADO", "RENEGOCIADO", "PERDA"] as const;
export const contaEncerrada = (status: string) => (ENCERRADAS as readonly string[]).includes(status);
const condPagoEncerrada = () => ({ boletoStatus: "PAGO" as const, status: { in: [...ENCERRADAS] } });
/** A lista esconde as canceladas; a do filtro "Com problema" mostra a que teve o boleto pago */
export const condForaCanceladasSemPagamento = () => ({ OR: [{ status: { not: "CANCELADO" as const } }, condPagoEncerrada()] });

export interface ContaComBoleto {
  status: string;
  boletoStatus?: string | null;
  boletoLinhaDigitavel?: string | null;
  boletoCodigoBarras?: string | null;
  boletoEmitidoEm?: Date | string | null;
  /** Os recebimentos que ainda valem (não estornados) */
  recebimentos?: readonly { origem: string }[] | null;
}

export function problemaDoBoleto(c: ContaComBoleto, agora = new Date()): ProblemaBoleto | null {
  const aberta = (EM_ABERTO as readonly string[]).includes(c.status);
  // Recebida sem ser pelo boleto (os recebimentos que valem, nenhum dele)
  const recebidaPorFora = c.status === "RECEBIDO" && !!c.recebimentos?.length && !c.recebimentos.some((r) => r.origem === "BOLETO");
  if (c.boletoStatus === "EMITIDO") {
    if (recebidaPorFora) return "RECEBIDO_POR_FORA";
    const emitido = c.boletoEmitidoEm ? new Date(c.boletoEmitidoEm).getTime() : null;
    const semCodigo = !c.boletoLinhaDigitavel && !c.boletoCodigoBarras;
    return semCodigo && emitido !== null && agora.getTime() - emitido > HORAS_SEM_CODIGO * 3_600_000 ? "SEM_CODIGO" : null;
  }
  if (c.boletoStatus === "PAGO") {
    if (aberta) return "PAGO_SEM_BAIXA";
    if (contaEncerrada(c.status)) return "PAGO_ENCERRADA";
    return recebidaPorFora ? "PAGO_EM_DOBRO" : null;
  }
  if (c.boletoStatus === "VENCIDO" && aberta) return "VENCIDO";
  return null;
}

/**
 * Pago a menor no Itaú: até o desconto combinado na emissão, a conta quita com desconto. Abaixo disso entrou só uma
 * parte: o resto continua em aberto, porque é dinheiro a cobrar e não desconto. No Inter fica a regra de sempre (o que
 * veio a menos entra como desconto e a conta quita).
 */
export function partesDoBoletoPago(banco: string, saldo: number, recebido: number | null, descontoCombinado = 0) {
  const p = partesDoRecebimento(saldo, recebido);
  return banco === "ITAU" && p.desconto > descontoCombinado ? { valor: recebido!, jurosMulta: 0, desconto: 0 } : p;
}

export const TEXTO_PAGO_A_MENOR = "Pago a menor no banco: o que falta segue em aberto. Informe o recebimento ou use Renegociar.";
/** O que a marca da linha diz: o pago a menor também é "boleto pago e conta em aberto", com outra causa */
export function textoDoProblema(c: ContaComBoleto, p: ProblemaBoleto): string {
  return p === "PAGO_SEM_BAIXA" && c.recebimentos?.some((r) => r.origem === "BOLETO") ? TEXTO_PAGO_A_MENOR : TEXTO_PROBLEMA[p];
}

/** As mesmas regras, como condição do Prisma (filtro da lista e contagem do cartão) */
export function condBoletoComProblema(agora = new Date()) {
  const limite = new Date(agora.getTime() - HORAS_SEM_CODIGO * 3_600_000);
  return {
    OR: [
      { boletoStatus: "EMITIDO" as const, boletoLinhaDigitavel: null, boletoCodigoBarras: null, boletoEmitidoEm: { lt: limite } },
      { boletoStatus: "PAGO" as const, status: { in: [...EM_ABERTO] } },
      {
        boletoStatus: { in: ["EMITIDO" as const, "PAGO" as const] }, status: "RECEBIDO" as const,
        AND: [{ recebimentos: { some: { estornadoEm: null } } }, { recebimentos: { none: { estornadoEm: null, origem: "BOLETO" } } }],
      },
      condPagoEncerrada(),
      { boletoStatus: "VENCIDO" as const, status: { in: [...EM_ABERTO] } },
      ...condPedidoComAtencao(agora).OR,
    ],
  };
}
