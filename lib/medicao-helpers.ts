import type { MedicaoItemInput } from "./validations";
import { diaCivilUTC, partesBR } from "@/lib/fuso";
import { round2, totalDaLinhaDaFatura, type LinhaGravada } from "@/lib/orcamentos/calculo";

export interface TotaisMedicao {
  valorTotal: number;
  desconto: number;
  valorLiquido: number;
}

/**
 * Calcula os totais de uma medição a partir dos itens e do desconto.
 * Cada linha entra já em centavos (como fica gravada): a soma das linhas é o total.
 * Aceita desconto em valor (R$) e em percentual; ambos são somados.
 */
export function calcularTotaisMedicao(
  itens: readonly (Pick<MedicaoItemInput, "quantidade" | "valorUnitario"> & { gravada?: LinhaGravada | null })[],
  descontoValor: number,
  descontoPercent: number,
): TotaisMedicao {
  const valorTotal = round2(itens.reduce((acc, it) => acc + totalDaLinhaDaFatura(it), 0));

  const descPercentual = valorTotal * ((Number(descontoPercent) || 0) / 100);
  const desconto = round2(Math.min(valorTotal, (Number(descontoValor) || 0) + descPercentual));
  const valorLiquido = Math.max(0, valorTotal - desconto);

  return {
    valorTotal,
    desconto,
    valorLiquido: round2(valorLiquido),
  };
}


/**
 * Calcula a data de vencimento a partir do dia de faturamento do cliente
 * e do mês/ano de referência da medição.
 */
export function calcularVencimento(
  diaFaturamento: number,
  mes: number | null | undefined,
  ano: number | null | undefined,
): Date {
  const hoje = partesBR();
  const m = mes && mes >= 1 && mes <= 12 ? mes - 1 : hoje.mes;
  const a = ano ?? hoje.ano;
  const dia = Math.min(Math.max(diaFaturamento || 1, 1), 28);
  return diaCivilUTC(a, m, dia); // vencimento é dia civil (meia-noite UTC), como os demais
}

export function buildMedicaoPublicUrl(token: string, origin: string): string {
  return `${origin.replace(/\/$/, "")}/medicao/${token}`;
}
