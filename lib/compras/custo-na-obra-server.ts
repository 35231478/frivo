/**
 * O custo do item da nota de compra ligado direto a uma obra (o que não passou pelo estoque): o custo completo, com
 * frete, seguro, outras despesas, IPI, ICMS-ST e desconto, o mesmo custo com que o item entraria no estoque
 * (custosDosItens). Decisão de 23/12/2026. Uma conta só para o custo real da obra e para a Margem.
 */
import type { Db } from "@/lib/financeiro/movimentos-server";
import { custosDaNota } from "@/lib/compras/nfe";

export interface ItemNaObra { notaId: string; numeroItem: number; valor: unknown }

/** O custo de cada item, na ordem recebida (só das notas da empresa). Nota sem XML legível: o valor do item */
export async function custosNaObra(empresaId: string, itens: readonly ItemNaObra[], db: Db): Promise<number[]> {
  const ids = [...new Set(itens.map((i) => i.notaId))];
  // O XML é grande: em lotes pequenos, e só o custo de cada item fica na memória
  const custos = new Map<string, Map<number, number>>();
  for (let k = 0; k < ids.length; k += 200) {
    const notas = await db.notaCompra.findMany({ where: { empresaId, id: { in: ids.slice(k, k + 200) } }, select: { id: true, xml: true } });
    for (const n of notas) custos.set(n.id, custosDaNota(n.xml));
  }
  return itens.map((i) => custos.get(i.notaId)?.get(i.numeroItem) ?? Number(i.valor));
}
