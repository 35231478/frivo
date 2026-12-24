import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dosIds } from "@/lib/leitura-direta";
import { custoNaData, type CustoNaData, type LancamentoDoCusto } from "@/lib/estoque/custo-na-data";

/**
 * O razão do estoque na ordem (data, criação, id), direto do banco: o custo de cada saída depende de tudo o que entrou
 * antes, e com cinco anos montar 40 mil lançamentos pelo Prisma levava mais tempo do que a conta. A igualdade com a
 * leitura do Prisma é provada em tests/unit/consultas-5-anos-pg.test.ts.
 *  - `produtoIds`: só estes produtos; `antesDe`: até o fim do período; `soDoCusto`: só o que muda o custo e a separação.
 */
export const lerRazao = (
  empresaId: string, o: { produtoIds?: readonly string[]; antesDe?: Date | null; soDoCusto?: boolean } = {}, db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<LancamentoDoCusto[]> => db.$queryRaw<LancamentoDoCusto[]>`
  SELECT id, produto_id AS "produtoId", tipo::text AS tipo, origem::text AS origem, data, criado_em AS "criadoEm", quantidade::float8 AS quantidade,
         saldo_apos::float8 AS "saldoApos", custo_unitario::float8 AS "custoUnitario", ref_id AS "refId"
    FROM movimentacoes_estoque
   WHERE empresa_id = ${empresaId}
     ${o.produtoIds ? Prisma.sql`AND ${dosIds(Prisma.sql`produto_id`, o.produtoIds)}` : Prisma.empty}
     ${o.antesDe ? Prisma.sql`AND data < ${o.antesDe}` : Prisma.empty}
     ${o.soDoCusto ? Prisma.sql`AND (custo_unitario IS NOT NULL OR tipo IN ('RESERVA', 'DEVOLUCAO'))` : Prisma.empty}
   ORDER BY data, criado_em, id`;

/** O custo médio dos produtos em qualquer ponto do razão (lib/estoque/custo-na-data), numa consulta só */
export async function custosNaData(empresaId: string, produtoIds: readonly string[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<CustoNaData> {
  const ids = [...new Set(produtoIds)];
  if (!ids.length) return () => null;
  return custoNaData(await lerRazao(empresaId, { produtoIds: ids, soDoCusto: true }, db));
}
