/** O Formato do produto, como no Conta Azul. É lido do que o produto tem (kit ou variações): não há coluna própria. */
export const FORMATOS_PRODUTO = ["SIMPLES", "COM_VARIACAO", "KIT"] as const;
export type FormatoProduto = (typeof FORMATOS_PRODUTO)[number];
export const LABEL_FORMATO: Record<FormatoProduto, string> = { SIMPLES: "Simples", COM_VARIACAO: "Com variação", KIT: "Kit de produtos" };

export function formatoDoProduto(p: { kit?: unknown; variacaoAtributos?: unknown; _count?: { variacoes?: number } | null } | null | undefined): FormatoProduto {
  if (p?.kit) return "KIT";
  if ((p?._count?.variacoes ?? 0) > 0 || (Array.isArray(p?.variacaoAtributos) && p.variacaoAtributos.length > 0)) return "COM_VARIACAO";
  return "SIMPLES";
}

/** O produto que é um kit não entra em outro kit, na compra nem na baixa direta: o que se compra e se baixa são os itens dele */
export const semKits = <T,>(itens: T[]): T[] => itens.filter((p) => !(p as { kit?: unknown }).kit);
