import { prisma } from "@/lib/prisma";
import { soFornecedorNoFim, WHERE_SO_FORNECEDOR } from "@/lib/clientes/perfis";

/**
 * Os clientes ativos para os campos de escolher cliente (orçamento, fatura e /api/clientes): em ordem de nome, com quem
 * é SÓ FORNECEDOR (ligado a um fornecedor e sem movimento de cliente: lib/clientes/perfis) no fim, marcado com
 * `soFornecedor`. Sempre da empresa da sessão.
 */
export async function clientesParaEscolha<S extends Record<string, true>>(empresaId: string, select: S, extra: Record<string, unknown> = {}) {
  const [clientes, so] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId, ativo: true, ...extra }, select: { ...select, id: true }, orderBy: { nome: "asc" } }),
    prisma.cliente.findMany({ where: { empresaId, ativo: true, ...extra, ...WHERE_SO_FORNECEDOR }, select: { id: true } }),
  ]);
  const ids = new Set(so.map((c) => c.id));
  return soFornecedorNoFim(clientes.map((c) => ({ ...c, ...(ids.has((c as { id: string }).id) && { soFornecedor: true as const }) })));
}
