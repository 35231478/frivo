/**
 * Contas a Pagar: pagamento acima do saldo e estorno de pagamento (regras puras, sem Prisma). A tela usa estas
 * regras para montar o modal e o menu; o servidor usa as MESMAS para aceitar ou recusar.
 *
 * D11 (auditoria 05/12, F16): pagamento acima do saldo entra como JUROS OU MULTA. A diferença (valor pago menos o
 * saldo) é somada ao total da conta e gravada no próprio pagamento (`jurosMulta`); o pagamento quita a conta.
 * Pagamento menor ou igual ao saldo segue como sempre (parcial ou quitação), sem juros.
 *
 * PR D do detalhe (11/12): multa à parte (`multa`, parte de `jurosMulta`) e desconto na quitação (`desconto`), o
 * espelho do D11: sai do total da conta. `valor` continua sendo o dinheiro que saiu do banco.
 *
 * D10 (auditoria 05/12, F16): o estorno desfaz um pagamento registrado errado. O pagamento NÃO é apagado: fica no
 * histórico, riscado, com quem estornou, quando e o motivo (obrigatório), e sai das somas. Os juros ou a multa que
 * ESSE pagamento somou ao total saem junto (o estorno desfaz o pagamento inteiro). Saldo e status voltam pela regra
 * de sempre (`recalcularContaPagar`). Permissão: Financeiro › Fluxo de caixa, a mesma de pagar.
 */
import { MOTIVO_MINIMO, motivoTextoInvalido } from "@/lib/financeiro/perda-estorno";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";

export { MOTIVO_MINIMO, motivoTextoInvalido };

/** Centavos: a conta é sempre em reais com duas casas */
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Rótulo único da diferença acima do saldo (modal, histórico, ficha da conta) */
export const ROTULO_JUROS_MULTA = "Juros ou multa";

/** Os pagamentos de pé que mudaram o total da conta (para `valorLancadoPagar`) */
export const PAGAMENTOS_COM_ENCARGO = {
  where: { estornadoEm: null, OR: [{ jurosMulta: { gt: 0 } }, { desconto: { gt: 0 } }] }, select: { jurosMulta: true, desconto: true },
};
/**
 * O valor que a despesa tinha antes de pagar: os juros, a multa e o desconto são daquele pagamento e não se repetem na
 * cópia nem nas próximas ocorrências.
 */
export const valorLancadoPagar = (c: { valorTotal: unknown; pagamentos: readonly { jurosMulta: unknown; desconto: unknown }[] }): number =>
  centavos(c.pagamentos.reduce((s, p) => s - Number(p.jurosMulta ?? 0) + Number(p.desconto ?? 0), Number(c.valorTotal)));

/** O Editar da despesa paga em parte: o valor novo não fica abaixo do que já saiu do caixa */
export function motivoValorAbaixoDoPago(valor: number, valorPago: number): string | null {
  return valorPago > 0 && centavos(valor) < centavos(valorPago)
    ? `Já foram pagos ${formatarMoeda(valorPago)}: o valor não pode ser menor. Para corrigir, estorne o pagamento.` : null;
}

/** D11: quanto do pagamento passa do saldo (0 quando paga até o saldo) */
export function jurosMultaDoPagamento(valor: number, saldo: number): number {
  const v = centavos(Number(valor) || 0);
  const s = centavos(Math.max(0, Number(saldo) || 0));
  return v > s ? centavos(v - s) : 0;
}

/** O que o servidor grava no pagamento além do valor: juros e multa (soma), a parte que é multa e o desconto */
export interface PartesDoPagamento { jurosMulta: number; multa: number; desconto: number }

/**
 * PR D: confere juros, multa e desconto que a tela mandou contra o saldo de AGORA (a conta travada). `valor` é o
 * dinheiro que sai do banco: saldo + juros e multa − desconto na quitação.
 *  - Sem desconto: a regra do D11 (o que passa do saldo precisa vir confirmado, igual, em `jurosMulta`).
 *  - Com desconto: só na quitação; valor − juros e multa + desconto tem de fechar o saldo.
 *  - A multa é parte de `jurosMulta` (não passa dela).
 * Devolve as partes a gravar, ou o erro (409 quando o saldo mudou desde que a tela abriu).
 */
export function conferirEncargosPagamento(valor: number, saldo: number, e: { jurosMulta?: number | null; multa?: number | null; desconto?: number | null }):
  { partes: PartesDoPagamento } | { status: 400 | 409; erro: string } {
  const jm = centavos(Number(e.jurosMulta ?? 0));
  const multa = centavos(Number(e.multa ?? 0));
  const desconto = centavos(Number(e.desconto ?? 0));
  if (jm < 0 || multa < 0 || desconto < 0) return { status: 400, erro: "Juros, multa e desconto não podem ser negativos. Informe zero ou mais." };
  if (multa > jm) return { status: 400, erro: "A multa é parte de juros e multa: não pode passar deles." };
  if (desconto === 0) {
    const juros = jurosMultaDoPagamento(valor, saldo);
    if (jm !== juros) {
      return { status: 409, erro: juros > 0
        ? `O valor passa do saldo em ${formatarMoeda(juros)}. Confirme a diferença como juros ou multa.`
        : "O saldo da conta mudou. Confira o valor e tente de novo." };
    }
    return { partes: { jurosMulta: juros, multa, desconto: 0 } };
  }
  const abate = centavos(centavos(Number(valor) || 0) - jm + desconto);
  if (abate !== centavos(Math.max(0, Number(saldo) || 0))) {
    return { status: 409, erro: `Desconto só na quitação: o pagamento com o desconto tem de fechar o saldo (${formatarMoeda(saldo)}). Confira o valor e tente de novo.` };
  }
  return { partes: { jurosMulta: jm, multa, desconto } };
}

/** O quanto o total da conta muda com este pagamento: + juros e multa (D11) − desconto (PR D). O estorno desfaz */
export const ajusteDoTotal = (p: { jurosMulta?: unknown; desconto?: unknown }) =>
  centavos(Number(p.jurosMulta ?? 0) - Number(p.desconto ?? 0));

/** Só os pagamentos que valem (o estornado fica no histórico, fora das somas) */
export const PAGAMENTO_VALENDO = { estornadoEm: null } as const;

export interface PagamentoEstorno { estornadoEm?: Date | string | null }

/**
 * PR C: a linha do tempo da despesa no painel "Detalhes da despesa": os dois tipos gravados em conta_pagar_eventos
 * (EDITADA, CANCELADA) e os montados das outras colunas (criada, agendada, cada pagamento e cada estorno)
 */
export const ROTULO_EVENTO_CP: Record<string, string> = {
  CRIADA: "Criada", EDITADA: "Editada", CANCELADA: "Cancelada", EXCLUIDA: "Excluída", DESCANCELADA: "Reaberta", AGENDADA: "Marcada como agendada",
  PAGAMENTO: "Pagamento informado", ESTORNO: "Pagamento estornado",
  // C5: "Não são duplicadas" (Despesas possivelmente duplicadas)
  DUPLICIDADE_CONFERIDA: "Conferida: não é duplicada",
  // Lançar a folha no financeiro (docs/folha-no-financeiro.md)
  FOLHA: "Lançada pela folha",
  // O saldo de uma parcela paga em parte no sistema anterior (lib/importacao/ja-lancada)
  IMPORTADA: "Importada por planilha",
  APROVADA: "Pagamento aprovado", RECUSADA: "Pagamento recusado", VOLTOU_APROVACAO: "Voltou para aprovação",
  ANEXO_ADICIONADO: "Anexo adicionado", ANEXO_REMOVIDO: "Anexo removido",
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
  if (!p) return "Pagamento não encontrado. Atualize a página.";
  if (p.estornadoEm) return "Este pagamento já foi estornado. Atualize a página.";
  return null;
}
