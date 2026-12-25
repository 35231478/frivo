/**
 * ANÁLISE POR CENTROS DE CUSTO (Relatórios › Análise financeira; Frente E, item 5): as receitas, as despesas e o saldo
 * de cada centro de custo no período, o saldo de cada um mês a mês e o gráfico do saldo mensal.
 *
 * - "Filtrar período por" escolhe a data e o valor (lib/financeiro/analise-base.ts). Sem escolha, a competência: os
 *   valores da DRE por centro de custo, cada conta dividida pelo rateio dela. Receitas = as entradas; despesas = as saídas
 *   (custos, despesas e as deduções, como as retenções); saldo = receitas − despesas, que é o resultado líquido do
 *   centro na DRE por centro de custo (há teste que confere).
 * - Cada centro abre por categoria; o em aberto, o vencido e o baixado são os da Relação de contas pela mesma data, com o
 *   a pagar em menos.
 * - O que não tem centro fica em "Sem centro de custo", no fim. Os centros inativos com valor no período entram (a
 *   obra encerrada ainda tem o resultado dela).
 * Regras PURAS: o servidor (centros-analise-server) busca só da empresa; a tela, o Exportar e os testes usam as mesmas.
 */
import { FILTRO_BASE, semSituacao, situacaoEmReais, somarSituacao, type RegistroBase, type ValoresSituacao } from "@/lib/financeiro/analise-base";
import type { Base } from "@/lib/relatorios/fontes";
import { SEM_CATEGORIA } from "@/lib/financeiro/fluxo-mensal";
import { SEM_CENTRO_ID, SEM_CENTRO_ROTULO, type ColunaCentro } from "@/lib/financeiro/dre-centros";
import { rotuloMesMargem } from "@/lib/financeiro/margem";
import { seriesDoGrafico, type SerieComCor } from "@/lib/relatorios/grafico-mensal";
import type { ColunaTabela, FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { comparadorDeCentros } from "@/lib/financeiro/centros-custo";

export const TITULO_CENTROS = "Análise por centros de custo";
export const SUB_CENTROS = "As receitas, as despesas e o saldo de cada centro de custo no período, e o saldo de cada um mês a mês.";
export const URL_CENTROS = "/financeiro/relatorios/analise-centros";
export const API_CENTROS = "/api/financeiro/relatorios/analise-centros";
export const AJUDA_CENTROS = "As contas divididas pelo rateio. O saldo é receitas menos despesas e, pela competência, o resultado do centro na DRE.";

export interface ValoresCentro { receitas: number; despesas: number; saldo: number; margem: number | null }

export const BASE_CENTROS: Base = "competencia";
/** Com o em aberto, o vencido, o baixado e a perda (o a receber menos o a pagar), em reais */
export interface ValoresLinha extends ValoresCentro { situacao: ValoresSituacao }
export interface CategoriaDoCentro extends ValoresLinha { id: string | null; nome: string }

export interface LinhaCentro extends ValoresLinha {
  id: string;
  nome: string;
  ativo: boolean;
  /** O saldo de cada mês, na ordem dos meses */
  saldoMes: number[];
  /** As categorias do centro: primeiro as de receita, a maior antes */
  categorias: CategoriaDoCentro[];
}

export interface MesCentros extends ValoresCentro { mes: string; rotulo: string }

export interface AnaliseCentros {
  linhas: LinhaCentro[];
  total: ValoresCentro;
  situacao: ValoresSituacao;
  meses: MesCentros[];
}

const cent = (n: number) => Math.round(Number(n) * 100);
const reais = (c: number) => c / 100;
const margem = (saldo: number, receitas: number) => (receitas > 0 ? Math.round((saldo / receitas) * 1000) / 10 : null);
const fechar = (r: number, d: number): ValoresCentro => ({ receitas: reais(r), despesas: reais(d), saldo: reais(r - d), margem: margem(r - d, r) });

/** O registro da análise por centros: a categoria pelo nome do plano (ou o texto da conta antiga) */
export type RegistroCentro = Pick<RegistroBase, "situacao"> & { m: Pick<RegistroBase["m"], "tipo" | "dia" | "valor" | "categoriaId" | "categoria" | "centroCustoId"> };

export function montarAnaliseCentros(p: {
  registros: readonly RegistroCentro[];
  centros: readonly ColunaCentro[];
  categorias?: readonly { id: string; nome: string }[];
  meses: readonly string[];
}): AnaliseCentros {
  type Soma = { r: number; d: number; s: ValoresSituacao };
  const zero = (): Soma => ({ r: 0, d: 0, s: semSituacao() });
  const juntar = (x: Soma, { m, situacao }: RegistroCentro) => {
    if (m.tipo === "ENTRADA") x.r += cent(m.valor); else x.d += cent(m.valor);
    somarSituacao(x.s, situacao, m.tipo === "ENTRADA" ? 1 : -1);
  };
  const vale = (x: Soma) => x.r !== 0 || x.d !== 0 || x.s.aberto !== 0 || x.s.vencido !== 0 || x.s.baixado !== 0 || x.s.perda !== 0;
  const valores = (x: Soma): ValoresLinha => ({ ...fechar(x.r, x.d), situacao: situacaoEmReais(x.s) });
  const conhecidos = new Map(p.centros.map((c) => [c.id, c])), nomes = new Map(p.categorias?.map((c) => [c.id, c.nome]));
  const porCodigo = comparadorDeCentros(p.centros);
  const idx = new Map(p.meses.map((m, i) => [m, i]));
  const total = zero(), porMes = p.meses.map(zero);
  const soma = new Map<string, Soma & { mes: Soma[]; categorias: Map<string, Soma & { id: string | null; nome: string }> }>();
  for (const x of p.registros) {
    const { m } = x;
    const id = m.centroCustoId && conhecidos.has(m.centroCustoId) ? m.centroCustoId : SEM_CENTRO_ID;
    const i = idx.get(m.dia.slice(0, 7));
    if (i === undefined) continue;
    const s = soma.get(id) ?? { ...zero(), mes: p.meses.map(zero), categorias: new Map() };
    const nome = (m.categoriaId && nomes.get(m.categoriaId)) || m.categoria || SEM_CATEGORIA;
    const c = s.categorias.get(nome) ?? { ...zero(), id: m.categoriaId ?? null, nome };
    for (const y of [s, s.mes[i], c, total, porMes[i]]) juntar(y, x);
    s.categorias.set(nome, c); soma.set(id, s);
  }
  const linhas: LinhaCentro[] = [...soma].filter(([, s]) => vale(s)).map(([id, s]) => ({
    id, nome: conhecidos.get(id)?.nome ?? SEM_CENTRO_ROTULO, ativo: conhecidos.get(id)?.ativo ?? true, ...valores(s),
    saldoMes: s.mes.map((x) => reais(x.r - x.d)),
    categorias: [...s.categorias.values()].filter(vale).sort((a, b) => Number(!a.r) - Number(!b.r) || b.r - a.r || b.d - a.d || a.nome.localeCompare(b.nome, "pt-BR"))
      .map((c) => ({ id: c.id, nome: c.nome, ...valores(c) })),
  })).sort((a, b) => (a.id === SEM_CENTRO_ID ? 1 : b.id === SEM_CENTRO_ID ? -1 : porCodigo(a.id, b.id) || a.nome.localeCompare(b.nome, "pt-BR")));
  return {
    linhas, total: fechar(total.r, total.d), situacao: situacaoEmReais(total.s),
    meses: p.meses.map((mes, i) => ({ mes, rotulo: rotuloMesMargem(mes), ...fechar(porMes[i].r, porMes[i].d) })),
  };
}

/** As séries do gráfico do saldo mensal: uma por centro (os seis de maior movimento; o resto em "Outros centros"). `todos`: os centros antes do filtro, para a cor de cada um não mudar */
export const seriesCentros = (a: Pick<AnaliseCentros, "linhas">, todos?: readonly string[]): SerieComCor[] =>
  seriesDoGrafico(a.linhas.map((l) => ({ id: l.id, nome: l.nome, valores: l.saldoMes })), "Outros centros", undefined, todos);

/* ───────── A URL ───────── */

export interface ParamsCentros { base?: Base | null; filtros?: Record<string, string | null>; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

export function hrefCentros(p: ParamsCentros = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  if (p.base && p.base !== BASE_CENTROS) q.set("base", p.base);
  for (const [k, v] of Object.entries(p.filtros ?? {})) if (v) q.set(k, v);
  for (const k of ["mes", "de", "ate", "periodo", "ref"] as const) if (p[k]) q.set(k, p[k]!);
  const s = q.toString();
  return `${formato ? API_CENTROS : URL_CENTROS}${s ? `?${s}` : ""}`;
}

export function arquivoCentros(dias: { de: string | null; ate: string | null } | null | undefined, mes: string | null): string {
  const ano = dias?.de && dias?.ate && dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31` ? dias.de.slice(0, 4) : null;
  return `centros-de-custo-${mes ?? ano ?? (dias?.de && dias?.ate ? `${dias.de}-a-${dias.ate}` : "periodo")}`;
}

/* ───────── O Exportar ───────── */

export function tabelaCentros(a: AnaliseCentros, o: { rotuloPeriodo: string; arquivo: string; base: Base; filtros?: readonly string[] }): RelatorioTabela {
  const perda = a.linhas.some((l) => l.situacao.perda !== 0);
  const valores: ColunaTabela[] = [
    ...["Receitas", "Despesas", "Saldo"].map((titulo) => ({ titulo, tipo: "valor" as const })), { titulo: "Margem", tipo: "percentual" },
    ...["Em aberto", "Vencido", "Baixado", ...(perda ? ["Perda"] : [])].map((titulo) => ({ titulo, tipo: "valor" as const })),
  ];
  // Despesas com o sinal de menos, como na tabela da tela: Receitas + Despesas = Saldo, na tela e no arquivo
  const celulas = (v: ValoresLinha) => [v.receitas, v.despesas ? -v.despesas : 0, v.saldo, v.margem, v.situacao.aberto, v.situacao.vencido, v.situacao.baixado, ...(perda ? [v.situacao.perda] : [])];
  const resumo: LinhaTabela[] = a.linhas.flatMap((l): LinhaTabela[] => [
    { celulas: [l.ativo ? l.nome : `${l.nome} (inativo)`, ...celulas(l)] },
    ...l.categorias.map((c): LinhaTabela => ({ celulas: [c.nome, ...celulas(c)], nivel: 1 })),
  ]);
  if (a.linhas.length > 1) resumo.push({ celulas: ["Total", ...celulas({ ...a.total, situacao: a.situacao })], estilo: "total" });
  const mensal: LinhaTabela[] = a.linhas.map((l) => ({ celulas: [l.nome, ...l.saldoMes, l.saldo] }));
  if (a.linhas.length > 1) mensal.push({ celulas: ["Total", ...a.meses.map((m) => m.saldo), a.total.saldo], estilo: "total" });
  return {
    titulo: TITULO_CENTROS,
    filtros: [`Período: ${o.rotuloPeriodo}`, FILTRO_BASE[o.base], ...(o.filtros ?? [])],
    secoes: [
      { titulo: "Por centro de custo", colunas: [{ titulo: "Centro de custo e categoria", largura: 32 }, ...valores], linhas: resumo, vazio: "Nenhum valor no período." },
      {
        titulo: "Saldo mensal", colunas: [{ titulo: "Centro de custo", largura: 28 }, ...a.meses.map((m) => ({ titulo: m.rotulo, tipo: "valor" as const })), { titulo: "Total", tipo: "valor" }],
        linhas: mensal, vazio: "Nenhum valor no período.",
      },
    ],
    arquivo: o.arquivo,
  };
}
