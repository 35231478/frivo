import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { custoMedioMovel, type EntradaComCusto } from "@/lib/estoque/regras";

/**
 * Último custo de compra de cada produto (por unidade do produto): o da entrada mais recente que tem
 * custo. `excetoNotaId` ignora as entradas desta nota (para comparar o custo dela com o anterior);
 * `antesDe` olha só o que entrou antes (a nota já lançada compara com a compra anterior a ela).
 */
export async function ultimosCustos(
  empresaId: string, produtoIds: string[], opcoes: { excetoNotaId?: string; antesDe?: Date | null } = {}, db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Map<string, number>> {
  const custos = new Map<string, number>();
  for (const produtoId of [...new Set(produtoIds)]) {
    const [m] = await db.movimentacaoEstoque.findMany({
      where: {
        empresaId, produtoId, tipo: "ENTRADA", custoUnitario: { not: null },
        ...(opcoes.excetoNotaId && { NOT: { origem: "COMPRA", refId: opcoes.excetoNotaId } }),
        ...(opcoes.antesDe && { data: { lt: opcoes.antesDe } }),
      },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], take: 1, select: { custoUnitario: true },
    });
    if (m?.custoUnitario != null) custos.set(produtoId, Number(m.custoUnitario));
  }
  return custos;
}

/**
 * CUSTO MÉDIO de cada produto (regra em lib/estoque/regras › custoMedioMovel), em LOTE: uma consulta só para todos os
 * produtos (a página da lista), com as ENTRADAS que têm custo, na ordem do razão. Produto sem entrada com custo fica fora
 * do mapa (a tela mostra "—"). Quem chama confere antes se a pessoa pode ver custo (lib/estoque/custo-acesso).
 */
export async function custosMedios(
  empresaId: string, produtoIds: string[], db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Map<string, number>> {
  const ids = [...new Set(produtoIds)];
  const medios = new Map<string, number>();
  if (!ids.length) return medios;
  const movs = await db.movimentacaoEstoque.findMany({
    where: { empresaId, produtoId: { in: ids }, tipo: "ENTRADA", custoUnitario: { not: null }, quantidade: { gt: 0 } },
    orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
    select: { produtoId: true, quantidade: true, custoUnitario: true, saldoApos: true },
  });
  const porProduto = new Map<string, EntradaComCusto[]>();
  for (const m of movs) {
    const lista = porProduto.get(m.produtoId) ?? [];
    lista.push({ quantidade: Number(m.quantidade), custoUnitario: Number(m.custoUnitario), saldoApos: Number(m.saldoApos) });
    porProduto.set(m.produtoId, lista);
  }
  for (const [produtoId, entradas] of porProduto) {
    const medio = custoMedioMovel(entradas);
    if (medio != null) medios.set(produtoId, medio);
  }
  return medios;
}
