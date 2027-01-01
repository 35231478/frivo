/**
 * Compras por categoria e por mês no servidor (as regras em compras-relatorio.ts): as notas de compra LANÇADAS da
 * empresa, pela data de emissão (o dia de Brasília), e as compras recebidas SEM NOTA, pela competência da conta a pagar
 * (sem conta, a data da compra), menos o que já foi devolvido. Sem período na URL, o ano de hoje.
 */
import { prisma } from "@/lib/prisma";
import { aplicarMedidas, precoExato } from "@/lib/compras/item-medida-server";
import { totalDaConta } from "@/lib/arredondar";
import { valorDaDevolucao } from "@/lib/compras/recebimento";
import { devolucoesDasNotas } from "@/lib/compras/devolucao-nota-server";
import { chaveDiaBR, chaveDiaCivil, diaCivilDeChave } from "@/lib/fuso";
import { lerPeriodo, periodoTela, type Periodo } from "@/lib/periodo";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import { comprasPorCategoria, type Compra } from "@/lib/financeiro/compras-relatorio";
import {
  comprasPorProduto, relacaoItens, relacaoNotas, visaoComprasDaUrl, type NotaCompraDetalhe,
} from "@/lib/financeiro/compras-detalhe";
import { lerPaginacao, paginaValida } from "@/lib/listagem";

type Sp = Record<string, string | undefined>;

/**
 * As compras recebidas sem nota no período, no formato da nota: uma por recebimento. O que voltou inteiro ao fornecedor
 * e o desfeito (compra alterada ou cancelada, que marca tudo como devolvido) ficam fora; do devolvido em parte, conta o que ficou.
 */
async function comprasSemNota(empresaId: string, periodo: Periodo, db: Db): Promise<(NotaCompraDetalhe & { categoriaId: string | null })[]> {
  const { de, ate } = periodo.dias ?? {};
  const noDia = { ...(de && { gte: diaCivilDeChave(de)! }), ...(ate && { lte: diaCivilDeChave(ate)! }) };
  const VALENDO = { status: { not: "CANCELADO" }, dataCompetencia: { not: null } } as const;
  const semConta = { contasPagar: { none: VALENDO } };
  const recebimentos = await db.pedidoCompraRecebimento.findMany({
    where: {
      empresaId,
      // A competência é a da conta a pagar: a compra que chega em partes pode ter a data trocada depois da primeira entrega
      ...((de || ate) && { OR: [
        { contasPagar: { some: { ...VALENDO, dataCompetencia: noDia } } },
        { ...semConta, pedido: { dataCompra: noDia } },
        { ...semConta, pedido: { dataCompra: null }, data: { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) } },
      ] }),
    },
    orderBy: { criadoEm: "asc" },
    select: {
      id: true, data: true, valorTotal: true, frete: true, seguro: true, impostos: true, outrasDespesas: true, desconto: true,
      pedido: { select: {
        id: true, numero: true, dataCompra: true, categoriaId: true, fornecedor: { select: { id: true, nome: true } },
      } },
      // A categoria do lançamento; sem conta a pagar, a do pedido
      contasPagar: { where: { status: { not: "CANCELADO" } }, orderBy: { numero: "asc" }, take: 1, select: { categoriaId: true, dataCompetencia: true } },
      itens: {
        orderBy: { id: "asc" },
        select: {
          id: true, produtoId: true, quantidade: true, quantidadeDevolvida: true, valorUnitario: true,
          pedidoItem: { select: { id: true, quantidade: true, valorEstimado: true, descricao: true, unidade: true, produto: { select: { id: true, nome: true, unidade: true } } } },
        },
      },
    },
  });
  await aplicarMedidas(db, recebimentos.flatMap((r) => r.itens.map((i) => i.pedidoItem)));
  const categoriaDe = (r: (typeof recebimentos)[number]) => r.contasPagar[0]?.categoriaId ?? r.pedido.categoriaId;
  const ids = [...new Set(recebimentos.map(categoriaDe).filter((x): x is string => !!x))];
  const nomes = new Map((ids.length ? await db.categoriaFinanceira.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } }) : []).map((c) => [c.id, c.nome]));
  return recebimentos.flatMap((r) => {
    const itens = r.itens.map((i, k) => ({ i, numeroItem: k + 1, fica: Math.round((Number(i.quantidade) - Number(i.quantidadeDevolvida)) * 10_000) / 10_000 }));
    const ficou = itens.filter((x) => x.fica > 0);
    if (!ficou.length) return [];
    const devolvido = valorDaDevolucao(
      r.itens.map((i) => ({ id: i.id, quantidade: Number(i.quantidade), valorUnitario: precoExato(i.valorUnitario, i.pedidoItem), devolvido: 0, devolver: Number(i.quantidadeDevolvida) })),
      { frete: Number(r.frete), seguro: Number(r.seguro), impostos: Number(r.impostos), outrasDespesas: Number(r.outrasDespesas), desconto: Number(r.desconto) },
    );
    const categoriaId = categoriaDe(r), competencia = r.contasPagar[0]?.dataCompetencia ?? r.pedido.dataCompra;
    const dia = competencia ? chaveDiaCivil(competencia) : chaveDiaBR(r.data);
    if ((de && dia < de) || (ate && dia > ate)) return [];
    return [{
      notaId: r.id, pedidoId: r.pedido.id, dia, numero: r.pedido.numero,
      fornecedorId: r.pedido.fornecedor?.id ?? "", fornecedor: r.pedido.fornecedor?.nome ?? "Sem fornecedor",
      categoriaId, categoria: (categoriaId && nomes.get(categoriaId)) || null, valor: Math.round((Number(r.valorTotal) - devolvido) * 100) / 100,
      itens: ficou.map(({ i, numeroItem, fica }) => ({
        numeroItem, produtoId: i.produtoId, produto: i.pedidoItem.produto?.id === i.produtoId ? i.pedidoItem.produto?.nome ?? null : null,
        unidadeProduto: i.pedidoItem.produto?.unidade ?? null, descricao: i.pedidoItem.descricao, unidade: i.pedidoItem.unidade,
        quantidade: fica, fator: 1, valorTotal: totalDaConta(fica, precoExato(i.valorUnitario, i.pedidoItem)),
      })),
    }];
  });
}

/** O valor da nota lançada menos o que voltou ao fornecedor */
const ficouDaNota = (n: { valorTotal: unknown }, d?: { devolvido: number }) => Math.round((Number(n.valorTotal) - (d?.devolvido ?? 0)) * 100) / 100;

export async function comprasDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  const periodo = lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
  const notas = await db.notaCompra.findMany({
    where: { empresaId, status: "LANCADA", lancadaPelaCompra: false, ...(periodo.dias ? faixaDaColuna(periodo)("dataEmissao") : {}) },
    select: { id: true, dataEmissao: true, valorTotal: true, categoriaId: true, fornecedorId: true, categoria: { select: { nome: true } } },
  });
  const devolucoes = await devolucoesDasNotas(empresaId, notas, db);
  const compras: Compra[] = [
    ...notas.map((n) => ({ n, valor: ficouDaNota(n, devolucoes.get(n.id)) })).filter((x) => x.valor > 0 || !devolucoes.get(x.n.id)?.devolvido).map(({ n, valor }) => ({
      notaId: n.id, dia: chaveDiaBR(n.dataEmissao), valor,
      categoriaId: n.categoriaId, categoria: n.categoria?.nome ?? null, fornecedorId: n.fornecedorId,
    })),
    ...await comprasSemNota(empresaId, periodo, db),
  ];
  // Todo o período: da primeira à última compra
  const dias = compras.map((c) => c.dia).sort();
  const de = periodo.dias?.de ?? dias[0] ?? chaveDiaBR(agora);
  const ate = periodo.dias?.ate ?? dias[dias.length - 1] ?? chaveDiaBR(agora);
  return { periodo: periodoTela(periodo), ...comprasPorCategoria(compras.filter((c) => c.dia >= de && c.dia <= ate), mesesDoPeriodo(de, ate)) };
}

/** As notas de compra lançadas e as compras sem nota do período (a nota que só documenta a compra já lançada conta uma
 * vez, pela compra), com os itens (Compras por produto, as duas relações e o montador) */
export async function notasDeCompra(empresaId: string, periodo: Periodo, db: Db = prisma): Promise<NotaCompraDetalhe[]> {
  const registros = await db.notaCompra.findMany({
    where: { empresaId, status: "LANCADA", lancadaPelaCompra: false, ...(periodo.dias ? faixaDaColuna(periodo)("dataEmissao") : {}) },
    select: {
      id: true, numero: true, dataEmissao: true, valorTotal: true, fornecedorId: true, emitenteNome: true,
      fornecedor: { select: { nome: true } }, categoria: { select: { nome: true } },
      itens: {
        select: { numeroItem: true, produtoId: true, descricaoFornecedor: true, unidade: true, quantidade: true, fatorConversao: true, valorTotal: true, produto: { select: { nome: true, unidade: true } } },
        orderBy: { numeroItem: "asc" },
      },
    },
  });
  const [semNota, devolucoes] = await Promise.all([comprasSemNota(empresaId, periodo, db), devolucoesDasNotas(empresaId, registros, db)]);
  /** A parte de cada produto da nota que não voltou ao fornecedor */
  const parte = (notaId: string, produtoId: string | null) => {
    const i = devolucoes.get(notaId)?.itens.find((x) => x.id === produtoId);
    return i ? Math.max(0, 1 - i.devolvido / i.quantidade) : 1;
  };
  return [...registros.filter((n) => !devolucoes.get(n.id)?.devolvido || ficouDaNota(n, devolucoes.get(n.id)) > 0).map((n) => ({
    notaId: n.id, dia: chaveDiaBR(n.dataEmissao), numero: n.numero, fornecedorId: n.fornecedorId, fornecedor: n.fornecedor?.nome ?? n.emitenteNome,
    categoria: n.categoria?.nome ?? null, valor: ficouDaNota(n, devolucoes.get(n.id)),
    itens: n.itens.map((i) => ({ i, p: parte(n.id, i.produtoId) })).filter((x) => x.p > 1e-6).map(({ i, p }) => ({
      numeroItem: i.numeroItem, produtoId: i.produtoId, produto: i.produto?.nome ?? null, unidadeProduto: i.produto?.unidade ?? null,
      descricao: i.descricaoFornecedor, unidade: i.unidade, quantidade: Math.round(Number(i.quantidade) * p * 10_000) / 10_000, fator: Number(i.fatorConversao), valorTotal: Math.round(Number(i.valorTotal) * p * 100) / 100,
    })),
  })), ...semNota.map(({ categoriaId: _c, ...n }) => n)];
}

/**
 * Compras por produto, Relação das compras e Relação dos produtos comprados (compras-detalhe.ts): as mesmas notas, com
 * os itens. A tela pagina as notas e os itens; o Exportar leva tudo.
 */
export async function comprasDetalheDaEmpresa(empresaId: string, sp: Sp, o: { exportar?: boolean } = {}, agora: Date = new Date(), db: Db = prisma) {
  const visao = visaoComprasDaUrl(sp.visao);
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  const periodo = lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
  const notas = await notasDeCompra(empresaId, periodo, db);
  const base = { visao, periodo: periodoTela(periodo) };
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = <T,>(linhas: T[]) => {
    const p = o.exportar ? 1 : paginaValida(pedida, porPagina, linhas.length);
    return { linhas: o.exportar ? linhas : linhas.slice((p - 1) * porPagina, p * porPagina), linhasTotal: linhas.length, pagina: p, porPagina };
  };
  if (visao === "notas") { const r = relacaoNotas(notas); return { ...base, notas: { ...r, ...pagina(r.linhas) }, produtos: null, itens: null }; }
  if (visao === "itens") { const r = relacaoItens(notas); return { ...base, itens: { ...r, ...pagina(r.linhas) }, produtos: null, notas: null }; }
  return { ...base, produtos: comprasPorProduto(notas), notas: null, itens: null };
}
