import { z } from "zod";
import { temCentavo } from "@/lib/valor-minimo";
import { calcularRetencoes, camposDaMedicao, motivoRetencaoInvalida, RETENCOES, type Retencoes } from "@/lib/financeiro/retencoes";
import { retencoesAutomaticas, type RegimeCliente, type RegraRetencao } from "@/lib/financeiro/regra-retencao";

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
  valorBruto: z.preprocess((v) => Number(v), z.number().positive("Valor da nota inválido. Confira o campo.").refine(temCentavo, "Valor da nota inválido. Confira o campo.")),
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

/**
 * 17/12, item 3 na receita avulsa: com a regra automática da empresa ligada (Dados fiscais) e o cliente escolhido, a
 * grade já vem marcada pelo regime dele (Simples, Regime normal ou Órgão público) e pelos limites, como na fatura.
 * Sem regra ou sem cliente, fica como antes (as alíquotas usuais, desmarcadas). O usuário ajusta à mão por cima.
 */
export function sugestaoAvulsaComRegra(
  valor: number, regime: RegimeCliente | null, regra: RegraRetencao | null, aliquotaIss: number | null,
): { retencoes: Retencoes; parciais: []; aliquotas: Retencoes; motivos: string[] } {
  const usuais = aliquotasSugeridasAvulsa(aliquotaIss);
  if (!regra?.ativa || !regime) return { retencoes: {}, parciais: [], aliquotas: usuais, motivos: [] };
  const a = regra.aliquotas;
  const auto = retencoesAutomaticas(valor, regime, regra);
  return {
    retencoes: auto.retencoes, parciais: [], motivos: auto.motivos,
    aliquotas: { ...usuais, pis: a.pis, cofins: a.cofins, csll: a.csll, ir: regime === "ORGAO_PUBLICO" ? a.irOrgaoPublico : a.ir, ...auto.retencoes },
  };
}

/** Com a chave "Reter" desligada: o aviso de que a regra da empresa reteria (null = nada a avisar) */
export function avisoRegraDesligada(retencoes: Retencoes): string | null {
  const nomes = RETENCOES.filter((d) => retencoes[d.chave] != null).map((d) => d.rotulo);
  if (!nomes.length) return null;
  const lista = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
  return `Pela regra da empresa (Dados fiscais), este cliente sofre retenção de ${lista} nesta nota. Se a receita é de serviço, ligue “Reter impostos na fonte?”.`;
}
