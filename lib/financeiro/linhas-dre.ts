/**
 * DRE CONFIGURÁVEL (Relatórios, item 3; Edione, 21/12): cada empresa liga a categoria, ou o grupo inteiro do plano, a
 * uma linha da DRE. Regras PURAS da tela DRE › Linhas da DRE: o plano em grupos e categorias, a linha automática de
 * cada um (o que vale sem escolha) e o que mudou para gravar. Quem vale na DRE: lib/financeiro/dre.ts › secaoDaCategoria.
 */
import { z } from "zod";
import { ROTULO_SECAO_DRE, SECOES_DRE, ehSecaoDre, secaoDoGrupo, type SecaoDre } from "@/lib/financeiro/dre";
import { compararCodigo } from "@/lib/financeiro/plano-categorias";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

export const TITULO_LINHAS_DRE = "Linhas da DRE";
export const API_LINHAS_DRE = "/api/categorias-financeiras/linhas-dre";

/** O rótulo da linha no seletor, sem o sinal ("03 Custos dos serviços e das vendas") */
export const rotuloLinha = (s: SecaoDre) => ROTULO_SECAO_DRE[s].replace(/\s*\([+−=]\)\s*/, " ");
export const OPCOES_LINHA_DRE = SECOES_DRE.map((s) => ({ valor: s, rotulo: rotuloLinha(s) }));

export interface ItemLinhaDre {
  id: string;
  nome: string;
  codigo: string | null;
  ativo: boolean;
  /** A linha escolhida (null = automático) */
  linhaDre: SecaoDre | null;
  /** O que vale sem escolha: o código do grupo (grupo), ou a linha do grupo (categoria); null = pelo lado do lançamento */
  automatica: SecaoDre | null;
}
export interface GrupoLinhaDre extends ItemLinhaDre { categorias: ItemLinhaDre[] }
export interface LadoLinhaDre { tipo: "RECEITA" | "DESPESA" | "A_CLASSIFICAR"; rotulo: string; grupos: GrupoLinhaDre[]; soltas: ItemLinhaDre[] }

const ROTULO_LADO = { RECEITA: "Receitas", DESPESA: "Despesas", A_CLASSIFICAR: "A classificar" } as const;
const ladoDoTipo = (t: string | null | undefined) => (t === "RECEITA" ? "ENTRADA" : t === "DESPESA" ? "SAIDA" : null);

/** A linha que vale para um item, com a escolha do rascunho: a dele, senão a automática */
export const linhaQueVale = (i: Pick<ItemLinhaDre, "linhaDre" | "automatica">, escolha?: SecaoDre | null) =>
  (escolha !== undefined ? escolha : i.linhaDre) ?? i.automatica;

/**
 * O plano para a tela: Receitas, Despesas e A classificar; em cada lado os grupos pelo código, com as categorias pelo
 * nome, e as categorias sem grupo no fim. `rascunho` (id → linha) muda a automática das categorias de um grupo
 * alterado, como vai ficar ao gravar.
 */
export function planoDasLinhas(categorias: readonly CategoriaFinanceiraOpcao[], rascunho: ReadonlyMap<string, SecaoDre | null> = new Map()): LadoLinhaDre[] {
  const linha = (c: CategoriaFinanceiraOpcao): SecaoDre | null => (rascunho.has(c.id) ? rascunho.get(c.id)! : ehSecaoDre(c.linhaDre) ? c.linhaDre : null);
  const nomeOrd = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");
  const grupos = categorias.filter((c) => c.grupo);
  const filhas = new Map<string, CategoriaFinanceiraOpcao[]>();
  const soltas: CategoriaFinanceiraOpcao[] = [];
  const idsGrupo = new Set(grupos.map((g) => g.id));
  for (const c of categorias) {
    if (c.grupo) continue;
    if (c.grupoId && idsGrupo.has(c.grupoId)) filhas.set(c.grupoId, [...(filhas.get(c.grupoId) ?? []), c]);
    else soltas.push(c);
  }
  const item = (c: CategoriaFinanceiraOpcao, automatica: SecaoDre | null): ItemLinhaDre =>
    ({ id: c.id, nome: c.nome, codigo: c.codigo ?? null, ativo: c.ativo, linhaDre: ehSecaoDre(c.linhaDre) ? c.linhaDre : null, automatica });
  const tipoDe = (t: string | null | undefined): LadoLinhaDre["tipo"] => (t === "RECEITA" || t === "DESPESA" ? t : "A_CLASSIFICAR");
  return (["RECEITA", "DESPESA", "A_CLASSIFICAR"] as const).map((tipo) => {
    const lado = tipo === "A_CLASSIFICAR" ? null : tipo === "RECEITA" ? "ENTRADA" : "SAIDA";
    const gs: GrupoLinhaDre[] = grupos.filter((g) => tipoDe(g.tipo) === tipo)
      .sort((a, b) => compararCodigo(a.codigo ?? null, b.codigo ?? null) || nomeOrd(a, b))
      .map((g) => {
        // O grupo sem código e sem lado (a classificar) depende do lançamento
        const autoGrupo = g.codigo?.trim() || lado ? secaoDoGrupo(g.codigo, lado ?? "ENTRADA") : null;
        const doGrupo = linha(g) ?? autoGrupo;
        return { ...item(g, autoGrupo), categorias: (filhas.get(g.id) ?? []).sort(nomeOrd).map((c) => item(c, doGrupo)) };
      });
    const ss = soltas.filter((c) => tipoDe(c.tipo) === tipo).sort(nomeOrd).map((c) => {
      const l = ladoDoTipo(c.tipo);
      return item(c, l ? secaoDoGrupo(null, l) : null);
    });
    return { tipo, rotulo: ROTULO_LADO[tipo], grupos: gs, soltas: ss };
  }).filter((l) => l.grupos.length || l.soltas.length);
}

/** O que mudou no rascunho em relação ao gravado (o que vai para a rota) */
export function alteracoes(categorias: readonly CategoriaFinanceiraOpcao[], rascunho: ReadonlyMap<string, SecaoDre | null>): { id: string; linhaDre: SecaoDre | null }[] {
  const gravada = new Map(categorias.map((c) => [c.id, ehSecaoDre(c.linhaDre) ? c.linhaDre : null]));
  return [...rascunho].filter(([id, l]) => gravada.has(id) && gravada.get(id) !== l).map(([id, linhaDre]) => ({ id, linhaDre }));
}

/** O corpo da rota: os itens com a linha (null = voltar ao automático) */
export const linhasDreSchema = z.object({
  itens: z.array(z.object({
    id: z.string().trim().min(1).max(40),
    linhaDre: z.enum(SECOES_DRE as [SecaoDre, ...SecaoDre[]], { errorMap: () => ({ message: "Escolha uma linha da DRE." }) }).nullable(),
  }).strict()).min(1, "Nada para gravar.").max(1000),
}).strict();
