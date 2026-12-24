import { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { custosNaData } from "@/lib/estoque/custo-na-data-server";
import { custearMovimentosOs, type MovimentoOsComCusto } from "@/lib/estoque/custo-os";

/**
 * As saídas (e os estornos) do estoque para OS, cada uma com o custo (regra em lib/estoque/custo-os). `osIds`: só essas
 * OS; `faixa`: as OS com movimento na faixa, com TODO o razão delas (o estorno de março acha a saída de fevereiro); quem
 * chama fica com os dias do período.
 */
export async function movimentosDasOs(
  db: Prisma.TransactionClient | typeof prisma, empresaId: string, filtro: { osIds: readonly string[] } | { faixa: { gte: Date; lt: Date } },
): Promise<MovimentoOsComCusto[]> {
  if ("osIds" in filtro && !filtro.osIds.length) return [];
  const quais = "osIds" in filtro ? Prisma.sql`IN (${Prisma.join([...filtro.osIds])})`
    : Prisma.sql`IN (SELECT x.ref_id FROM movimentacoes_estoque x WHERE x.empresa_id = ${empresaId} AND x.origem = 'OS' AND x.tipo = 'SAIDA'
        AND x.ref_id IS NOT NULL AND x.data >= ${filtro.faixa.gte} AND x.data < ${filtro.faixa.lt})`;
  const linhas = await db.$queryRaw<{ id: string; ref_id: string; produto_id: string; data: Date; criado_em: Date; quantidade: Prisma.Decimal }[]>`
    SELECT m.id, m.ref_id, m.produto_id, m.data, m.criado_em, m.quantidade
    FROM movimentacoes_estoque m
    WHERE m.empresa_id = ${empresaId} AND m.origem = 'OS' AND m.tipo = 'SAIDA' AND m.ref_id ${quais}
    ORDER BY m.data ASC, m.criado_em ASC, m.id ASC`;
  const custo = await custosNaData(empresaId, linhas.map((l) => l.produto_id), db);
  return custearMovimentosOs(linhas.map((l) => ({
    osId: l.ref_id, produtoId: l.produto_id, data: l.data, quantidade: Number(l.quantidade), custo: custo(l.produto_id, { data: l.data, criadoEm: l.criado_em, id: l.id }),
  })));
}
