import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { kitsDosProdutos } from "@/lib/produtos/kit-server";
import { arred, custoMedioMovel, type EntradaComCusto } from "@/lib/estoque/regras";
import { recebimentosDesfeitos } from "@/lib/compras/desfeitos-server";

/** Fora os lançamentos destas compras. O lançamento sem referência (a entrada à mão) fica: no banco, "diferente de" não vale para vazio */
const foraDe = (refs: readonly string[]): Prisma.MovimentacaoEstoqueWhereInput => (refs.length ? { OR: [{ refId: null }, { refId: { notIn: [...refs] } }] } : {});

/**
 * Último custo de compra de cada produto (por unidade do produto): o da entrada mais recente que tem
 * custo. `excetoNotaId` ignora as entradas desta nota (para comparar o custo dela com o anterior);
 * `antesDe` olha só o que entrou antes (a nota já lançada compara com a compra anterior a ela).
 * A compra desfeita (alterada ou cancelada) não é compra: o preço dela não vale.
 */
export async function ultimosCustos(
  empresaId: string, produtoIds: string[], opcoes: { excetoNotaId?: string; antesDe?: Date | null } = {}, db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Map<string, number>> {
  const custos = new Map<string, number>();
  const fora = foraDe([...(await recebimentosDesfeitos(empresaId, produtoIds, db)), ...(opcoes.excetoNotaId ? [opcoes.excetoNotaId] : [])]);
  for (const produtoId of [...new Set(produtoIds)]) {
    const [m] = await db.movimentacaoEstoque.findMany({
      where: {
        empresaId, produtoId, tipo: "ENTRADA", custoUnitario: { not: null }, ...fora,
        ...(opcoes.antesDe && { data: { lt: opcoes.antesDe } }),
      },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], take: 1, select: { custoUnitario: true },
    });
    if (m?.custoUnitario != null) custos.set(produtoId, Number(m.custoUnitario));
  }
  return custos;
}

/** O que muda o custo médio: as entradas com custo, o ajuste de custo médio (quantidade 0) e a devolução ao fornecedor (saída da compra) */
export const MUDA_O_CUSTO_MEDIO = [
  { tipo: "ENTRADA", quantidade: { gt: 0 } },
  { tipo: "AJUSTE", origem: "AJUSTE", quantidade: 0 },
  { tipo: "SAIDA", origem: "COMPRA", quantidade: { lt: 0 } },
] as const satisfies readonly Prisma.MovimentacaoEstoqueWhereInput[];
/** Os lançamentos que a conta do custo médio lê: os que o mudam (com custo) e os da separação para OS (o separado também pesa na média) */
export const LANCAMENTOS_DO_CUSTO_MEDIO = [
  { custoUnitario: { not: null }, OR: [...MUDA_O_CUSTO_MEDIO] },
  { tipo: { in: ["RESERVA", "DEVOLUCAO"] } },
] satisfies Prisma.MovimentacaoEstoqueWhereInput[];
/** O lançamento do razão como a conta do custo médio lê (lib/estoque/regras › custoMedioMovel) */
export const entradaComCusto = (m: { tipo: string; quantidade: unknown; custoUnitario: unknown; saldoApos: unknown }): EntradaComCusto =>
  ({ quantidade: Number(m.quantidade), custoUnitario: Number(m.custoUnitario), saldoApos: Number(m.saldoApos), redefine: m.tipo === "AJUSTE" });

/**
 * As entradas de cada produto para a conta, a partir dos LANCAMENTOS_DO_CUSTO_MEDIO na ordem do razão. O separado em cada momento é a
 * soma da separação até ali: reservar tira do saldo, usar e devolver desfazem a reserva (consumo-server e devolucao-server).
 */
export function entradasPorProduto<M extends { produtoId: string; tipo: string; quantidade: unknown; custoUnitario: unknown; saldoApos: unknown }>(movs: readonly M[]): Map<string, (EntradaComCusto & { mov: M })[]> {
  const entradas = new Map<string, (EntradaComCusto & { mov: M })[]>(), separado = new Map<string, number>();
  for (const m of movs) {
    if (m.tipo === "RESERVA" || m.tipo === "DEVOLUCAO") { separado.set(m.produtoId, arred((separado.get(m.produtoId) ?? 0) - Number(m.quantidade))); continue; }
    const lista = entradas.get(m.produtoId) ?? [];
    lista.push({ ...entradaComCusto(m), separado: Math.max(0, separado.get(m.produtoId) ?? 0), mov: m });
    entradas.set(m.produtoId, lista);
  }
  return entradas;
}

type OpcoesCusto = { excetoNotaId?: string; antesDe?: Date | null };
interface LancamentoDoCusto { produtoId: string; tipo: string; quantidade: unknown; custoUnitario: unknown; saldoApos: unknown }

/** Os LANCAMENTOS_DO_CUSTO_MEDIO dos produtos, na ordem do razão */
export const lancamentosDoCusto = (empresaId: string, ids: string[], db: Prisma.TransactionClient | typeof prisma, o: OpcoesCusto): Promise<LancamentoDoCusto[]> =>
  db.movimentacaoEstoque.findMany({
    where: {
      empresaId, produtoId: { in: ids },
      AND: [{ OR: LANCAMENTOS_DO_CUSTO_MEDIO }, foraDe(o.excetoNotaId ? [o.excetoNotaId] : [])],
      ...(o.antesDe && { data: { lt: o.antesDe } }),
    },
    orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
    select: { produtoId: true, tipo: true, quantidade: true, custoUnitario: true, saldoApos: true },
  });

/** Acima de uma página de produtos (os relatórios e o valor em estoque leem todos), a leitura é direta */
const LEITURA_DIRETA_ACIMA_DE = 200;
/**
 * A mesma leitura direto no banco: a média precisa do razão inteiro e, com cinco anos, montar 40 mil linhas pelo Prisma
 * levava 0,9 s em toda tela de estoque. A igualdade das duas é provada em tests/unit/consultas-5-anos-pg.test.ts.
 */
export const lancamentosDiretos = (empresaId: string, ids: string[], db: Prisma.TransactionClient | typeof prisma, o: OpcoesCusto): Promise<LancamentoDoCusto[]> =>
  db.$queryRaw<LancamentoDoCusto[]>`
    SELECT produto_id AS "produtoId", tipo::text AS tipo, quantidade::float8 AS quantidade, custo_unitario::float8 AS "custoUnitario", saldo_apos::float8 AS "saldoApos"
      FROM movimentacoes_estoque
     WHERE empresa_id = ${empresaId} AND produto_id = ANY(${ids}::text[])
       AND (tipo IN ('RESERVA', 'DEVOLUCAO') OR (custo_unitario IS NOT NULL AND (
             (tipo = 'ENTRADA' AND quantidade > 0) OR (tipo = 'AJUSTE' AND origem = 'AJUSTE' AND quantidade = 0) OR (tipo = 'SAIDA' AND origem = 'COMPRA' AND quantidade < 0))))
       ${o.excetoNotaId ? Prisma.sql`AND ref_id IS DISTINCT FROM ${o.excetoNotaId}` : Prisma.empty}
       ${o.antesDe ? Prisma.sql`AND data < ${o.antesDe}` : Prisma.empty}
     ORDER BY data, criado_em, id`;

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
  opcoes: OpcoesCusto = {},
): Promise<Map<string, number>> {
  const ids = [...new Set(produtoIds)];
  const medios = new Map<string, number>();
  if (!ids.length) return medios;
  const movs = await (ids.length > LEITURA_DIRETA_ACIMA_DE ? lancamentosDiretos : lancamentosDoCusto)(empresaId, ids, db, opcoes);
  for (const [produtoId, entradas] of entradasPorProduto(movs)) {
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

/**
 * O último custo de compra e, no produto que nunca foi comprado, o custo médio: o do Saldo inicial da planilha entra num
 * lançamento de quantidade 0, que não é compra. Para a comissão sobre o lucro e o comprometido da obra.
 */
export async function ultimosCustosOuMedios(empresaId: string, produtoIds: string[]): Promise<Map<string, number>> {
  const custos = await ultimosCustos(empresaId, produtoIds);
  for (const [id, custo] of await custosMedios(empresaId, produtoIds.filter((id) => !custos.has(id)))) custos.set(id, custo);
  return custos;
}
