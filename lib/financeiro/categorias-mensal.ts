/**
 * GRÁFICO DE RECEITAS E DESPESAS POR CATEGORIA (Relatórios › Análise financeira; Frente E, item 13): as receitas ou as
 * despesas de cada categoria mês a mês no período, em barras empilhadas (as seis maiores e "Outras categorias"), com a
 * tabela categoria × mês.
 *
 * - Os lançamentos são os da Análise por categorias (lib/financeiro/analise-categorias.ts): pela mesma
 *   data ("Filtrar período por") e com as mesmas pílulas. O total de cada categoria é o mesmo da análise (há teste).
 * - Transferência e saldo inicial não entram (não são receita nem despesa).
 * Regras PURAS; o servidor busca só da empresa.
 */
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { nomeDaCategoria, SEM_CATEGORIA, type LancamentoMensal } from "@/lib/financeiro/fluxo-mensal";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { BASE_ANALISE } from "@/lib/financeiro/analise-categorias";
import { FILTRO_BASE } from "@/lib/financeiro/analise-base";
import type { Base } from "@/lib/relatorios/fontes";
import { rotuloMesMargem } from "@/lib/financeiro/margem";
import { seriesDoGrafico, type SerieComCor } from "@/lib/relatorios/grafico-mensal";
import type { FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_CATEGORIAS_MES = "Gráfico de receitas e despesas por categoria";
export const SUB_CATEGORIAS_MES = "As receitas ou as despesas de cada categoria, mês a mês.";
export const URL_CATEGORIAS_MES = "/financeiro/relatorios/categorias-mensal";
export const API_CATEGORIAS_MES = "/api/financeiro/relatorios/categorias-mensal";

export const TIPOS_CATEGORIAS_MES = ["receitas", "despesas"] as const;
export type TipoCategoriasMes = (typeof TIPOS_CATEGORIAS_MES)[number];
export const ROTULO_TIPO_CATEGORIAS: Record<TipoCategoriasMes, string> = { receitas: "Receitas", despesas: "Despesas" };
export const tipoCategoriasDaUrl = (v: string | null | undefined): TipoCategoriasMes => (v === "despesas" ? "despesas" : "receitas");

export interface LinhaCategoriaMes {
  nome: string;
  categoriaId: string | null;
  valores: number[];
  total: number;
  /** A parte no total do período, em %, com uma casa */
  percentual: number;
}

export interface CategoriasMensal {
  tipo: TipoCategoriasMes;
  meses: { mes: string; rotulo: string; total: number }[];
  linhas: LinhaCategoriaMes[];
  total: number;
}

const cent = (n: number) => Math.round(Number(n) * 100);
const reais = (c: number) => c / 100;

export function montarCategoriasMensal(p: {
  lancamentos: readonly LancamentoMensal[];
  categorias: readonly CategoriaFinanceiraOpcao[];
  meses: readonly string[];
  tipo: TipoCategoriasMes;
}): CategoriasMensal {
  const lado = p.tipo === "receitas" ? "ENTRADA" : "SAIDA";
  const idx = new Map(p.meses.map((m, i) => [m, i]));
  const mapa = new Map<string, { nome: string; ids: Set<string | null>; c: number[] }>();
  for (const l of p.lancamentos) {
    if (l.tipo !== lado) continue;
    const i = idx.get(l.dia.slice(0, 7));
    if (i === undefined) continue;
    const nome = nomeDaCategoria(l, p.categorias);
    const atual = mapa.get(nome) ?? { nome, ids: new Set<string | null>(), c: p.meses.map(() => 0) };
    atual.ids.add(categoriaDaConta(l, p.categorias)?.id ?? null);
    atual.c[i] += cent(l.valor);
    mapa.set(nome, atual);
  }
  const total = [...mapa.values()].reduce((t, x) => t + x.c.reduce((a, b) => a + b, 0), 0);
  const linhas = [...mapa.values()]
    .map((x) => {
      const t = x.c.reduce((a, b) => a + b, 0);
      // O mesmo nome em duas categorias (a de receita e a de despesa) soma numa linha só, sem id: a linha não é de uma delas
      return { nome: x.nome, categoriaId: x.ids.size === 1 ? [...x.ids][0] : null, valores: x.c.map(reais), total: reais(t), percentual: total ? Math.round((t / total) * 1000) / 10 : 0 };
    })
    .filter((l) => l.total !== 0)
    // A maior primeiro (como a análise); empate pelo nome, "Sem categoria" no fim do empate
    .sort((a, b) => b.total - a.total || (a.nome === SEM_CATEGORIA ? 1 : b.nome === SEM_CATEGORIA ? -1 : a.nome.localeCompare(b.nome, "pt-BR")));
  return {
    tipo: p.tipo,
    meses: p.meses.map((mes, i) => ({ mes, rotulo: rotuloMesMargem(mes), total: reais([...mapa.values()].reduce((t, x) => t + x.c[i], 0)) })),
    linhas,
    total: reais(total),
  };
}

/** As barras: as seis categorias maiores e "Outras categorias" (a cor segue a categoria) */
export const seriesCategoriasMes = (c: CategoriasMensal): SerieComCor[] =>
  seriesDoGrafico(c.linhas.map((l) => ({ id: l.categoriaId ?? l.nome, nome: l.nome, valores: l.valores })), "Outras categorias");

/* ───────── A URL ───────── */

export interface ParamsCategoriasMes {
  tipo?: TipoCategoriasMes | null; base?: Base | null; filtros?: Record<string, string | null>;
  mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null;
}

export function hrefCategoriasMes(p: ParamsCategoriasMes = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  if (p.tipo === "despesas") q.set("tipo", "despesas");
  if (p.base && p.base !== BASE_ANALISE) q.set("base", p.base);
  for (const [k, v] of Object.entries(p.filtros ?? {})) if (v) q.set(k, v);
  for (const k of ["mes", "de", "ate", "periodo", "ref"] as const) if (p[k]) q.set(k, p[k]!);
  const s = q.toString();
  return `${formato ? API_CATEGORIAS_MES : URL_CATEGORIAS_MES}${s ? `?${s}` : ""}`;
}

export function arquivoCategoriasMes(tipo: TipoCategoriasMes, dias: { de: string | null; ate: string | null } | null | undefined, mes: string | null): string {
  const ano = dias?.de && dias?.ate && dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31` ? dias.de.slice(0, 4) : null;
  return `${tipo}-por-categoria-${mes ?? ano ?? (dias?.de && dias?.ate ? `${dias.de}-a-${dias.ate}` : "periodo")}`;
}

/* ───────── O Exportar ───────── */

export function tabelaCategoriasMes(c: CategoriasMensal, o: { rotuloPeriodo: string; base: Base; filtros: string[]; arquivo: string }): RelatorioTabela {
  const linhas: LinhaTabela[] = c.linhas.map((l) => ({ celulas: [l.nome, ...l.valores, l.total, l.percentual] }));
  if (c.linhas.length > 1) linhas.push({ celulas: ["Total", ...c.meses.map((m) => m.total), c.total, 100], estilo: "total" });
  return {
    titulo: `${ROTULO_TIPO_CATEGORIAS[c.tipo]} por categoria`,
    filtros: [`Período: ${o.rotuloPeriodo}`, FILTRO_BASE[o.base], ...o.filtros],
    secoes: [{
      titulo: `${ROTULO_TIPO_CATEGORIAS[c.tipo]} por categoria, mês a mês`,
      colunas: [{ titulo: "Categoria", largura: 28 }, ...c.meses.map((m) => ({ titulo: m.rotulo, tipo: "valor" as const })), { titulo: "Total", tipo: "valor" }, { titulo: "%", tipo: "percentual" }],
      linhas, vazio: "Nenhum lançamento no período.",
    }],
    arquivo: o.arquivo,
  };
}
