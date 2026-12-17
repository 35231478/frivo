import { z } from "zod";
import { calcularRetencoes, camposDaMedicao, motivoRetencaoInvalida, RETENCOES, type Retencoes } from "@/lib/financeiro/retencoes";

/**
 * Retenções na fonte da receita avulsa (Financeiro › Contas a receber › Nova receita). O "Valor" da tela é o valor da
 * nota; com retenção, a conta a receber (e o boleto, quando emitido depois) sai pelo líquido = valor − retenções, como
 * no faturamento. A conta guarda as alíquotas, o valor da nota e o total retido (relatório de retenções e DRE).
 */

/**
 * Alíquotas que a grade já traz (desmarcadas) para o usuário só marcar: IR 1,5% e PIS/COFINS/CSLL 4,65% (IN SRF
 * 459/2004 e RFB 1.234/2012, serviço em geral), INSS 11% (cessão de mão de obra). O ISS é o da empresa.
 */
export function aliquotasSugeridasAvulsa(aliquotaIss: number | null): Retencoes {
  return { iss: aliquotaIss != null && aliquotaIss > 0 ? aliquotaIss : null, ir: 1.5, pis: 0.65, cofins: 3, csll: 1, inss: 11 };
}

const aliquota = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().nullable());

/** O corpo: a alíquota de cada retenção marcada (desmarcada = null) e o valor da nota */
export const retencaoAvulsaSchema = z.object({
  valorBruto: z.preprocess((v) => Number(v), z.number().positive("Valor da nota inválido")),
  aliquotas: z.object(Object.fromEntries(RETENCOES.map((d) => [d.chave, aliquota.optional()])) as Record<(typeof RETENCOES)[number]["chave"], z.ZodOptional<typeof aliquota>>),
});
export type RetencaoAvulsa = z.infer<typeof retencaoAvulsaSchema>;

/** O que a conta grava (alíquotas, total retido e valor da nota) */
export type CamposRetencaoAvulsa = ReturnType<typeof camposDaMedicao> & { valorRetencoes: number; valorBruto: number };

/**
 * Confere a retenção contra o valor da conta: alíquotas em (0, 100], ao menos uma marcada, retenção menor que a nota e
 * o valor da conta igual ao líquido (no centavo). Devolve o motivo (erro) ou os campos para gravar.
 */
export function conferirRetencaoAvulsa(r: RetencaoAvulsa, valorConta: number): { erro: string } | { campos: CamposRetencaoAvulsa } {
  const aliquotas: Retencoes = Object.fromEntries(RETENCOES.map((d) => [d.chave, r.aliquotas[d.chave] ?? null]));
  const motivo = motivoRetencaoInvalida(r.valorBruto, aliquotas);
  if (motivo) return { erro: motivo };
  const d = calcularRetencoes(r.valorBruto, aliquotas);
  if (!d.linhas.length) return { erro: "Marque ao menos uma retenção (ou desligue “Reter impostos na fonte”)." };
  if (d.liquido <= 0) return { erro: "As retenções passam do valor da nota." };
  if (Math.round(d.liquido * 100) !== Math.round(valorConta * 100)) return { erro: "O valor da conta não confere com o líquido das retenções. Recarregue a página e tente de novo." };
  return { campos: { ...camposDaMedicao(aliquotas), valorRetencoes: d.total, valorBruto: d.bruto } };
}
