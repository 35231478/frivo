import type { Db } from "@/lib/financeiro/movimentos-server";
import { lerRateios } from "@/lib/financeiro/leitura-direta";
import type { LinhaRateio } from "@/lib/financeiro/rateio";

/** A conta de onde o valor veio (null = transferência, saldo inicial, fatura do cartão) */
export interface ContaDoValor { lista: "receber" | "pagar"; id: string }

/** O rateio de cada conta (categorias, centros e valores), por "lista:id" */
export async function rateiosPorConta(empresaId: string, contas: readonly ContaDoValor[], db: Db): Promise<Map<string, LinhaRateio[]>> {
  const ids = (lista: ContaDoValor["lista"]) => [...new Set(contas.filter((c) => c.lista === lista).map((c) => c.id))];
  const receber = ids("receber"), pagar = ids("pagar");
  const [rs, ps] = await Promise.all([lerRateios(empresaId, "receber", receber, db), lerRateios(empresaId, "pagar", pagar, db)]);
  return new Map([...[...rs].map(([id, r]) => [`receber:${id}`, r] as const), ...[...ps].map(([id, r]) => [`pagar:${id}`, r] as const)]);
}
