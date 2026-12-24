/**
 * Análise por categorias (docs/fluxo-extrato/proposta.md, Parte 4.3; Conta Azul, linhas 155 a 161): as receitas e as
 * despesas por categoria, com o em aberto, o vencido e o baixado, a parte de cada uma no total e a abertura por centro de
 * custo. Regras PURAS: o servidor (analise-categorias-server) busca só da empresa e passa por aqui; a tela, a planilha e
 * os testes usam as MESMAS funções.
 *
 *  - "Filtrar período por" escolhe a data e o valor (lib/financeiro/analise-base.ts). Sem escolha, a baixa: o que entrou
 *    e saiu no período, os números do Extrato.
 *  - O total de uma categoria é a soma dos centros dela, em centavos.
 *  - Transferência e saldo inicial não entram: não são receita nem despesa.
 */
import { URL_MONTADO } from "@/lib/relatorios/modelos";
import { nomeDaCategoria, SEM_CATEGORIA, type LancamentoMensal } from "@/lib/financeiro/fluxo-mensal";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { semSituacao, situacaoEmReais, somarSituacao, type RegistroBase, type ValoresSituacao } from "@/lib/financeiro/analise-base";
import type { Base } from "@/lib/relatorios/fontes";

export const BASE_ANALISE: Base = "baixa";
export const NOME_SEM_CENTRO_ANALISE = "Sem centro de custo";

/** Um centro de custo dentro da categoria */
export interface ItemCentro { centroId: string | null; nome: string; valor: number; percentual: number; quantidade: number; situacao: ValoresSituacao }

export interface ItemCategoria {
  nome: string;
  /** null = "Sem categoria", texto antigo ou duas categorias com o mesmo nome: a lista filtrada por um id mostraria outro valor */
  categoriaId: string | null;
  valor: number;
  /** A parte no total do lado (receitas ou despesas), em %, com uma casa */
  percentual: number;
  quantidade: number;
  /** O em aberto, o vencido, o baixado e a perda, em reais */
  situacao: ValoresSituacao;
  centros: ItemCentro[];
}

export interface AnaliseCategorias {
  receitas: ItemCategoria[];
  despesas: ItemCategoria[];
  totalReceitas: number;
  totalDespesas: number;
  /** Receitas menos despesas */
  resultado: number;
}

/** O lançamento da análise: `situacao` em centavos, para as colunas */
export type LancamentoAnalise = LancamentoMensal & { centroCustoId?: string | null; situacao?: ValoresSituacao | null };
export const lancamentosDosRegistros = (rs: readonly RegistroBase[]): LancamentoAnalise[] =>
  rs.map((r) => ({ dia: r.m.dia, tipo: r.m.tipo, valor: r.m.valor, categoriaId: r.m.categoriaId, categoria: r.m.categoria, centroCustoId: r.m.centroCustoId, situacao: r.situacao }));
export const situacaoTotal = (itens: readonly { situacao: ValoresSituacao }[]): ValoresSituacao => {
  const c = semSituacao();
  for (const i of itens) { c.aberto += cent(i.situacao.aberto); c.vencido += cent(i.situacao.vencido); c.baixado += cent(i.situacao.baixado); c.perda += cent(i.situacao.perda); }
  return situacaoEmReais(c);
};

const cent = (n: number) => Math.round(n * 100);
const reais = (c: number) => c / 100;

const porValor = (sem: string) => (a: { nome: string; valor: number }, b: { nome: string; valor: number }) =>
  // A maior primeiro; empate, pelo nome; a "Sem…" no fim do empate
  b.valor - a.valor || (a.nome === sem ? 1 : b.nome === sem ? -1 : a.nome.localeCompare(b.nome, "pt-BR"));

function agrupar(lista: LancamentoAnalise[], categorias: readonly CategoriaFinanceiraOpcao[], centros: ReadonlyMap<string, string>): { itens: ItemCategoria[]; total: number } {
  type Soma = { c: number; quantidade: number; s: ValoresSituacao };
  const zero = (): Soma => ({ c: 0, quantidade: 0, s: semSituacao() });
  const juntar = (x: Soma, l: LancamentoAnalise) => { const v = cent(l.valor); x.c += v; if (v) x.quantidade += 1; somarSituacao(x.s, l.situacao); };
  const vale = (x: Soma) => x.c !== 0 || x.s.aberto !== 0 || x.s.baixado !== 0 || x.s.perda !== 0;
  const mapa = new Map<string, Soma & { ids: Set<string | null>; centros: Map<string, Soma> }>();
  for (const l of lista) {
    const nome = nomeDaCategoria(l, categorias);
    const g = mapa.get(nome) ?? { ...zero(), ids: new Set<string | null>(), centros: new Map<string, Soma>() };
    const id = l.centroCustoId && centros.has(l.centroCustoId) ? l.centroCustoId : "";
    const x = g.centros.get(id) ?? zero();
    juntar(g, l); juntar(x, l);
    g.ids.add(l.categoriaId ?? null);
    g.centros.set(id, x); mapa.set(nome, g);
  }
  const total = [...mapa.values()].reduce((s, i) => s + i.c, 0);
  const linha = (nome: string, x: Soma) => ({ nome, valor: reais(x.c), quantidade: x.quantidade, percentual: total ? Math.round((x.c / total) * 1000) / 10 : 0, situacao: situacaoEmReais(x.s) });
  const itens = [...mapa].filter(([, g]) => vale(g)).map(([nome, g]) => ({
    ...linha(nome, g), categoriaId: nome !== SEM_CATEGORIA && g.ids.size === 1 ? [...g.ids][0] : null,
    centros: [...g.centros].filter(([, x]) => vale(x)).map(([id, x]) => ({ ...linha(id ? centros.get(id)! : NOME_SEM_CENTRO_ANALISE, x), centroId: id || null })).sort(porValor(NOME_SEM_CENTRO_ANALISE)),
  })).sort(porValor(SEM_CATEGORIA));
  return { itens, total: reais(total) };
}

export function montarAnalise(lancamentos: LancamentoAnalise[], categorias: readonly CategoriaFinanceiraOpcao[], centros: readonly { id: string; nome: string }[] = []): AnaliseCategorias {
  const nomes = new Map(centros.map((c) => [c.id, c.nome]));
  const r = agrupar(lancamentos.filter((l) => l.tipo === "ENTRADA"), categorias, nomes);
  const d = agrupar(lancamentos.filter((l) => l.tipo === "SAIDA"), categorias, nomes);
  return { receitas: r.itens, despesas: d.itens, totalReceitas: r.total, totalDespesas: d.total, resultado: reais(cent(r.total) - cent(d.total)) };
}

/** O endereço da análise, com o período, as contas (a pílula Conta) e a data */
export function hrefAnalise(q: { mes?: string; de?: string; ate?: string; contas?: string | null; base?: Base }) {
  const p = new URLSearchParams();
  if (q.de || q.ate) { if (q.de) p.set("de", q.de); if (q.ate) p.set("ate", q.ate); } else if (q.mes) p.set("mes", q.mes);
  if (q.contas) p.set("contas", q.contas);
  if (q.base && q.base !== BASE_ANALISE) p.set("base", q.base);
  const s = p.toString();
  return `/financeiro/fluxo-caixa/categorias${s ? `?${s}` : ""}`;
}

/**
 * A categoria na lista de onde o valor veio: pela baixa, o Extrato só com o realizado; pelo vencimento, o
 * relatório de contas a pagar e a receber. "Sem categoria" e a competência não têm lista com o mesmo recorte: não viram link.
 */
export function hrefDaCategoria(item: Pick<ItemCategoria, "categoriaId">, tipo: "ENTRADA" | "SAIDA", q: { de: string; ate: string; base: Base; conta?: string | null }) {
  if (!item.categoriaId || q.base === "competencia") return null;
  if (q.base === "vencimento") {
    // A lista das contas com o em aberto e o baixado de cada uma: as mesmas parcelas desta base, com a parte do rateio
    const p = new URLSearchParams({ modelo: "livre-lancamentos", de: q.de, ate: q.ate, f_lado: tipo === "ENTRADA" ? "receber" : "pagar", f_categoria: item.categoriaId });
    if (q.conta) p.set("f_conta", q.conta);
    return `${URL_MONTADO}?${p}`;
  }
  const p = new URLSearchParams({ de: q.de, ate: q.ate, categoria: item.categoriaId });
  if (q.conta) p.set("contas", q.conta);
  p.set("card", tipo === "ENTRADA" ? "RECEITAS_REALIZADAS" : "DESPESAS_REALIZADAS");
  return `/financeiro/extrato?${p}`;
}
