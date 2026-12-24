import type { Db } from "@/lib/financeiro/movimentos-server";
import { linhasDoRateio, SELECT_RATEIO_PARTE } from "@/lib/financeiro/rateio-parte";
import type { LinhaRateio } from "@/lib/financeiro/rateio";

/** A conta de onde o valor veio (null = transferência, saldo inicial, fatura do cartão) */
export interface ContaDoValor { lista: "receber" | "pagar"; id: string }

/** O rateio de cada conta (categorias, centros e valores), por "lista:id" */
export async function rateiosPorConta(empresaId: string, contas: readonly ContaDoValor[], db: Db): Promise<Map<string, LinhaRateio[]>> {
  const ids = (lista: ContaDoValor["lista"]) => [...new Set(contas.filter((c) => c.lista === lista).map((c) => c.id))];
  const receber = ids("receber"), pagar = ids("pagar");
  const { select, orderBy } = SELECT_RATEIO_PARTE;
  const [rs, ps] = await Promise.all([
    receber.length ? db.contaReceberRateio.findMany({ where: { empresaId, contaReceberId: { in: receber } }, orderBy, select: { ...select, contaReceberId: true } }) : [],
    pagar.length ? db.contaPagarRateio.findMany({ where: { empresaId, contaPagarId: { in: pagar } }, orderBy, select: { ...select, contaPagarId: true } }) : [],
  ]);
  const grupos = new Map<string, LinhaRateio[]>();
  for (const r of rs) grupos.set(`receber:${r.contaReceberId}`, [...(grupos.get(`receber:${r.contaReceberId}`) ?? []), ...linhasDoRateio([r])]);
  for (const r of ps) grupos.set(`pagar:${r.contaPagarId}`, [...(grupos.get(`pagar:${r.contaPagarId}`) ?? []), ...linhasDoRateio([r])]);
  return grupos;
}
