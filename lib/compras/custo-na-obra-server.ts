/**
 * O custo do item da nota de compra ligado direto a uma obra (o que não passou pelo estoque): o custo completo, com
 * frete, seguro, outras despesas, IPI, ICMS-ST e desconto, o mesmo custo com que o item entraria no estoque
 * (custosDosItens). Decisão de 23/12/2026. Uma conta só para o custo real da obra e para a Margem.
 */
import { Prisma } from "@prisma/client";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { custosDaNota } from "@/lib/compras/nfe";
import { chaveDiaCivil } from "@/lib/fuso";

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

/**
 * O item comprado PASSOU PELO ESTOQUE (conta no custo quando é usado, e não pela compra)? Deu entrada no razão e o produto
 * controla estoque. O que não controla também ganha a entrada, mas ninguém dá baixa dele: conta pela compra, a não ser que
 * tenha saído para uma OS desta obra (ou para a própria OS). `ref`: a nota ou o recebimento; `obra`, `os` e `produto`: as
 * colunas do item.
 */
export const passouPeloEstoque = (empresaId: string, c: { ref: Prisma.Sql; produto: Prisma.Sql } & ({ obra: Prisma.Sql } | { os: Prisma.Sql })) => Prisma.sql`(${c.produto} IS NOT NULL AND EXISTS (
    SELECT 1 FROM movimentacoes_estoque e WHERE e.empresa_id = ${empresaId} AND e.origem = 'COMPRA' AND e.tipo = 'ENTRADA' AND e.ref_id = ${c.ref} AND e.produto_id = ${c.produto}
  ) AND (EXISTS (SELECT 1 FROM produtos pr WHERE pr.id = ${c.produto} AND pr.controla_estoque) OR EXISTS (
    SELECT 1 FROM movimentacoes_estoque s ${"os" in c ? Prisma.empty : Prisma.sql`JOIN projeto_os po ON po.ordem_servico_id = s.ref_id AND po.projeto_id = ${c.obra}`}
    WHERE ${"os" in c ? Prisma.sql`s.ref_id = ${c.os} AND` : Prisma.empty} s.empresa_id = ${empresaId} AND s.origem = 'OS' AND s.tipo = 'SAIDA' AND s.produto_id = ${c.produto}
  )))`;

/** `servico`: o pedido é de serviço (parceiro, terceiro): conta em Terceiros, não em Material */
export interface SemNotaNaObra { servico: boolean; id: string; projetoId: string; produtoId: string | null; descricao: string; valor: number; compra: string; dia: string }

/**
 * A compra da obra recebida SEM NOTA (o pedido ligado à obra), no que não deu entrada no estoque (serviço, ou Estoque
 * desligado): conta no custo da obra como o item da nota, pelo custo com frete e desconto, menos o que foi devolvido. O
 * que entrou no estoque conta quando é usado. O dia é o da compra (a competência da conta a pagar dela).
 */
export async function comprasSemNotaNaObra(db: Db, empresaId: string, f: { projetoIds?: readonly string[]; faixa?: { gte: Date; lt: Date } }): Promise<SemNotaNaObra[]> {
  if (f.projetoIds && !f.projetoIds.length) return [];
  const linhas = await db.$queryRaw<{ servico: boolean; id: string; projeto_id: string; produto_id: string | null; descricao: string; valor: Prisma.Decimal; compra: string; dia: string }[]>`
    SELECT p.tipo_compra = 'SERVICO' AS servico, i.id, p.projeto_id, i.produto_id, pi.descricao, round((i.quantidade - i.quantidade_devolvida) * i.custo_unitario, 2) AS valor,
      p.numero AS compra, to_char(coalesce(p.data_compra, (r.data AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date), 'YYYY-MM-DD') AS dia
    FROM pedidos_compra_recebimento_itens i
    JOIN pedidos_compra_recebimentos r ON r.id = i.recebimento_id
    JOIN pedidos_compra_interno p ON p.id = r.pedido_id
    JOIN pedidos_compra_item pi ON pi.id = i.pedido_item_id
    WHERE r.empresa_id = ${empresaId} AND p.projeto_id IS NOT NULL AND i.quantidade > i.quantidade_devolvida
      ${f.projetoIds ? Prisma.sql`AND p.projeto_id IN (${Prisma.join([...f.projetoIds])})` : Prisma.empty}
      ${f.faixa ? Prisma.sql`AND coalesce(p.data_compra::timestamp, r.data) >= ${f.faixa.gte} AND coalesce(p.data_compra::timestamp, r.data) < ${f.faixa.lt}` : Prisma.empty}
      AND NOT ${passouPeloEstoque(empresaId, { ref: Prisma.sql`r.id`, produto: Prisma.sql`i.produto_id`, obra: Prisma.sql`p.projeto_id` })}`;
  return linhas.map((l) => ({ servico: l.servico, id: l.id, projetoId: l.projeto_id, produtoId: l.produto_id, descricao: l.descricao, valor: Number(l.valor), compra: l.compra, dia: l.dia }));
}

/** `naObra`: a compra já conta na obra por outro caminho (o pedido ou o item da nota tem a obra) */
export interface CompraDaOs { servico: boolean; id: string; osId: string; produtoId: string | null; descricao: string; valor: number; compra: string; dia: string; naObra: boolean }

/**
 * O que foi comprado DIRETO PARA A OS (o pedido ligado a ela) e não passou pelo estoque: serviço de terceiro, item sem
 * produto ou que não controla estoque, ou Estoque desligado. Conta no custo da OS pela compra, com frete e desconto, como
 * na obra; o que entrou no estoque conta quando é usado. Sem nota, o recebido menos o devolvido; com nota, a parte do item
 * vinculada ao pedido.
 */
export async function comprasDaOsForaDoEstoque(db: Db, empresaId: string, f: { osIds?: readonly string[]; faixa?: { gte: Date; lt: Date } }): Promise<CompraDaOs[]> {
  if (f.osIds && !f.osIds.length) return [];
  const daOs = f.osIds ? Prisma.sql`AND p.ordem_servico_id IN (${Prisma.join([...f.osIds])})` : Prisma.sql`AND p.ordem_servico_id IS NOT NULL`;
  const [semNota, comNota] = await Promise.all([
    db.$queryRaw<{ servico: boolean; id: string; os_id: string; produto_id: string | null; descricao: string; valor: Prisma.Decimal; compra: string; dia: string; na_obra: boolean }[]>`
      SELECT p.tipo_compra = 'SERVICO' AS servico, i.id, p.ordem_servico_id AS os_id, i.produto_id, pi.descricao, round((i.quantidade - i.quantidade_devolvida) * i.custo_unitario, 2) AS valor, p.projeto_id IS NOT NULL AS na_obra,
        p.numero AS compra, to_char(coalesce(p.data_compra, (r.data AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date), 'YYYY-MM-DD') AS dia
      FROM pedidos_compra_recebimento_itens i
      JOIN pedidos_compra_recebimentos r ON r.id = i.recebimento_id
      JOIN pedidos_compra_interno p ON p.id = r.pedido_id
      JOIN pedidos_compra_item pi ON pi.id = i.pedido_item_id
      WHERE r.empresa_id = ${empresaId} ${daOs} AND i.quantidade > i.quantidade_devolvida
        ${f.faixa ? Prisma.sql`AND coalesce(p.data_compra::timestamp, r.data) >= ${f.faixa.gte} AND coalesce(p.data_compra::timestamp, r.data) < ${f.faixa.lt}` : Prisma.empty}
        AND NOT ${passouPeloEstoque(empresaId, { ref: Prisma.sql`r.id`, produto: Prisma.sql`i.produto_id`, os: Prisma.sql`p.ordem_servico_id` })}`,
    db.$queryRaw<{ servico: boolean; id: string; os_id: string; produto_id: string | null; descricao: string; valor: Prisma.Decimal; parte: number; compra: string; data: Date; na_obra: boolean; nota_id: string; numero_item: number }[]>`
      SELECT p.tipo_compra = 'SERVICO' AS servico, v.id, p.ordem_servico_id AS os_id, i.produto_id, i.descricao_fornecedor AS descricao, i.valor_total AS valor, n.id AS nota_id, i.numero_item, n.data_emissao AS data,
        least(1, v.quantidade / nullif(i.quantidade * coalesce(i.fator_conversao, 1), 0))::float8 AS parte, p.numero AS compra, (p.projeto_id IS NOT NULL OR i.projeto_id IS NOT NULL) AS na_obra
      FROM pedido_compra_vinculos v
      JOIN pedidos_compra_interno p ON p.id = v.pedido_id
      JOIN notas_compra n ON n.id = v.nota_id
      JOIN notas_compra_itens i ON i.id = v.nota_item_id
      WHERE v.empresa_id = ${empresaId} AND n.status = 'LANCADA' ${daOs}
        ${f.faixa ? Prisma.sql`AND n.data_emissao >= ${f.faixa.gte} AND n.data_emissao < ${f.faixa.lt}` : Prisma.empty}
        AND NOT ${passouPeloEstoque(empresaId, { ref: Prisma.sql`n.id`, produto: Prisma.sql`i.produto_id`, os: Prisma.sql`p.ordem_servico_id` })}`,
  ]);
  const custos = await custosNaObra(empresaId, comNota.map((n) => ({ notaId: n.nota_id, numeroItem: n.numero_item, valor: n.valor })), db);
  return [
    ...semNota.map((l) => ({ servico: l.servico, id: l.id, osId: l.os_id, produtoId: l.produto_id, descricao: l.descricao, valor: Number(l.valor), compra: l.compra, dia: l.dia, naObra: l.na_obra })),
    ...comNota.map((l, k) => ({ servico: l.servico, id: l.id, osId: l.os_id, produtoId: l.produto_id, descricao: l.descricao, valor: Math.round(custos[k] * (l.parte ?? 1) * 100) / 100, compra: l.compra, dia: chaveDiaCivil(l.data), naObra: l.na_obra })),
  ];
}
