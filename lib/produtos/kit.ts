import { quantidadeDoItemNoKit } from "@/lib/orcamentos/metros-linha";

/** Kit de produtos: as contas da tela e do servidor (regra pura) */
export interface ItemContaKit { produtoId: string; quantidade: unknown; valorUnitario?: unknown; escalaComprimento?: boolean | null; arredondaCima?: boolean | null }

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return Number.isFinite(n) ? n : null;
};
const arred = (n: number, casas = 2) => Math.round((n + Number.EPSILON) * 10 ** casas) / 10 ** casas;

/** O valor unitário do item no kit: o digitado ou, vazio, o valor de venda do produto */
export const valorUnitarioNoKit = (i: ItemContaKit, precos: ReadonlyMap<string, number | null>): number | null =>
  num(i.valorUnitario) ?? precos.get(i.produtoId) ?? null;

/** Valor total do item no kit (null = o produto não tem valor de venda) */
export function valorTotalNoKit(i: ItemContaKit, precos: ReadonlyMap<string, number | null>, kit?: { comprimentoPadrao?: unknown } | null): number | null {
  const v = valorUnitarioNoKit(i, precos);
  return v == null ? null : arred(v * quantidadeDoItemNoKit(i, kit).quantidade);
}

/** A soma dos itens (o valor de venda sugerido do kit) e quantos itens ficaram sem valor */
export function somaDoKit(itens: readonly ItemContaKit[], precos: ReadonlyMap<string, number | null>, kit?: { comprimentoPadrao?: unknown } | null): { total: number; semValor: number } {
  let total = 0, semValor = 0;
  for (const i of itens) {
    const v = valorTotalNoKit(i, precos, kit);
    if (v == null) semValor++; else total += v;
  }
  return { total: arred(total), semValor };
}

/**
 * Quantos kits dá para montar com o saldo de agora: o menor "saldo ÷ quantidade" entre os itens que controlam estoque.
 * null = nenhum item controla estoque (não há o que contar). Saldo negativo vale zero.
 */
export function kitsPossiveis(itens: readonly ItemContaKit[], saldos: ReadonlyMap<string, { saldo: number; controlaEstoque: boolean }>, kit?: { comprimentoPadrao?: unknown } | null): number | null {
  let menor: number | null = null;
  for (const i of itens) {
    const s = saldos.get(i.produtoId);
    const q = quantidadeDoItemNoKit(i, kit).quantidade;
    if (!s?.controlaEstoque || !(q > 0)) continue;
    const da = Math.max(0, Math.floor(arred(s.saldo / q, 6)));
    menor = menor == null ? da : Math.min(menor, da);
  }
  return menor;
}
