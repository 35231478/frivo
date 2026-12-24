/**
 * Compras por produto, Relação das compras e Relação dos produtos comprados (Relatórios › Compras; referência do Conta
 * Azul, 22/12). As MESMAS notas das Compras por categoria (compras-relatorio.ts): as notas de compra LANÇADAS, pela
 * emissão (o dia de Brasília), com o valor total da nota, e as compras recebidas sem nota, pela data da compra.
 *
 *  - O valor da nota se reparte pelos itens na proporção do valor de cada um, em centavos exatos: o frete, o IPI e o
 *    desconto da nota vão junto, e a soma dos itens é o total comprado (o mesmo número das Compras por categoria).
 *  - O produto é o do cadastro (o item ligado na conferência); sem ele, a descrição do fornecedor. A quantidade é na
 *    unidade do estoque (a da nota × o fator de conversão); sem produto, a da nota.
 * Regras puras; o servidor em compras-relatorio-server.ts.
 */
import { compararTexto } from "@/lib/ordem-texto";
import type { FormatoTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { API_COMPRAS, FILTRO_COMPRAS, URL_COMPRAS } from "@/lib/financeiro/compras-relatorio";

export const VISOES_COMPRAS = ["categorias", "produtos", "notas", "itens"] as const;
export type VisaoCompras = (typeof VISOES_COMPRAS)[number];
export const visaoComprasDaUrl = (v: string | null | undefined): VisaoCompras =>
  (VISOES_COMPRAS as readonly string[]).includes(v ?? "") ? (v as VisaoCompras) : "categorias";
export const ROTULO_VISAO_COMPRAS: Record<VisaoCompras, string> = { categorias: "Categorias", produtos: "Produtos", notas: "Notas", itens: "Itens" };
export const TITULO_VISAO_COMPRAS: Record<Exclude<VisaoCompras, "categorias">, string> = {
  produtos: "Compras por produto", notas: "Relação das compras", itens: "Relação dos produtos comprados",
};
export const SUB_VISAO_COMPRAS: Record<Exclude<VisaoCompras, "categorias">, string> = {
  produtos: "Cada produto comprado no período: a quantidade, o valor, as compras, os fornecedores e o custo médio.",
  notas: "Cada compra do período, com nota lançada ou recebida sem nota: o fornecedor, a categoria e o valor.",
  itens: "Cada item comprado no período, com nota lançada ou recebido sem nota.",
};
export const AJUDA_ITENS_COMPRA =
  "O valor da compra se reparte pelos itens na proporção de cada um (frete, IPI e desconto juntos), então a soma é o total comprado. A quantidade é na unidade do estoque.";

export interface ItemNotaBruto {
  numeroItem: number;
  produtoId: string | null;
  produto: string | null;
  unidadeProduto: string | null;
  descricao: string;
  unidade: string;
  quantidade: number;
  fator: number;
  valorTotal: number;
}

/** A compra na tela: a nota ou, na recebida sem nota, o pedido */
export const hrefDaCompra = (c: { notaId: string; pedidoId?: string }) => (c.pedidoId ? `/compras/pedidos/${c.pedidoId}` : `/estoque/notas/${c.notaId}`);

export interface NotaCompraDetalhe {
  notaId: string;
  /** Só na compra recebida sem nota: o pedido dela (e o número é o do pedido) */
  pedidoId?: string;
  dia: string;
  numero: string;
  fornecedorId: string;
  fornecedor: string;
  categoria: string | null;
  valor: number;
  itens: ItemNotaBruto[];
}

export interface ItemCompra {
  notaId: string;
  pedidoId?: string;
  dia: string;
  numero: string;
  fornecedorId: string;
  fornecedor: string;
  numeroItem: number;
  chave: string;
  nome: string;
  unidade: string;
  quantidade: number;
  /** O valor do item na nota, antes do desconto e do frete */
  bruto: number;
  /** A parte do item no desconto da nota (o total da nota menor que a soma dos itens) */
  desconto: number;
  /** A parte do item no frete, nos impostos e nas outras despesas (o total maior que a soma dos itens) */
  acrescimo: number;
  /** A parte do valor da nota que é deste item: o bruto, menos o desconto, mais o acréscimo */
  valor: number;
}

const cent = (v: number) => Math.round(v * 100);

/** Reparte `total` (centavos) na proporção de `pesos`, com a sobra dos centavos para os maiores restos */
export function repartirCompra(total: number, pesos: readonly number[]): number[] {
  if (!pesos.length) return [];
  const soma = pesos.reduce((s, p) => s + Math.max(0, p), 0);
  const ps = soma > 0 ? pesos.map((p) => Math.max(0, p)) : pesos.map(() => 1);
  const s = ps.reduce((a, b) => a + b, 0);
  const exatos = ps.map((p) => (total * p) / s);
  const base = exatos.map((x) => Math.floor(x));
  let falta = total - base.reduce((a, b) => a + b, 0);
  const ordem = exatos.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; falta > 0 && k < ordem.length; k++, falta--) base[ordem[k].i] += 1;
  return base;
}

const chaveDescricao = (d: string) => `d:${d.trim().toLowerCase().replace(/\s+/g, " ")}`;

/** Os itens de uma nota com a parte do valor dela (a soma é o valor da nota) */
export function itensDaNota(n: NotaCompraDetalhe): ItemCompra[] {
  const partes = repartirCompra(cent(n.valor), n.itens.map((i) => cent(i.valorTotal)));
  return n.itens.map((i, k) => ({
    notaId: n.notaId, ...(n.pedidoId && { pedidoId: n.pedidoId }), dia: n.dia, numero: n.numero, fornecedorId: n.fornecedorId, fornecedor: n.fornecedor, numeroItem: i.numeroItem,
    chave: i.produtoId ?? chaveDescricao(i.descricao), nome: i.produto ?? i.descricao,
    unidade: i.produtoId ? i.unidadeProduto ?? i.unidade : i.unidade,
    quantidade: Math.round((i.produtoId ? i.quantidade * (i.fator || 1) : i.quantidade) * 1000) / 1000,
    bruto: cent(i.valorTotal) / 100, desconto: Math.max(0, cent(i.valorTotal) - partes[k]) / 100, acrescimo: Math.max(0, partes[k] - cent(i.valorTotal)) / 100,
    valor: partes[k] / 100,
  }));
}

export interface LinhaProdutoCompra {
  chave: string;
  nome: string;
  unidade: string;
  quantidade: number;
  notas: number;
  fornecedores: number;
  valor: number;
  percentual: number;
  custoMedio: number | null;
}

/** As compras por produto, as de maior valor primeiro; a nota sem itens fica à parte (para o total bater) */
export function comprasPorProduto(notas: readonly NotaCompraDetalhe[]) {
  const g = new Map<string, { nome: string; unidade: string; q: number; notas: Set<string>; forn: Set<string>; v: number }>();
  let total = 0, semItensV = 0, semItensQ = 0;
  for (const n of notas) {
    total += cent(n.valor);
    if (!n.itens.length) { semItensV += cent(n.valor); semItensQ += 1; continue; }
    for (const i of itensDaNota(n)) {
      const l = g.get(i.chave) ?? { nome: i.nome, unidade: i.unidade, q: 0, notas: new Set<string>(), forn: new Set<string>(), v: 0 };
      l.q += Math.round(i.quantidade * 1000); l.notas.add(i.notaId); l.forn.add(i.fornecedorId); l.v += cent(i.valor);
      g.set(i.chave, l);
    }
  }
  const comItens = total - semItensV;
  const linhas: LinhaProdutoCompra[] = [...g.entries()]
    .map(([chave, l]) => ({
      chave, nome: l.nome, unidade: l.unidade, quantidade: l.q / 1000, notas: l.notas.size, fornecedores: l.forn.size, valor: l.v / 100,
      percentual: comItens ? Math.round((l.v / comItens) * 1000) / 10 : 0, custoMedio: l.q ? Math.round((l.v / 100 / (l.q / 1000)) * 100) / 100 : null,
    }))
    .sort((a, b) => b.valor - a.valor || compararTexto(a.nome, b.nome));
  return {
    linhas,
    total: { produtos: linhas.length, valor: comItens / 100, notas: notas.length - semItensQ, fornecedores: new Set(notas.filter((n) => n.itens.length).map((n) => n.fornecedorId)).size },
    comprado: total / 100, semItens: { notas: semItensQ, valor: semItensV / 100 },
  };
}

export interface LinhaNotaCompra { notaId: string; pedidoId?: string; dia: string; numero: string; fornecedor: string; categoria: string; itens: number; valor: number }

/** Cada nota, pela emissão */
export function relacaoNotas(notas: readonly NotaCompraDetalhe[]) {
  const linhas: LinhaNotaCompra[] = [...notas]
    .sort((a, b) => a.dia.localeCompare(b.dia) || compararTexto(a.fornecedor, b.fornecedor) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }))
    .map((n) => ({ notaId: n.notaId, ...(n.pedidoId && { pedidoId: n.pedidoId }), dia: n.dia, numero: n.numero, fornecedor: n.fornecedor, categoria: n.categoria ?? "Sem categoria", itens: n.itens.length, valor: n.valor }));
  const valor = notas.reduce((s, n) => s + cent(n.valor), 0) / 100;
  return { linhas, total: { notas: linhas.length, valor, fornecedores: new Set(notas.map((n) => n.fornecedorId)).size } };
}

/** Cada item das notas, pela emissão e pela ordem na nota */
/** O valor unitário do item: o bruto dividido pela quantidade */
export const unitarioDaCompra = (i: { bruto: number; quantidade: number }) => (i.quantidade > 0 ? Math.round((i.bruto / i.quantidade) * 100) / 100 : null);
const somaDe = (l: readonly ItemCompra[], k: "bruto" | "desconto" | "acrescimo") => l.reduce((s, i) => s + cent(i[k]), 0) / 100;

export function relacaoItens(notas: readonly NotaCompraDetalhe[]) {
  const porId = new Map(notas.map((n) => [n.notaId, n]));
  const linhas = relacaoNotas(notas).linhas.flatMap((l) => itensDaNota(porId.get(l.notaId)!));
  const valor = linhas.reduce((s, i) => s + cent(i.valor), 0) / 100;
  const comprado = notas.reduce((s, n) => s + cent(n.valor), 0) / 100;
  return { linhas, total: { itens: linhas.length, bruto: somaDe(linhas, "bruto"), desconto: somaDe(linhas, "desconto"), acrescimo: somaDe(linhas, "acrescimo"), valor, notas: new Set(linhas.map((i) => i.notaId)).size }, comprado };
}

/* ── Endereços ── */

export interface ParamsComprasDetalhe { visao?: string | null; pagina?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

/** A tela ou o Exportar de uma visão das compras (a de categorias fica sem `visao` na URL) */
export function hrefComprasVisao(p: ParamsComprasDetalhe = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  if (p.visao && p.visao !== "categorias") q.set("visao", p.visao);
  for (const k of ["mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (!formato && p.pagina && p.pagina !== "1") q.set("pagina", p.pagina);
  const s = q.toString();
  return `${formato ? API_COMPRAS : URL_COMPRAS}${s ? `?${s}` : ""}`;
}

/** "compras-por-produto-2026", "relacao-das-compras-2026-03", "produtos-comprados-2026" */
export function arquivoComprasVisao(visao: Exclude<VisaoCompras, "categorias">, dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = { produtos: "compras-por-produto", notas: "relacao-das-compras", itens: "produtos-comprados" }[visao];
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

export const dataBrCompra = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const qtdTexto = (q: number, un: string) => `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`;

/* ── O Exportar ── */

export function tabelaComprasProduto(r: ReturnType<typeof comprasPorProduto>, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_VISAO_COMPRAS.produtos,
    filtros: [`Data: ${o.rotuloPeriodo}`, FILTRO_COMPRAS],
    secoes: [
      {
        titulo: "Por produto",
        colunas: [
          { titulo: "Produto", largura: 34 }, { titulo: "Quantidade", largura: 14 }, { titulo: "Compras", tipo: "numero" }, { titulo: "Fornecedores", tipo: "numero" },
          { titulo: "Valor", tipo: "valor" }, { titulo: "%", tipo: "percentual" }, { titulo: "Custo médio", tipo: "valor" },
        ],
        linhas: [
          ...r.linhas.map((l) => ({ celulas: [l.nome, qtdTexto(l.quantidade, l.unidade), l.notas, l.fornecedores, l.valor, l.percentual, l.custoMedio] })),
          ...(r.linhas.length ? [{ celulas: [`Total (${r.total.produtos} ${r.total.produtos === 1 ? "produto" : "produtos"})`, null, r.total.notas, r.total.fornecedores, r.total.valor, 100, null], estilo: "total" as const }] : []),
        ],
        vazio: "Nenhuma compra com itens no período.",
      },
      {
        titulo: "Conferência com o total comprado",
        colunas: [{ titulo: "Parte", largura: 34 }, { titulo: "Valor", tipo: "valor" }],
        linhas: [
          { celulas: ["Itens das compras", r.total.valor] },
          { celulas: [`Compras sem itens (${r.semItens.notas})`, r.semItens.valor] },
          { celulas: ["Total comprado", r.comprado], estilo: "total" as const },
        ],
      },
    ],
    arquivo: o.arquivo,
  };
}

export function tabelaRelacaoNotas(r: ReturnType<typeof relacaoNotas>, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_VISAO_COMPRAS.notas,
    filtros: [`Data: ${o.rotuloPeriodo}`, FILTRO_COMPRAS],
    secoes: [{
      titulo: "Compras",
      colunas: [
        { titulo: "Fornecedor", largura: 30 }, { titulo: "Data", largura: 11 }, { titulo: "Nota ou pedido", largura: 15 },
        { titulo: "Categoria", largura: 26 }, { titulo: "Itens", tipo: "numero" }, { titulo: "Valor", tipo: "valor" },
      ],
      linhas: [
        ...r.linhas.map((l) => ({ celulas: [l.fornecedor, dataBrCompra(l.dia), l.numero, l.categoria, l.itens, l.valor] })),
        ...(r.linhas.length ? [{ celulas: [`Total (${r.total.notas} ${r.total.notas === 1 ? "compra" : "compras"})`, null, null, null, null, r.total.valor], estilo: "total" as const }] : []),
      ],
      vazio: "Nenhuma compra no período.",
    }],
    arquivo: o.arquivo,
  };
}

export function tabelaRelacaoItens(r: ReturnType<typeof relacaoItens>, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_VISAO_COMPRAS.itens,
    filtros: [`Data: ${o.rotuloPeriodo}`, FILTRO_COMPRAS],
    secoes: [{
      titulo: "Itens das compras",
      colunas: [
        { titulo: "Produto", largura: 32 }, { titulo: "Data", largura: 11 }, { titulo: "Nota ou pedido", largura: 15 }, { titulo: "Fornecedor", largura: 26 },
        { titulo: "Quantidade", largura: 14 }, { titulo: "Valor unitário", tipo: "valor" }, { titulo: "Valor bruto", tipo: "valor" }, { titulo: "Desconto", tipo: "valor" },
        { titulo: "Frete e outros", tipo: "valor" }, { titulo: "Valor líquido", tipo: "valor" },
      ],
      linhas: [
        ...r.linhas.map((l) => ({ celulas: [l.nome, dataBrCompra(l.dia), l.numero, l.fornecedor, qtdTexto(l.quantidade, l.unidade), unitarioDaCompra(l), l.bruto, l.desconto, l.acrescimo, l.valor] })),
        ...(r.linhas.length ? [{ celulas: [`Total (${r.total.itens} ${r.total.itens === 1 ? "item" : "itens"})`, null, null, null, null, null, r.total.bruto, r.total.desconto, r.total.acrescimo, r.total.valor], estilo: "total" as const }] : []),
      ],
      vazio: "Nenhum item no período.",
    }],
    arquivo: o.arquivo,
  };
}
