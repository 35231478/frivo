/**
 * LANÇAMENTOS POR CATEGORIA E CENTRO DE CUSTO (Relatórios › Análise financeira; referência do Conta Azul, 22/12): cada
 * lançamento que forma a Análise por centros de custo, já dividido pelo rateio da conta, com a categoria e o centro de
 * cada parte. São os MESMOS movimentos (movimentosPorCentro): a soma por centro é o saldo da Análise e da DRE por centro
 * de custo (há teste que confere).
 *  - A conta com rateio vira uma linha por categoria e centro, com o valor da parte e o valor inteiro da conta ao lado.
 *  - As retenções na fonte da fatura entram como na DRE: a receita bruta e cada imposto retido, nos centros da conta.
 * Regras PURAS: o servidor em centros-lancamentos-server.ts; a tela, o Exportar e os testes usam as mesmas.
 */
import type { MovimentoDre } from "@/lib/financeiro/dre";
import type { ColunaTabela, FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { API_CENTROS, URL_CENTROS } from "@/lib/financeiro/centros-analise";

export const TITULO_LANCAMENTOS_CENTROS = "Lançamentos por categoria e centro de custo";
export const SUB_LANCAMENTOS_CENTROS = "Cada lançamento do período com a categoria e o centro de custo, dividido pelo rateio da conta.";
export const AJUDA_LANCAMENTOS_CENTROS =
  "Os lançamentos da Análise por centros de custo, pela competência. A conta com rateio vira uma linha por categoria e centro, com o valor da parte; ao lado, o valor inteiro da conta.";

/** O que entra em cada movimento para virar uma linha da lista */
export interface OrigemLancamento {
  lista: "receber" | "pagar";
  contaId: string;
  numero: string;
  descricao: string;
  nome: string;
  href: string;
  /** O valor do movimento antes do rateio */
  valorConta: number;
}
export type MovimentoComOrigem = MovimentoDre & { origem?: OrigemLancamento };
/** A origem de uma linha do extrato (a Visão de caixa e o realizado do Fluxo de caixa) */
export const origemDaLinhaDoExtrato = (l: { tipo: string; contaId: string; numero: string; descricao: string; nome: string; href: string; valor: number }): OrigemLancamento => ({
  lista: l.tipo === "ENTRADA" ? "receber" : "pagar", contaId: l.contaId, numero: l.numero, descricao: l.descricao, nome: l.nome, href: l.href, valorConta: l.valor,
});

export const TIPOS_LANCAMENTO = ["receitas", "despesas"] as const;
export type TipoLancamento = (typeof TIPOS_LANCAMENTO)[number];
export const tipoLancamentoDaUrl = (v: string | null | undefined): TipoLancamento | null =>
  v === "receitas" || v === "despesas" ? v : null;
/** O filtro do centro aceita "sem" (o que não tem centro) */
export const SEM_CENTRO = "sem";
export const NOME_SEM_CENTRO = "Sem centro de custo";
export const NOME_SEM_CATEGORIA = "Sem categoria";

export interface LinhaLancamentoCentro {
  chave: string;
  dia: string;
  tipo: "ENTRADA" | "SAIDA";
  numero: string;
  descricao: string;
  nome: string;
  href: string | null;
  categoriaId: string | null;
  categoria: string;
  centroId: string | null;
  centro: string;
  /** Sempre positivo; a despesa sai com sinal na tela */
  valor: number;
  valorConta: number;
  rateado: boolean;
}

export interface GrupoLancamentos { centroId: string | null; centro: string; categoriaId: string | null; categoria: string; lancamentos: number; receitas: number; despesas: number; saldo: number }
export interface TotalLancamentos { lancamentos: number; rateados: number; receitas: number; despesas: number; saldo: number }

export interface LancamentosCentros {
  linhas: LinhaLancamentoCentro[];
  grupos: GrupoLancamentos[];
  total: TotalLancamentos;
  filtros: { centro: { id: string; nome: string } | null; categoria: { id: string; nome: string } | null; tipo: TipoLancamento | null };
  /** As opções dos filtros: os centros e as categorias com lançamento no período */
  centros: { id: string; nome: string }[];
  categorias: { id: string; nome: string }[];
}

const cent = (n: number) => Math.round(Number(n) * 100);
/** O filtro da categoria aceita "__sem__" (o que não tem categoria) */
export const SEM_CATEGORIA = "__sem__";
const SEM_CAT = SEM_CATEGORIA;

export function montarLancamentosCentros(p: {
  movimentos: readonly MovimentoComOrigem[];
  categorias: readonly { id: string; nome: string }[];
  centros: readonly { id: string; nome: string }[];
  centro?: string | null;
  categoria?: string | null;
  tipo?: string | null;
}): LancamentosCentros {
  const nomeCat = new Map(p.categorias.map((c) => [c.id, c.nome]));
  const nomeCentro = new Map(p.centros.map((c) => [c.id, c.nome]));
  const todas: LinhaLancamentoCentro[] = p.movimentos.filter((m) => cent(m.valor) !== 0).map((m, i) => {
    const o = m.origem;
    const centroId = m.centroCustoId && nomeCentro.has(m.centroCustoId) ? m.centroCustoId : null;
    return {
      chave: `${o?.lista ?? "x"}-${o?.contaId ?? i}-${i}`, dia: m.dia, tipo: m.tipo,
      numero: o?.numero ?? "", descricao: o?.descricao ?? "", nome: o?.nome ?? "", href: o?.href || null,
      categoriaId: m.categoriaId ?? null, categoria: (m.categoriaId && nomeCat.get(m.categoriaId)) || NOME_SEM_CATEGORIA,
      centroId, centro: centroId ? nomeCentro.get(centroId)! : NOME_SEM_CENTRO,
      valor: cent(m.valor) / 100, valorConta: cent(o?.valorConta ?? m.valor) / 100, rateado: !!o && cent(o.valorConta) !== cent(m.valor),
    };
  });

  // As opções: os centros com lançamento (Sem centro no fim); as categorias, dentro do centro escolhido
  const centrosOp = [...new Map(todas.filter((l) => l.centroId).map((l) => [l.centroId!, l.centro])).entries()]
    .map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  if (todas.some((l) => !l.centroId)) centrosOp.push({ id: SEM_CENTRO, nome: NOME_SEM_CENTRO });
  const centro = centrosOp.find((c) => c.id === p.centro) ?? null;
  const doCentro = centro ? todas.filter((l) => (centro.id === SEM_CENTRO ? !l.centroId : l.centroId === centro.id)) : todas;
  const categoriasOp = [...new Map(doCentro.map((l) => [l.categoriaId ?? SEM_CAT, l.categoria])).entries()]
    .map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const categoria = categoriasOp.find((c) => c.id === p.categoria) ?? null;
  const tipo = tipoLancamentoDaUrl(p.tipo);

  const linhas = doCentro
    .filter((l) => !categoria || (l.categoriaId ?? SEM_CAT) === categoria.id)
    .filter((l) => !tipo || (tipo === "receitas") === (l.tipo === "ENTRADA"))
    .sort((a, b) => Number(!a.centroId) - Number(!b.centroId) || a.centro.localeCompare(b.centro, "pt-BR")
      || a.categoria.localeCompare(b.categoria, "pt-BR") || a.dia.localeCompare(b.dia) || a.descricao.localeCompare(b.descricao, "pt-BR") || b.valor - a.valor);

  const g = new Map<string, GrupoLancamentos & { r: number; d: number }>();
  let r = 0, d = 0;
  for (const l of linhas) {
    const k = `${l.centroId ?? ""}|${l.categoriaId ?? ""}`;
    const x = g.get(k) ?? { centroId: l.centroId, centro: l.centro, categoriaId: l.categoriaId, categoria: l.categoria, lancamentos: 0, receitas: 0, despesas: 0, saldo: 0, r: 0, d: 0 };
    x.lancamentos += 1;
    if (l.tipo === "ENTRADA") { x.r += cent(l.valor); r += cent(l.valor); } else { x.d += cent(l.valor); d += cent(l.valor); }
    g.set(k, x);
  }
  const grupos = [...g.values()].map(({ r: gr, d: gd, ...x }) => ({ ...x, receitas: gr / 100, despesas: gd / 100, saldo: (gr - gd) / 100 }));
  return {
    linhas, grupos,
    total: { lancamentos: linhas.length, rateados: linhas.filter((l) => l.rateado).length, receitas: r / 100, despesas: d / 100, saldo: (r - d) / 100 },
    filtros: { centro, categoria, tipo }, centros: centrosOp, categorias: categoriasOp,
  };
}

/* ───────── A URL ───────── */

export interface ParamsLancamentosCentros {
  centro?: string | null; categoria?: string | null; tipo?: string | null; pagina?: string | null;
  mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null;
}

/** A tela (a Análise com ?visao=lancamentos) ou o Exportar */
export function hrefLancamentosCentros(p: ParamsLancamentosCentros = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  q.set("visao", "lancamentos");
  for (const k of ["centro", "categoria", "tipo", "mes", "de", "ate", "periodo", "ref"] as const) if (p[k]) q.set(k, p[k]!);
  if (!formato && p.pagina && p.pagina !== "1") q.set("pagina", p.pagina);
  return `${formato ? API_CENTROS : URL_CENTROS}?${q.toString()}`;
}

export function arquivoLancamentosCentros(dias: { de: string | null; ate: string | null } | null | undefined, mes: string | null): string {
  const ano = dias?.de && dias?.ate && dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31` ? dias.de.slice(0, 4) : null;
  return `lancamentos-por-centro-de-custo-${mes ?? ano ?? (dias?.de && dias?.ate ? `${dias.de}-a-${dias.ate}` : "periodo")}`;
}

export const dataBrLancamento = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
export const ROTULO_TIPO_LANCAMENTO: Record<TipoLancamento, string> = { receitas: "Só receitas", despesas: "Só despesas" };

/* ───────── O Exportar ───────── */

export function tabelaLancamentosCentros(a: LancamentosCentros, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  const valores: ColunaTabela[] = [{ titulo: "Receitas", tipo: "valor" }, { titulo: "Despesas", tipo: "valor" }, { titulo: "Saldo", tipo: "valor" }];
  const resumo: LinhaTabela[] = a.grupos.map((x) => ({ celulas: [x.centro, x.categoria, x.lancamentos, x.receitas, x.despesas ? -x.despesas : 0, x.saldo] }));
  if (a.grupos.length > 1) resumo.push({ celulas: ["Total", null, a.total.lancamentos, a.total.receitas, a.total.despesas ? -a.total.despesas : 0, a.total.saldo], estilo: "total" });
  const lista: LinhaTabela[] = a.linhas.map((l) => ({
    celulas: [l.centro, l.categoria, dataBrLancamento(l.dia), l.descricao, l.nome, l.rateado ? l.valorConta : null, l.tipo === "ENTRADA" ? l.valor : -l.valor],
  }));
  if (a.linhas.length) lista.push({ celulas: [`Total (${a.total.lancamentos})`, null, null, null, null, null, a.total.saldo], estilo: "total" });
  return {
    titulo: TITULO_LANCAMENTOS_CENTROS,
    filtros: [
      `Período: ${o.rotuloPeriodo}`, "Pela competência, com o rateio das contas",
      ...(a.filtros.centro ? [`Centro de custo: ${a.filtros.centro.nome}`] : []), ...(a.filtros.categoria ? [`Categoria: ${a.filtros.categoria.nome}`] : []),
      ...(a.filtros.tipo ? [ROTULO_TIPO_LANCAMENTO[a.filtros.tipo]] : []),
    ],
    secoes: [
      {
        titulo: "Por centro e categoria",
        colunas: [{ titulo: "Centro de custo", largura: 26 }, { titulo: "Categoria", largura: 30 }, { titulo: "Lançamentos", tipo: "numero" }, ...valores],
        linhas: resumo, vazio: "Nenhum lançamento no período.",
      },
      {
        titulo: "Lançamentos",
        colunas: [
          { titulo: "Centro de custo", largura: 22 }, { titulo: "Categoria", largura: 24 }, { titulo: "Competência", largura: 11 }, { titulo: "Descrição", largura: 30 },
          { titulo: "Cliente ou fornecedor", largura: 24 }, { titulo: "Valor da conta", tipo: "valor" }, { titulo: "Valor", tipo: "valor" },
        ],
        linhas: lista, vazio: "Nenhum lançamento no período.",
      },
    ],
    arquivo: o.arquivo,
  };
}
