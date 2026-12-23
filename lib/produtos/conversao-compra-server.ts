import type { ConversaoCompra } from "@/lib/produtos/conversao-compra";

/** As conversões do cadastro para quem confere a compra (o decimal vira número) */
export const SELECT_CONVERSOES = { select: { fornecedorId: true, unidade: true, fator: true } } as const;
export const conversoesDe = (p: { conversoesCompra?: { fornecedorId: string | null; unidade: string; fator: unknown }[] }): ConversaoCompra[] =>
  (p.conversoesCompra ?? []).map((c) => ({ fornecedorId: c.fornecedorId, unidade: c.unidade, fator: Number(c.fator) }));
