/**
 * Análise por categorias (docs/fluxo-extrato/proposta.md, Parte 4.3; PR F7): o relatório avançado do fluxo de caixa.
 * O print do Conta Azul não veio; esta é a versão do rascunho, no padrão dele: o período, as contas e Previsto ou
 * Realizado; as receitas e as despesas por categoria, com o valor, a parte de cada uma no total e o resultado.
 * Regras PURAS: o servidor (fluxo-caixa-server) busca só da empresa e passa por aqui; a tela, a planilha e os testes
 * usam as MESMAS funções.
 *
 *  - Realizado: as receitas e despesas realizadas do extrato no período (a mesma lista do diário e do mensal).
 *  - Previsto: as contas pelo vencimento e pelo valor (a mesma regra do mensal).
 *  - Transferência e saldo inicial não entram: não são receita nem despesa.
 */
import { nomeDaCategoria, SEM_CATEGORIA, type LancamentoMensal } from "@/lib/financeiro/fluxo-mensal";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

export const LADOS_ANALISE = ["realizado", "previsto"] as const;
export type LadoAnalise = (typeof LADOS_ANALISE)[number];
export const ROTULO_LADO: Record<LadoAnalise, string> = { realizado: "Realizado", previsto: "Previsto" };
export const lerLado = (v: string | undefined): LadoAnalise => (v === "previsto" ? "previsto" : "realizado");

export interface ItemCategoria {
  nome: string;
  /** null = "Sem categoria" ou categoria antiga só em texto (não filtra o extrato) */
  categoriaId: string | null;
  valor: number;
  /** A parte no total do lado (receitas ou despesas), em %, com uma casa */
  percentual: number;
  quantidade: number;
}

export interface AnaliseCategorias {
  receitas: ItemCategoria[];
  despesas: ItemCategoria[];
  totalReceitas: number;
  totalDespesas: number;
  /** Receitas menos despesas */
  resultado: number;
}

const cent = (n: number) => Math.round(n * 100);
const reais = (c: number) => c / 100;

function agrupar(lista: LancamentoMensal[], categorias: readonly CategoriaFinanceiraOpcao[]): { itens: ItemCategoria[]; total: number } {
  const mapa = new Map<string, { nome: string; categoriaId: string | null; c: number; quantidade: number }>();
  for (const l of lista) {
    const nome = nomeDaCategoria(l, categorias);
    const id = nome === SEM_CATEGORIA ? null : categorias.find((c) => c.nome === nome)?.id ?? null;
    const atual = mapa.get(nome) ?? { nome, categoriaId: id, c: 0, quantidade: 0 };
    atual.c += cent(l.valor);
    atual.quantidade += 1;
    mapa.set(nome, atual);
  }
  const total = [...mapa.values()].reduce((s, i) => s + i.c, 0);
  const itens = [...mapa.values()]
    .map((i) => ({ nome: i.nome, categoriaId: i.categoriaId, valor: reais(i.c), quantidade: i.quantidade, percentual: total ? Math.round((i.c / total) * 1000) / 10 : 0 }))
    // A maior primeiro; empate, pelo nome; "Sem categoria" no fim do empate
    .sort((a, b) => b.valor - a.valor || (a.nome === SEM_CATEGORIA ? 1 : b.nome === SEM_CATEGORIA ? -1 : a.nome.localeCompare(b.nome, "pt-BR")));
  return { itens, total: reais(total) };
}

export function montarAnalise(lancamentos: LancamentoMensal[], categorias: readonly CategoriaFinanceiraOpcao[]): AnaliseCategorias {
  const r = agrupar(lancamentos.filter((l) => l.tipo === "ENTRADA"), categorias);
  const d = agrupar(lancamentos.filter((l) => l.tipo === "SAIDA"), categorias);
  return { receitas: r.itens, despesas: d.itens, totalReceitas: r.total, totalDespesas: d.total, resultado: reais(cent(r.total) - cent(d.total)) };
}

/** O endereço da análise, com o período, as contas e o lado */
export function hrefAnalise(q: { mes?: string; de?: string; ate?: string; contas?: string | null; lado?: LadoAnalise }) {
  const p = new URLSearchParams();
  if (q.de || q.ate) { if (q.de) p.set("de", q.de); if (q.ate) p.set("ate", q.ate); } else if (q.mes) p.set("mes", q.mes);
  if (q.contas) p.set("contas", q.contas);
  if (q.lado === "previsto") p.set("lado", "previsto");
  const s = p.toString();
  return `/financeiro/fluxo-caixa/categorias${s ? `?${s}` : ""}`;
}

/**
 * A categoria no extrato: o mesmo período e as mesmas contas, filtrado na categoria e no lado (receita ou despesa;
 * no realizado, só o realizado). "Sem categoria" não tem filtro no extrato: não vira link.
 */
export function hrefCategoriaNoExtrato(item: Pick<ItemCategoria, "categoriaId">, tipo: "ENTRADA" | "SAIDA", q: { de: string; ate: string; contas?: string | null; lado: LadoAnalise }) {
  if (!item.categoriaId) return null;
  const p = new URLSearchParams({ de: q.de, ate: q.ate, categoria: item.categoriaId });
  if (q.contas) p.set("contas", q.contas);
  if (q.lado === "realizado") p.set("card", tipo === "ENTRADA" ? "RECEITAS_REALIZADAS" : "DESPESAS_REALIZADAS");
  return `/financeiro/extrato?${p}`;
}
