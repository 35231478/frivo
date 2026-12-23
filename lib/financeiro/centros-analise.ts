/**
 * ANÁLISE POR CENTROS DE CUSTO (Relatórios › Análise financeira; Frente E, item 5): as receitas, as despesas e o saldo
 * de cada centro de custo no período, o saldo de cada um mês a mês e o gráfico do saldo mensal.
 *
 * - Os valores são os da DRE por centro de custo (lib/financeiro/dre-centros.ts): a competência das contas e as
 *   retenções na fonte das faturas, cada conta dividida pelo rateio dela. Receitas = as entradas; despesas = as saídas
 *   (custos, despesas e as deduções, como as retenções); saldo = receitas − despesas, que é o resultado líquido do
 *   centro na DRE por centro de custo (há teste que confere).
 * - O que não tem centro fica em "Sem centro de custo", no fim. Os centros inativos com valor no período entram (a
 *   obra encerrada ainda tem o resultado dela).
 * Regras PURAS: o servidor (centros-analise-server) busca só da empresa; a tela, o Exportar e os testes usam as mesmas.
 */
import type { MovimentoDre } from "@/lib/financeiro/dre";
import { SEM_CENTRO_ID, SEM_CENTRO_ROTULO, type ColunaCentro } from "@/lib/financeiro/dre-centros";
import { rotuloMesMargem } from "@/lib/financeiro/margem";
import { seriesDoGrafico, type SerieComCor } from "@/lib/relatorios/grafico-mensal";
import type { ColunaTabela, FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_CENTROS = "Análise por centros de custo";
export const SUB_CENTROS = "As receitas, as despesas e o saldo de cada centro de custo no período, e o saldo de cada um mês a mês.";
export const URL_CENTROS = "/financeiro/relatorios/analise-centros";
export const API_CENTROS = "/api/financeiro/relatorios/analise-centros";
export const AJUDA_CENTROS = "Os valores da DRE por centro de custo: as contas pela competência e as retenções na fonte das faturas, com a conta dividida pelo rateio dela. Receitas são as entradas; despesas, as saídas (custos, despesas e deduções). O saldo é o resultado do centro.";

export interface ValoresCentro { receitas: number; despesas: number; saldo: number; margem: number | null }

export interface LinhaCentro extends ValoresCentro {
  id: string;
  nome: string;
  ativo: boolean;
  /** O saldo de cada mês, na ordem dos meses */
  saldoMes: number[];
}

export interface MesCentros extends ValoresCentro { mes: string; rotulo: string }

export interface AnaliseCentros {
  linhas: LinhaCentro[];
  total: ValoresCentro;
  meses: MesCentros[];
  /** O centro escolhido no filtro (a tela mostra só ele) */
  centro: { id: string; nome: string } | null;
  /** Os centros que o filtro oferece: os que têm valor no período */
  opcoes: { id: string; nome: string }[];
}

const cent = (n: number) => Math.round(Number(n) * 100);
const reais = (c: number) => c / 100;
const margem = (saldo: number, receitas: number) => (receitas > 0 ? Math.round((saldo / receitas) * 1000) / 10 : null);
const fechar = (r: number, d: number): ValoresCentro => ({ receitas: reais(r), despesas: reais(d), saldo: reais(r - d), margem: margem(r - d, r) });

export function montarAnaliseCentros(p: {
  movimentos: readonly MovimentoDre[];
  centros: readonly ColunaCentro[];
  meses: readonly string[];
  centro?: string | null;
}): AnaliseCentros {
  const conhecidos = new Map(p.centros.map((c) => [c.id, c]));
  const idx = new Map(p.meses.map((m, i) => [m, i]));
  const soma = new Map<string, { r: number; d: number; mes: { r: number; d: number }[] }>();
  for (const m of p.movimentos) {
    const id = m.centroCustoId && conhecidos.has(m.centroCustoId) ? m.centroCustoId : SEM_CENTRO_ID;
    const i = idx.get(m.dia.slice(0, 7));
    if (i === undefined) continue;
    const s = soma.get(id) ?? { r: 0, d: 0, mes: p.meses.map(() => ({ r: 0, d: 0 })) };
    const v = cent(m.valor);
    if (m.tipo === "ENTRADA") { s.r += v; s.mes[i].r += v; } else { s.d += v; s.mes[i].d += v; }
    soma.set(id, s);
  }
  const todas: LinhaCentro[] = [...soma.entries()]
    .filter(([, s]) => s.r || s.d)
    .map(([id, s]) => {
      const c = conhecidos.get(id);
      return {
        id, nome: c?.nome ?? SEM_CENTRO_ROTULO, ativo: c?.ativo ?? true, ...fechar(s.r, s.d),
        saldoMes: s.mes.map((x) => reais(x.r - x.d)),
      };
    })
    .sort((a, b) => (a.id === SEM_CENTRO_ID ? 1 : b.id === SEM_CENTRO_ID ? -1 : a.nome.localeCompare(b.nome, "pt-BR")));
  const opcoes = todas.map((l) => ({ id: l.id, nome: l.nome }));
  const escolhido = p.centro ? todas.find((l) => l.id === p.centro) ?? null : null;
  const linhas = escolhido ? [escolhido] : todas;
  const doMes = (i: number) => linhas.reduce((t, l) => {
    const s = soma.get(l.id)!.mes[i];
    return { r: t.r + s.r, d: t.d + s.d };
  }, { r: 0, d: 0 });
  const totalR = linhas.reduce((t, l) => t + soma.get(l.id)!.r, 0);
  const totalD = linhas.reduce((t, l) => t + soma.get(l.id)!.d, 0);
  return {
    linhas,
    total: fechar(totalR, totalD),
    meses: p.meses.map((mes, i) => { const s = doMes(i); return { mes, rotulo: rotuloMesMargem(mes), ...fechar(s.r, s.d) }; }),
    centro: escolhido ? { id: escolhido.id, nome: escolhido.nome } : null,
    opcoes,
  };
}

/** As séries do gráfico do saldo mensal: uma por centro (os seis de maior movimento; o resto em "Outros centros") */
export const seriesCentros = (a: AnaliseCentros): SerieComCor[] =>
  seriesDoGrafico(a.linhas.map((l) => ({ id: l.id, nome: l.nome, valores: l.saldoMes })), "Outros centros", undefined, a.opcoes.map((o) => o.id));

/* ───────── A URL ───────── */

export interface ParamsCentros { centro?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

export function hrefCentros(p: ParamsCentros = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["centro", "mes", "de", "ate", "periodo", "ref"] as const) if (p[k]) q.set(k, p[k]!);
  const s = q.toString();
  return `${formato ? API_CENTROS : URL_CENTROS}${s ? `?${s}` : ""}`;
}

export function arquivoCentros(dias: { de: string | null; ate: string | null } | null | undefined, mes: string | null): string {
  const ano = dias?.de && dias?.ate && dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31` ? dias.de.slice(0, 4) : null;
  return `centros-de-custo-${mes ?? ano ?? (dias?.de && dias?.ate ? `${dias.de}-a-${dias.ate}` : "periodo")}`;
}

/* ───────── O Exportar ───────── */

export function tabelaCentros(a: AnaliseCentros, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  const valores: ColunaTabela[] = [
    { titulo: "Receitas", tipo: "valor" }, { titulo: "Despesas", tipo: "valor" }, { titulo: "Saldo", tipo: "valor" }, { titulo: "Margem", tipo: "percentual" },
  ];
  // Despesas com o sinal de menos, como na tabela da tela: Receitas + Despesas = Saldo, na tela e no arquivo
  const celulas = (v: ValoresCentro) => [v.receitas, v.despesas ? -v.despesas : 0, v.saldo, v.margem];
  const resumo: LinhaTabela[] = a.linhas.map((l) => ({ celulas: [l.ativo ? l.nome : `${l.nome} (inativo)`, ...celulas(l)] }));
  if (a.linhas.length > 1) resumo.push({ celulas: ["Total", ...celulas(a.total)], estilo: "total" });
  const mensal: LinhaTabela[] = a.linhas.map((l) => ({ celulas: [l.nome, ...l.saldoMes, l.saldo] }));
  if (a.linhas.length > 1) mensal.push({ celulas: ["Total", ...a.meses.map((m) => m.saldo), a.total.saldo], estilo: "total" });
  return {
    titulo: TITULO_CENTROS,
    filtros: [`Período: ${o.rotuloPeriodo}`, "Pela competência, com o rateio das contas", ...(a.centro ? [`Centro de custo: ${a.centro.nome}`] : [])],
    secoes: [
      { titulo: "Por centro de custo", colunas: [{ titulo: "Centro de custo", largura: 32 }, ...valores], linhas: resumo, vazio: "Nenhum valor no período." },
      {
        titulo: "Saldo mensal", colunas: [{ titulo: "Centro de custo", largura: 28 }, ...a.meses.map((m) => ({ titulo: m.rotulo, tipo: "valor" as const })), { titulo: "Total", tipo: "valor" }],
        linhas: mensal, vazio: "Nenhum valor no período.",
      },
    ],
    arquivo: o.arquivo,
  };
}
