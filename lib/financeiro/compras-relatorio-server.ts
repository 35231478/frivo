/**
 * Compras por categoria e por mês no servidor (as regras em compras-relatorio.ts): as notas de compra LANÇADAS da
 * empresa, pela data de emissão (o dia de Brasília). Sem período na URL, o ano de hoje.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { lerPeriodo, periodoTela, type Periodo } from "@/lib/periodo";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import { comprasPorCategoria, type Compra } from "@/lib/financeiro/compras-relatorio";
import {
  comprasPorProduto, relacaoItens, relacaoNotas, visaoComprasDaUrl, type NotaCompraDetalhe,
} from "@/lib/financeiro/compras-detalhe";
import { lerPaginacao, paginaValida } from "@/lib/listagem";

type Sp = Record<string, string | undefined>;

export async function comprasDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  const periodo = lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
  const notas = await db.notaCompra.findMany({
    where: { empresaId, status: "LANCADA", ...(periodo.dias ? faixaDaColuna(periodo)("dataEmissao") : {}) },
    select: { id: true, dataEmissao: true, valorTotal: true, categoriaId: true, fornecedorId: true, categoria: { select: { nome: true } } },
  });
  const compras: Compra[] = notas.map((n) => ({
    notaId: n.id, dia: chaveDiaBR(n.dataEmissao), valor: Number(n.valorTotal),
    categoriaId: n.categoriaId, categoria: n.categoria?.nome ?? null, fornecedorId: n.fornecedorId,
  }));
  // Todo o período: da primeira à última compra
  const dias = compras.map((c) => c.dia).sort();
  const de = periodo.dias?.de ?? dias[0] ?? chaveDiaBR(agora);
  const ate = periodo.dias?.ate ?? dias[dias.length - 1] ?? chaveDiaBR(agora);
  return { periodo: periodoTela(periodo), ...comprasPorCategoria(compras.filter((c) => c.dia >= de && c.dia <= ate), mesesDoPeriodo(de, ate)) };
}

/** As notas de compra lançadas do período, com os itens (Compras por produto, as duas relações e o montador) */
export async function notasDeCompra(empresaId: string, periodo: Periodo, db: Db = prisma): Promise<NotaCompraDetalhe[]> {
  const registros = await db.notaCompra.findMany({
    where: { empresaId, status: "LANCADA", ...(periodo.dias ? faixaDaColuna(periodo)("dataEmissao") : {}) },
    select: {
      id: true, numero: true, dataEmissao: true, valorTotal: true, fornecedorId: true, emitenteNome: true,
      fornecedor: { select: { nome: true } }, categoria: { select: { nome: true } },
      itens: {
        select: { numeroItem: true, produtoId: true, descricaoFornecedor: true, unidade: true, quantidade: true, fatorConversao: true, valorTotal: true, produto: { select: { nome: true, unidade: true } } },
        orderBy: { numeroItem: "asc" },
      },
    },
  });
  return registros.map((n) => ({
    notaId: n.id, dia: chaveDiaBR(n.dataEmissao), numero: n.numero, fornecedorId: n.fornecedorId, fornecedor: n.fornecedor?.nome ?? n.emitenteNome,
    categoria: n.categoria?.nome ?? null, valor: Number(n.valorTotal),
    itens: n.itens.map((i) => ({
      numeroItem: i.numeroItem, produtoId: i.produtoId, produto: i.produto?.nome ?? null, unidadeProduto: i.produto?.unidade ?? null,
      descricao: i.descricaoFornecedor, unidade: i.unidade, quantidade: Number(i.quantidade), fator: Number(i.fatorConversao), valorTotal: Number(i.valorTotal),
    })),
  }));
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
