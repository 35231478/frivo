import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { kitsDosProdutos } from "@/lib/produtos/kit-server";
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
 *
 * É o CUSTO DE REFERÊNCIA do sistema (decisões do Edione em 07/12 e 09/12): contagem, preço de venda pela margem, kit e
 * composição, custo dos materiais do orçamento e da OS (a base da margem e da comissão) e o custo mostrado ao escolher o
 * produto na nota de compra (a base do aviso "o custo mudou"). O que já foi gravado (custo do material no orçamento, na
 * OS, comissão) não é recalculado. O último custo (ultimosCustos, acima) fica para a exportação e a estimativa de compra.
 * `excetoNotaId` ignora as entradas desta nota; `antesDe` olha só o que entrou antes (a nota já lançada compara com o
 * custo médio de antes dela). O kit de produtos não tem entrada: vale a soma do custo médio dos itens dele.
 */
export async function custosMedios(
  empresaId: string, produtoIds: string[], db: Prisma.TransactionClient | typeof prisma = prisma,
  opcoes: { excetoNotaId?: string; antesDe?: Date | null } = {},
): Promise<Map<string, number>> {
  const ids = [...new Set(produtoIds)];
  const medios = new Map<string, number>();
  if (!ids.length) return medios;
  const movs = await db.movimentacaoEstoque.findMany({
    where: {
      empresaId, produtoId: { in: ids }, custoUnitario: { not: null },
      // As entradas com custo, o ajuste de custo médio (quantidade 0) e a devolução ao fornecedor (saída da compra)
      OR: [
        { tipo: "ENTRADA", quantidade: { gt: 0 } },
        { tipo: "AJUSTE", origem: "AJUSTE", quantidade: 0 },
        { tipo: "SAIDA", origem: "COMPRA", quantidade: { lt: 0 } },
      ],
      ...(opcoes.excetoNotaId && { NOT: { origem: "COMPRA", refId: opcoes.excetoNotaId } }),
      ...(opcoes.antesDe && { data: { lt: opcoes.antesDe } }),
    },
    orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
    select: { produtoId: true, tipo: true, quantidade: true, custoUnitario: true, saldoApos: true },
  });
  const porProduto = new Map<string, EntradaComCusto[]>();
  for (const m of movs) {
    const lista = porProduto.get(m.produtoId) ?? [];
    lista.push({ quantidade: Number(m.quantidade), custoUnitario: Number(m.custoUnitario), saldoApos: Number(m.saldoApos), redefine: m.tipo === "AJUSTE" });
    porProduto.set(m.produtoId, lista);
  }
  for (const [produtoId, entradas] of porProduto) {
    const medio = custoMedioMovel(entradas);
    if (medio != null) medios.set(produtoId, medio);
  }
  const kits = await kitsDosProdutos(empresaId, ids.filter((id) => !medios.has(id)), db);
  if (kits.size) {
    const itens = await custosMedios(empresaId, [...kits.values()].flatMap((k) => k.itens.map((i) => i.produtoId)), db, opcoes);
    for (const [id, k] of kits) {
      const conhecidos = k.itens.filter((i) => itens.has(i.produtoId));
      if (conhecidos.length) medios.set(id, Math.round(conhecidos.reduce((s, i) => s + itens.get(i.produtoId)! * i.quantidade, 0) * 100) / 100);
    }
  }
  return medios;
}
