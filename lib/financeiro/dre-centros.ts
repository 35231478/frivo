/**
 * DRE POR CENTRO DE CUSTO e RESULTADO POR OBRA (Relatórios › DRE; fila do Edione, 21/12, item 1): a DRE do período
 * com uma coluna por centro de custo (a empresa que usa um centro por obra vê o resultado de cada obra) e o resumo do
 * resultado de cada centro (receita líquida, custos, lucro bruto, despesas, resultado e margem).
 *
 * - Os valores são os da DRE (lib/financeiro/dre.ts): a competência das contas e as retenções na fonte das faturas.
 * - A conta com rateio entra dividida pelas linhas do rateio (a categoria de cada linha e os centros dela), na
 *   proporção gravada, pela regra única da divisão (lib/financeiro/rateio.ts › repartirCentavos; o centavo que sobra
 *   fica na primeira linha). Sem isso a conta inteira iria para o centro
 *   principal, e a obra que divide uma compra com outra apareceria com o custo todo.
 * - As retenções da fatura seguem os centros da conta a receber, na mesma proporção (a categoria fica a delas).
 * - O que não tem centro de custo fica na coluna "Sem centro de custo"; a última coluna é o total, que fecha com a DRE
 *   (as duas leem a mesma fonte: dre-centros-server › dividirPelosRateios).
 */
import {
  montarDreColunas, LINHA_FORA, type BaseDre, type CategoriaDre, type ItemEstruturaDre, type LinhaEstruturaDre, type MovimentoDre, type ResultadoDre, type SecaoDre, type ValoresDre,
} from "@/lib/financeiro/dre";
import { pedacoDoRateio, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import type { ColunaTabela, FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { comparadorDeCentros } from "@/lib/financeiro/centros-custo";

export const TITULO_DRE_CENTROS = "DRE por centro de custo";
export const SUB_DRE_CENTROS = "O resultado de cada centro de custo (ou obra) no período, pela competência, com o rateio das contas.";
/** O mesmo relatório pelo caixa (Conta Azul, linha 141): o que entrou e saiu, com um centro de custo por coluna */
export const TITULO_VISAO_CENTROS = "Visão de caixa por centro de custo";
export const SUB_VISAO_CENTROS = "O que entrou e saiu em cada centro de custo (ou obra) no período, com o rateio das contas.";
export const regimeDaUrl = (v: string | null | undefined): BaseDre => (v === "caixa" ? "caixa" : "competencia");
export const tituloDreCentros = (base: BaseDre) => (base === "caixa" ? TITULO_VISAO_CENTROS : TITULO_DRE_CENTROS);
export const URL_DRE_CENTROS = "/financeiro/relatorios/dre-centro-custo";
export const SEM_CENTRO_ID = "sem-centro";
export const SEM_CENTRO_ROTULO = "Sem centro de custo";

/** Um valor da DRE com a conta de onde veio (para achar o rateio) */
export interface MovimentoComConta extends MovimentoDre {
  conta?: { lista: "receber" | "pagar"; id: string } | null;
  /** Retenção na fonte: divide só pelos centros da conta (a categoria é a do imposto) */
  soCentros?: boolean;
}

/**
 * O movimento dividido pelo rateio da conta: uma parte por categoria e centro, somando o valor do movimento no
 * centavo. Sem rateio (menos de duas linhas), fica como está. `antes`: quanto da conta já tinha sido baixado antes deste
 * valor (pedacoDoRateio); assim as baixas e o que falta somam, em cada categoria, o rateio da conta.
 */
export function dividirPeloRateio(m: MovimentoDre, linhas: readonly LinhaRateio[] | null | undefined, soCentros = false, antes = 0): MovimentoDre[] {
  if (!linhas || !temRateio(linhas) || !(Number(m.valor) > 0)) return [m];
  const partes = pedacoDoRateio(linhas, Number(m.valor), antes);
  if (!soCentros) return partes.filter((p) => p.valor !== 0).map((p) => ({ ...m, ...p }));
  // Junta por centro: a categoria fica a do movimento
  const porCentro = new Map<string | null, number>();
  for (const p of partes) porCentro.set(p.centroCustoId, (porCentro.get(p.centroCustoId) ?? 0) + Math.round(p.valor * 100));
  return [...porCentro].filter(([, v]) => v !== 0).map(([centroCustoId, v]) => ({ ...m, centroCustoId, valor: v / 100 }));
}

export interface ColunaCentro { id: string; nome: string; ativo: boolean; codigo?: string | null }

export interface ResumoCentro {
  receitaBruta: number;
  receitaLiquida: number;
  custos: number;
  lucroBruto: number;
  despesasOperacionais: number;
  resultadoOperacional: number;
  resultadoLiquido: number;
  /** Lucro bruto sobre a receita líquida (%); sem receita líquida, não há */
  margemBruta: number | null;
  /** Resultado líquido sobre a receita líquida (%) */
  margemLiquida: number | null;
}

export interface DreCentros {
  /** Os centros com valor no período (pelo nome), "Sem centro de custo" quando há, e o total no fim */
  colunas: ColunaCentro[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  /** O resultado de cada coluna (a mesma ordem; o último é o total) */
  resumo: ResumoCentro[];
}

const margem = (v: number, base: number) => (base > 0 ? Math.round((v / base) * 1000) / 10 : null);

/**
 * O resumo de uma coluna, tirado das linhas da DRE (os resultados e as seções de custos e despesas). O total que a empresa
 * excluiu em Configurar DRE é a soma das linhas do sistema; o resultado líquido é sempre a soma de todas as linhas.
 */
export function resumoDaColuna(linhas: readonly LinhaEstruturaDre[], i: number): ResumoCentro {
  const res = (r: ResultadoDre) => { const l = linhas.find((x) => x.tipo === "resultado" && x.resultado === r); return l && l.tipo === "resultado" ? l.valores[i] : null; };
  const sec = (s: SecaoDre) => { const l = linhas.find((x) => x.tipo === "secao" && x.secao.secao === s); return l && l.tipo === "secao" ? l.secao.valores[i] : 0; };
  const soma = (...v: number[]) => Math.round(v.reduce((t, x) => t + x, 0) * 100) / 100;
  const receitaLiquida = res("RECEITA_LIQUIDA") ?? soma(sec("RECEITA_BRUTA"), sec("DEDUCOES"));
  const lucroBruto = res("LUCRO_BRUTO") ?? soma(receitaLiquida, sec("CUSTOS"));
  const resultadoLiquido = soma(...linhas.flatMap((l) => (l.tipo === "secao" && l.secao.secao !== LINHA_FORA.id ? [l.secao.valores[i]] : [])));
  return {
    receitaBruta: sec("RECEITA_BRUTA"), receitaLiquida, custos: sec("CUSTOS"), lucroBruto,
    despesasOperacionais: sec("DESPESAS_OPERACIONAIS"), resultadoOperacional: res("RESULTADO_OPERACIONAL") ?? soma(lucroBruto, sec("DESPESAS_OPERACIONAIS")), resultadoLiquido,
    margemBruta: margem(lucroBruto, receitaLiquida), margemLiquida: margem(resultadoLiquido, receitaLiquida),
  };
}

/**
 * A DRE por centro de custo dos movimentos do período (já divididos pelo rateio). `centros` são os da empresa (os
 * inativos também: a obra encerrada ainda tem o resultado dela); entram só os que têm valor.
 */
export function montarDreCentros(p: { movimentos: readonly MovimentoDre[]; categorias: readonly CategoriaDre[]; centros: readonly ColunaCentro[]; itens?: readonly ItemEstruturaDre[] }): DreCentros {
  const conhecidos = new Map(p.centros.map((c) => [c.id, c]));
  const usados = new Set<string>(), porCodigo = comparadorDeCentros(p.centros);
  let semCentro = false;
  for (const m of p.movimentos) {
    const c = m.centroCustoId && conhecidos.has(m.centroCustoId) ? m.centroCustoId : null;
    if (c) usados.add(c); else semCentro = true;
  }
  const colunas: ColunaCentro[] = [
    ...p.centros.filter((c) => usados.has(c.id)).sort((a, b) => porCodigo(a.id, b.id) || a.nome.localeCompare(b.nome, "pt-BR")),
    ...(semCentro ? [{ id: SEM_CENTRO_ID, nome: SEM_CENTRO_ROTULO, ativo: true }] : []),
  ];
  const indice = new Map(colunas.map((c, i) => [c.id, i]));
  const dre = montarDreColunas({
    colunas: colunas.length, movimentos: p.movimentos, categorias: p.categorias, itens: p.itens,
    coluna: (m) => indice.get(m.centroCustoId && conhecidos.has(m.centroCustoId) ? m.centroCustoId : SEM_CENTRO_ID) ?? null,
  });
  return {
    colunas, ...dre,
    resumo: Array.from({ length: colunas.length + 1 }, (_, i) => resumoDaColuna(dre.linhas, i)),
  };
}

/* ───────── A URL ───────── */

export interface ParamsDreCentros { mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null; regime?: BaseDre | null; filtros?: Record<string, string | null> }

/** A tela, ou o Exportar quando vem o formato (os mesmos parâmetros do período) */
export function hrefDreCentros(p: ParamsDreCentros = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["mes", "de", "ate", "periodo", "ref"] as const) if (p[k]) q.set(k, p[k]!);
  if (p.regime === "caixa") q.set("regime", "caixa");
  for (const [k, v] of Object.entries(p.filtros ?? {})) if (v) q.set(k, v);
  const s = q.toString();
  return `${formato ? "/api/financeiro/relatorios/dre-centro-custo" : URL_DRE_CENTROS}${s ? `?${s}` : ""}`;
}

/** Os lançamentos que formam um valor: a linha da DRE e o centro (SEM_CENTRO_ID, ou "total"), com o período e os filtros da tela */
export function hrefValorDreCentros(p: ParamsDreCentros, linha: string, centro: string): string {
  const [, q = ""] = hrefDreCentros(p).split("?");
  const params = new URLSearchParams(q);
  params.set("linha", linha);
  params.set("centro", centro);
  return `/api/financeiro/relatorios/dre-centro-custo/lancamentos?${params}`;
}

/* ───────── O Exportar ───────── */

/** De que linha da DRE sai cada valor do resumo (o valor que não é o da linha não abre) */
export const LINHA_DO_RESUMO: Partial<Record<keyof ResumoCentro, string>> = {
  receitaLiquida: "RECEITA_LIQUIDA", custos: "CUSTOS", lucroBruto: "LUCRO_BRUTO", despesasOperacionais: "DESPESAS_OPERACIONAIS", resultadoLiquido: "RESULTADO_LIQUIDO",
};

export const COLUNAS_RESUMO_CENTROS: { chave: keyof ResumoCentro; titulo: string; tipo: "valor" | "percentual" }[] = [
  { chave: "receitaLiquida", titulo: "Receita líquida", tipo: "valor" },
  { chave: "custos", titulo: "Custos", tipo: "valor" },
  { chave: "lucroBruto", titulo: "Lucro bruto", tipo: "valor" },
  { chave: "margemBruta", titulo: "Margem bruta", tipo: "percentual" },
  { chave: "despesasOperacionais", titulo: "Despesas operacionais", tipo: "valor" },
  { chave: "resultadoLiquido", titulo: "Resultado líquido", tipo: "valor" },
  { chave: "margemLiquida", titulo: "Margem líquida", tipo: "percentual" },
];

/** O relatório em tabela (lib/relatorios/tabela): o resumo por centro e a DRE com as seções, os grupos e as categorias */
export function tabelaDreCentros(d: DreCentros, o: { rotuloPeriodo: string; arquivo: string; base?: BaseDre; filtros?: string[] }): RelatorioTabela {
  const base = o.base ?? "competencia";
  const nomes = [...d.colunas.map((c) => c.nome), "Total"];
  const resumo: LinhaTabela[] = nomes.map((nome, i) => ({
    celulas: [nome, ...COLUNAS_RESUMO_CENTROS.map((c) => d.resumo[i][c.chave])],
    estilo: i === nomes.length - 1 ? "total" : "normal",
  }));
  const dre: LinhaTabela[] = [];
  for (const l of d.linhas) {
    if (l.tipo === "resultado") { dre.push({ celulas: [l.rotulo, ...l.valores], estilo: "total" }); continue; }
    dre.push({ celulas: [l.secao.rotulo, ...l.secao.valores], estilo: "secao" });
    for (const g of l.secao.grupos) {
      dre.push({ celulas: [g.rotulo, ...g.valores], nivel: 1 });
      for (const c of g.categorias) dre.push({ celulas: [c.rotulo, ...c.valores], nivel: 2 });
    }
  }
  const valor = (titulo: string): ColunaTabela => ({ titulo, tipo: "valor" });
  return {
    titulo: tituloDreCentros(base),
    filtros: [`Período: ${o.rotuloPeriodo}`, base === "caixa" ? "Pela data da baixa, com o rateio das contas" : "Pela competência, com o rateio das contas", ...(o.filtros ?? [])],
    arquivo: o.arquivo,
    secoes: [
      {
        titulo: "Resultado por centro de custo",
        colunas: [{ titulo: "Centro de custo", largura: 36 }, ...COLUNAS_RESUMO_CENTROS.map((c) => ({ titulo: c.titulo, tipo: c.tipo }))],
        linhas: d.quantidade ? resumo : [],
        vazio: "Nenhum lançamento neste período.",
      },
      {
        titulo: tituloDreCentros(base),
        colunas: [{ titulo: "Descrição", largura: 48 }, ...nomes.map(valor)],
        linhas: d.quantidade ? dre : [],
        vazio: "Nenhum lançamento neste período.",
      },
    ],
  };
}

/** "dre-centro-de-custo-2026-12" ou "dre-centro-de-custo-2026-01-01-a-2026-06-30" */
export const arquivoDreCentros = (dias: { de: string | null; ate: string | null } | null, mes: string | null, base: BaseDre = "competencia") =>
  `${base === "caixa" ? "visao-de-caixa" : "dre"}-centro-de-custo-${mes ?? (dias?.de && dias?.ate ? `${dias.de}-a-${dias.ate}` : "periodo")}`;
