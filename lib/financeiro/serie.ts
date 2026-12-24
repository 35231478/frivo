/**
 * Número da parcela (pedido do Edione, 18/12): a posição da conta na série dela, como no Conta Azul ("2/3 - Venda
 * 235830"). Uma regra só para todas as telas (lista, detalhe, portal, boleto, extrato, exportação):
 *  - parcelado: o número e o total gravados na parcela (parcelaNumero/parcelaTotal);
 *  - repetição: o número gravado na ocorrência e o número de ocorrências da regra (recorrenciaNumero);
 *  - contrato (a previsão e a conta da fatura do Faturar o mês, as duas com a competência do contrato): calculado da
 *    vigência e da competência (lib/contratos/parcela), "7/12"; sem fim, só "7".
 * Tudo derivado dos registros, nada digitado. A parcela cancelada ou excluída não renumera as outras: o número é o
 * gravado ou o da competência, nunca a ordem das contas vivas.
 */
import { parcelaDoContrato, type VigenciaContrato } from "@/lib/contratos/parcela";
import { camposDoConjunto, type NoConjunto } from "@/lib/financeiro/parcelas";

/** Os campos que a série da conta a receber precisa (para o `select` do Prisma) */
export const SELECT_SERIE_RECEBER = {
  parcelaNumero: true, parcelaTotal: true, recorrenciaNumero: true, recorrencia: { select: { ocorrencias: true } },
  contratoId: true, refAno: true, refMes: true, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
} as const;

export type ContaDaSerie = NoConjunto & {
  recorrencia?: { ocorrencias: number } | null;
  contratoId?: string | null; refAno?: number | null; refMes?: number | null;
  contrato?: VigenciaContrato | null;
};

/** A parcela da conta na cobrança do contrato (só a que ocupa a competência dele) */
export function serieDoContrato(c: ContaDaSerie): { contratoParcela: number; contratoParcelaTotal: number | null } | null {
  if (!c.contratoId || !c.contrato || c.refAno == null || c.refMes == null) return null;
  const p = parcelaDoContrato(c.contrato, c.refAno, c.refMes);
  return p ? { contratoParcela: p.numero, contratoParcelaTotal: p.total } : null;
}

/** Os campos do número na série, venha a conta de onde vier (a parcela e a repetição primeiro, como sempre) */
export function serieDaConta(c: ContaDaSerie): NoConjunto {
  return camposDoConjunto({ ...c, ...(serieDoContrato(c) ?? {}) });
}
