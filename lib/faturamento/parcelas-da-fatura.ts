import { formatarData } from "@/lib/utils";
import { prisma } from "@/lib/prisma";

/** Uma parcela como sai no documento da fatura */
export interface ParcelaDaFatura { numero: number; total: number; vencimento: string; valor: number }

const cent = (v: unknown) => Math.round(Number(v) * 100);

/**
 * As parcelas para o documento que o cliente recebe. Só quando são duas ou mais, todas com vencimento, e a soma é o valor a
 * pagar: com parcela cancelada, renegociada ou ainda por gerar, o documento fica com o vencimento da fatura, como antes.
 */
export function parcelasDoDocumento(
  contas: readonly { valor: unknown; dataVencimento: Date | null }[], aPagar: number,
): ParcelaDaFatura[] {
  if (contas.length < 2 || contas.some((c) => !c.dataVencimento)) return [];
  if (contas.reduce((s, c) => s + cent(c.valor), 0) !== cent(aPagar)) return [];
  return contas.map((c, i) => ({ numero: i + 1, total: contas.length, vencimento: formatarData(c.dataVencimento!), valor: cent(c.valor) / 100 }));
}

/** As parcelas da fatura, da própria empresa dela */
export async function parcelasDaFatura(medicao: { id: string; empresaId: string; valorLiquido: unknown; valorRetencoes?: unknown }): Promise<ParcelaDaFatura[]> {
  const contas = await prisma.contaReceber.findMany({
    where: { empresaId: medicao.empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "RENEGOCIADO"] }, lancamento: { medicaoId: medicao.id, status: "PARCELADO", excluidaEm: null } },
    orderBy: [{ dataVencimento: "asc" }, { parcelaNumero: "asc" }], select: { valor: true, dataVencimento: true },
  });
  return parcelasDoDocumento(contas, Number(medicao.valorLiquido) - Number(medicao.valorRetencoes ?? 0));
}
