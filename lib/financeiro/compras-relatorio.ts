/**
 * COMPRAS POR CATEGORIA E POR MÊS (Relatórios › Compras; Frente E, item 11).
 *
 * Cada compra é uma nota de compra LANÇADA (a NF-e do fornecedor que já deu entrada no estoque e virou conta a pagar),
 * pela data de emissão, com o valor total da nota; ou uma compra recebida SEM nota, pela data da compra, menos o que
 * voltou ao fornecedor. A nota importada ou conferida que ainda não foi lançada não é compra.
 * A categoria é a categoria financeira da nota (a do lançamento); sem ela, "Sem categoria".
 *  - A tabela categoria × mês com o total e a parte de cada categoria; o gráfico de barras empilhadas mês a mês (as seis
 *    maiores e "Outras categorias", a cor segue a categoria);
 *  - O resumo: o total comprado, as notas, os fornecedores e a média por mês com compra.
 * Regras PURAS; o servidor em compras-relatorio-server.ts.
 */
import { rotuloMesMargem } from "@/lib/financeiro/margem";
import { seriesDoGrafico, type SerieComCor } from "@/lib/relatorios/grafico-mensal";
import type { FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_COMPRAS = "Compras por categoria e por mês";
export const SUB_COMPRAS = "O que a empresa comprou em cada categoria mês a mês, com nota lançada ou recebida sem nota.";
export const FILTRO_COMPRAS = "Notas lançadas e compras recebidas sem nota";
export const DICA_DATA_COMPRA = "A emissão da nota; na compra recebida sem nota, a data da compra.";
export const URL_COMPRAS = "/financeiro/relatorios/compras-categorias";
export const API_COMPRAS = "/api/financeiro/relatorios/compras-categorias";
export const AJUDA_COMPRAS =
  "Conta a nota de compra lançada, pela emissão, e a compra recebida sem nota, pela data da compra. A nota ainda não lançada fica de fora.";
export const SEM_CATEGORIA_COMPRA = "Sem categoria";

export interface Compra {
  notaId: string;
  /** AAAA-MM-DD (a emissão, no dia de Brasília) */
  dia: string;
  valor: number;
  categoriaId: string | null;
  categoria: string | null;
  fornecedorId: string;
}

export interface LinhaCategoriaCompra {
  categoriaId: string | null;
  nome: string;
  valores: number[];
  notas: number;
  total: number;
  /** A parte no total do período, em %, com uma casa */
  percentual: number;
}

export interface ComprasPorCategoria {
  meses: { mes: string; rotulo: string; total: number; notas: number }[];
  linhas: LinhaCategoriaCompra[];
  total: { valor: number; notas: number; fornecedores: number; mediaMes: number };
}

const cent = (n: number) => Math.round(Number(n) * 100);

export function comprasPorCategoria(compras: readonly Compra[], meses: readonly string[]): ComprasPorCategoria {
  const idx = new Map(meses.map((m, i) => [m, i]));
  const g = new Map<string, { categoriaId: string | null; nome: string; c: number[]; notas: number }>();
  const porMes = meses.map(() => ({ c: 0, notas: 0 }));
  const fornecedores = new Set<string>();
  let total = 0, notas = 0;
  for (const x of compras) {
    const i = idx.get(x.dia.slice(0, 7));
    if (i === undefined) continue;
    const chave = x.categoriaId ?? "";
    const atual = g.get(chave) ?? { categoriaId: x.categoriaId, nome: x.categoriaId ? x.categoria ?? SEM_CATEGORIA_COMPRA : SEM_CATEGORIA_COMPRA, c: meses.map(() => 0), notas: 0 };
    atual.c[i] += cent(x.valor);
    atual.notas += 1;
    g.set(chave, atual);
    porMes[i].c += cent(x.valor);
    porMes[i].notas += 1;
    fornecedores.add(x.fornecedorId);
    total += cent(x.valor);
    notas += 1;
  }
  const linhas = [...g.values()]
    .map((x) => {
      const t = x.c.reduce((a, b) => a + b, 0);
      return { categoriaId: x.categoriaId, nome: x.nome, valores: x.c.map((v) => v / 100), notas: x.notas, total: t / 100, percentual: total ? Math.round((t / total) * 1000) / 10 : 0 };
    })
    // A maior primeiro; empate pelo nome, "Sem categoria" no fim do empate
    .sort((a, b) => b.total - a.total || Number(!a.categoriaId) - Number(!b.categoriaId) || a.nome.localeCompare(b.nome, "pt-BR"));
  const mesesComCompra = porMes.filter((m) => m.notas > 0).length;
  return {
    meses: meses.map((mes, i) => ({ mes, rotulo: rotuloMesMargem(mes), total: porMes[i].c / 100, notas: porMes[i].notas })),
    linhas,
    total: { valor: total / 100, notas, fornecedores: fornecedores.size, mediaMes: mesesComCompra ? Math.round(total / mesesComCompra) / 100 : 0 },
  };
}

/** As barras: as seis categorias maiores e "Outras categorias" (a cor segue a categoria) */
export const seriesCompras = (c: ComprasPorCategoria): SerieComCor[] =>
  seriesDoGrafico(c.linhas.map((l) => ({ id: l.categoriaId ?? "__sem", nome: l.nome, valores: l.valores })), "Outras categorias");

/* ── Endereços e arquivos ── */

export interface ParamsCompras { mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

export function hrefCompras(p: ParamsCompras = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  const s = q.toString();
  return `${formato ? API_COMPRAS : URL_COMPRAS}${s ? `?${s}` : ""}`;
}

/** "compras-por-categoria-2026", "compras-por-categoria-2026-03", "compras-por-categoria-2026-01-01-a-2026-06-30" */
export function arquivoCompras(dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = "compras-por-categoria";
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

/* ── O Exportar ── */

export function tabelaCompras(c: ComprasPorCategoria, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  const linhas: LinhaTabela[] = c.linhas.map((l) => ({ celulas: [l.nome, ...l.valores, l.total, l.notas, l.percentual] }));
  if (c.linhas.length) linhas.push({ celulas: ["Total", ...c.meses.map((m) => m.total), c.total.valor, c.total.notas, 100], estilo: "total" });
  return {
    titulo: TITULO_COMPRAS,
    filtros: [`Data: ${o.rotuloPeriodo}`, FILTRO_COMPRAS],
    secoes: [{
      titulo: "Compras por categoria",
      colunas: [
        { titulo: "Categoria", largura: 28 }, ...c.meses.map((m) => ({ titulo: m.rotulo, tipo: "valor" as const })),
        { titulo: "Total", tipo: "valor" }, { titulo: "Compras", tipo: "numero" }, { titulo: "%", tipo: "percentual" },
      ],
      linhas, vazio: "Nenhuma compra no período.",
    }],
    arquivo: o.arquivo,
  };
}
