/**
 * NOVA DESPESA (docs/contas-pagar/proposta.md, Parte 1, P1): as regras puras do contas a pagar que nasce no
 * formulário comum. A rota (app/api/contas-pagar) e os testes leem daqui.
 *
 * Parcelado: cada parcela é uma conta a pagar inteira, com número próprio ("CP-2026-0042/2"), boleto, pagamento e
 * histórico próprios. Todas apontam para a 1ª parcela (`lancamentoId`, inclusive ela), que é o lançamento, e gravam
 * o número e o total, que viram o "2/3" da lista (`rotuloNoConjunto`, a função única dos dois lados).
 *
 * Diferença do receber, escrita: lá o lançamento é uma linha a mais (status PARCELADO) que some das listas. Aqui não
 * há linha a mais, porque o contas a pagar entra em cards, fluxo de caixa, DRE, obra e relatórios, e uma conta que
 * não é para pagar teria de sair de cada um deles.
 */
import { motivoPlanoInvalido, numeroParcela, type ParcelaPlano } from "@/lib/financeiro/parcelas";

/** O parcelado só vale com 2 parcelas ou mais (1 parcela é a conta à vista) */
export const ehParcelado = (parcelas?: readonly unknown[] | null) => (parcelas?.length ?? 0) > 1;

/** O boleto é de uma conta só: no parcelado ele entra conta a conta, pelo "Adicionar boleto" de cada parcela */
export const MSG_BOLETO_NO_PARCELADO = "No parcelado, o boleto entra em cada parcela, depois de salvar.";

/** O que impede gravar o parcelado (o mesmo que a tela já confere): plano inválido ou boleto colado */
export function motivoNaoParcelarDespesa(total: number, parcelas: ParcelaPlano[], boleto?: string | null): string | null {
  if (boleto?.replace(/\D/g, "")) return MSG_BOLETO_NO_PARCELADO;
  return motivoPlanoInvalido(total, parcelas);
}

export interface ParcelaDaDespesa {
  numero: string;
  parcelaNumero: number;
  parcelaTotal: number;
  valorTotal: number;
  dataVencimento: Date;
}

/** As contas do parcelado: "CP-…/1" a "CP-…/N", cada uma com o seu valor e vencimento */
export function parcelasDaDespesa(numeroBase: string, parcelas: ParcelaPlano[]): ParcelaDaDespesa[] {
  const n = parcelas.length;
  return parcelas.map((p, i) => ({
    numero: numeroParcela(numeroBase, i + 1),
    parcelaNumero: i + 1,
    parcelaTotal: n,
    valorTotal: p.valor,
    dataVencimento: new Date(`${p.vencimento}T00:00:00.000Z`),
  }));
}

