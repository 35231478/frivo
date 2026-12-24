/**
 * CONFIGURAR DRE E CONFIGURAR VISÃO DE CAIXA (diferenças do Conta Azul, linhas 138 a 140), regras PURAS: a empresa cria,
 * renomeia, move e exclui a linha (categoria superior), o grupo (subcategoria) e o total, e escolhe onde cada categoria do
 * plano entra. A DRE e a Visão de caixa têm uma configuração cada: mudar uma não mexe na outra.
 *
 *  - A estrutura é uma lista em ordem. O total soma as linhas de cima dele; por isso mover uma linha muda o total.
 *  - A linha do sistema (Receitas operacionais, Custos…) guarda o id fixo dela, mesmo renomeada: é por ele que a categoria
 *    sem escolha acha o lugar (o código do grupo do plano) e que a análise vertical acha a receita bruta.
 *  - Linha excluída: a categoria que caía nela aparece em "Não classificados", antes do último total. Nenhum valor some.
 *  - Sem configuração gravada, vale o que já existia: as linhas do sistema, com as escolhas de antes (a linha gravada na
 *    categoria e a tabela dre_grupos), que esta tela substitui.
 *
 * O plano de categorias e os lançamentos não mudam.
 */
import { z } from "zod";
import {
  ESTRUTURA_PADRAO, LINHA_FORA, LINHA_SOLTA, ehSecaoDre, idGrupoDre, numerosDosItens, secaoDaCategoria,
  type BaseDre, type CategoriaDre, type ItemEstruturaDre,
} from "@/lib/financeiro/dre";

/** O grupo próprio como foi gravado antes desta tela (tabela dre_grupos) */
export interface GrupoDreProprio { id: string; secao: string; nome: string; ordem: number }

export const TITULO_CONFIGURAR: Record<BaseDre, string> = { competencia: "Configurar DRE", caixa: "Configurar Visão de caixa" };
export const URL_CONFIGURAR: Record<BaseDre, string> = {
  competencia: "/financeiro/relatorios/dre/configurar", caixa: "/financeiro/relatorios/visao-de-caixa/configurar",
};
export const API_CONFIGURAR_DRE = "/api/financeiro/relatorios/dre/configuracao";
export const NOME_LINHA_MAX = 80;

export interface GrupoConfig { id: string; nome: string; linha: string }
export interface ConfigDre {
  /** As linhas e os totais, na ordem da tela */
  itens: ItemEstruturaDre[];
  /** Os grupos próprios, na ordem dentro de cada linha */
  grupos: GrupoConfig[];
  /** Categoria ou grupo do plano → a linha escolhida */
  linhaDe: Record<string, string>;
  /** Categoria → o grupo próprio */
  grupoDe: Record<string, string>;
}

/** O que o sistema mostra sem nenhuma escolha */
export function configPadrao(): ConfigDre {
  return { itens: ESTRUTURA_PADRAO.map((i) => ({ ...i })), grupos: [], linhaDe: {}, grupoDe: {} };
}

/** Sem configuração gravada: as linhas do sistema, com a linha gravada em cada categoria e os grupos da tabela dre_grupos */
export function configDoLegado(plano: readonly CategoriaDre[], grupos: readonly GrupoDreProprio[]): ConfigDre {
  const c = configPadrao();
  const ids = new Set(grupos.map((g) => g.id));
  c.grupos = [...grupos].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR")).map((g) => ({ id: g.id, nome: g.nome, linha: g.secao }));
  for (const x of plano) {
    if (ehSecaoDre(x.linhaDre)) c.linhaDe[x.id] = x.linhaDre;
    if (x.dreGrupoId && ids.has(x.dreGrupoId)) c.grupoDe[x.id] = x.dreGrupoId;
  }
  return c;
}

/** O plano com as escolhas da configuração, e os grupos próprios como grupos: o que a montagem da DRE lê */
export function planoConfigurado(plano: readonly CategoriaDre[], c: ConfigDre): CategoriaDre[] {
  return [
    ...plano.map((x) => ({ ...x, linhaDre: c.linhaDe[x.id] ?? null, dreGrupoId: c.grupoDe[x.id] ?? null })),
    ...c.grupos.map((g, i) => ({ id: idGrupoDre(g.id), nome: g.nome, rotulo: g.nome, grupo: true, linhaDre: g.linha, ordemDre: i })),
  ];
}

/* ───────── O corpo da rota ───────── */

const id = z.string().trim().min(1).max(60);
const nome = z.string().trim().min(1, "Informe o nome.").max(NOME_LINHA_MAX, `Use até ${NOME_LINHA_MAX} caracteres.`);
const escolhas = z.record(id, id).refine((r) => Object.keys(r).length <= 2000, { message: "Categorias demais." });

/** O corpo e o que está gravado têm o mesmo formato. Confere os nomes repetidos e as ligações entre linha, grupo e categoria */
export const schemaConfigDre = z.object({
  itens: z.array(z.object({ tipo: z.enum(["linha", "total"]), id, nome }).strict()).min(1, "Informe ao menos uma linha.").max(60, "No máximo 60 linhas e totais."),
  grupos: z.array(z.object({ id, nome, linha: id }).strict()).max(200, "No máximo 200 grupos."),
  linhaDe: escolhas,
  grupoDe: escolhas,
}).strict().superRefine((c, ctx) => {
  const erro = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
  const chave = (s: string) => s.toLocaleLowerCase("pt-BR");
  const linhas = new Set(c.itens.filter((i) => i.tipo === "linha").map((i) => i.id));
  if (!linhas.size) erro("Informe ao menos uma linha.");
  if (new Set(c.itens.map((i) => i.id)).size !== c.itens.length || linhas.has("FORA")) erro("Linha repetida.");
  if (new Set(c.itens.map((i) => chave(i.nome))).size !== c.itens.length) erro("Há linhas ou totais com o mesmo nome.");
  if (new Set(c.grupos.map((g) => g.id)).size !== c.grupos.length) erro("Grupo repetido.");
  if (new Set(c.grupos.map((g) => `${g.linha}:${chave(g.nome)}`)).size !== c.grupos.length) erro("Há grupos com o mesmo nome na mesma linha.");
  const grupos = new Set(c.grupos.map((g) => g.id));
  const existe = (l: string) => linhas.has(l) || l === "FORA";
  if (c.grupos.some((g) => !existe(g.linha)) || Object.values(c.linhaDe).some((l) => !existe(l)) || Object.values(c.grupoDe).some((g) => !grupos.has(g))) {
    erro("Há categoria ou grupo numa linha que não existe mais.");
  }
});

/** O que está gravado, conferido: um registro inválido vale como sem configuração */
export function lerConfigDre(v: unknown): ConfigDre | null {
  const r = schemaConfigDre.safeParse(v);
  return r.success ? r.data : null;
}

/* ───────── A tela ───────── */

/** Uma categoria do plano, onde ela aparece e se é escolha da empresa ou automática */
export interface LugarCategoria { id: string; nome: string; tipo: string | null; ativo: boolean; escolhida: boolean }
export interface GrupoTela { chave: string; nome: string; proprio: string | null; planoId: string | null; categorias: LugarCategoria[] }
export interface ItemTela { item: ItemEstruturaDre; numero: string; grupos: GrupoTela[] }

type CategoriaPlano = CategoriaDre & { tipo?: string | null; ativo?: boolean };
/** Onde cada categoria do plano entra, com a configuração: a linha e o grupo dela */
export function lugarDaCategoria(c: ConfigDre, cat: CategoriaPlano, porId: ReadonlyMap<string, CategoriaPlano>): { linha: string; grupo: string | null; plano: string | null } {
  const linhas = new Set(c.itens.filter((i) => i.tipo === "linha").map((i) => i.id));
  const proprio = c.grupoDe[cat.id] ? c.grupos.find((g) => g.id === c.grupoDe[cat.id]) : undefined;
  const doPlano = cat.grupoId ? porId.get(cat.grupoId) ?? null : null;
  const linha = proprio?.linha ?? c.linhaDe[cat.id] ?? (doPlano ? c.linhaDe[doPlano.id] : undefined)
    ?? secaoDaCategoria({ nome: cat.nome }, doPlano ? { codigo: doPlano.codigo } : null, (doPlano?.tipo ?? cat.tipo) === "RECEITA" ? "ENTRADA" : "SAIDA");
  return { linha: linhas.has(linha) || linha === "FORA" ? linha : LINHA_SOLTA.id, grupo: proprio?.id ?? null, plano: proprio ? null : doPlano?.id ?? null };
}

/** A estrutura para a tela Configurar: cada linha com os grupos próprios (na ordem), os do plano e as categorias de cada um */
export function estruturaParaTela(c: ConfigDre, plano: readonly CategoriaPlano[]): ItemTela[] {
  const porId = new Map(plano.map((x) => [x.id, x]));
  const numeros = numerosDosItens(c.itens);
  const telas: ItemTela[] = c.itens.map((item, i) => ({ item, numero: numeros[i], grupos: [] }));
  const solta: ItemTela = { item: LINHA_SOLTA, numero: "", grupos: [] }, fora: ItemTela = { item: LINHA_FORA, numero: "", grupos: [] };
  const daLinha = new Map([...telas.filter((t) => t.item.tipo === "linha"), solta, fora].map((t) => [t.item.id, t]));
  for (const g of c.grupos) daLinha.get(g.linha)?.grupos.push({ chave: `proprio:${g.id}`, nome: g.nome, proprio: g.id, planoId: null, categorias: [] });
  const ordem = (a: CategoriaPlano, b: CategoriaPlano) => a.nome.localeCompare(b.nome, "pt-BR");
  const gruposPlano = plano.filter((x) => x.grupo).sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "", "pt-BR", { numeric: true }) || ordem(a, b));
  const posicao = new Map(gruposPlano.map((g, i) => [g.id, i]));
  const categorias = plano.filter((x) => !x.grupo)
    .sort((a, b) => (posicao.get(a.grupoId ?? "") ?? 999) - (posicao.get(b.grupoId ?? "") ?? 999) || ordem(a, b));
  for (const cat of categorias) {
    const l = lugarDaCategoria(c, cat, porId);
    const tela = daLinha.get(l.linha)!;
    const chave = l.grupo ? `proprio:${l.grupo}` : `plano:${l.plano ?? ""}`;
    let g = tela.grupos.find((x) => x.chave === chave);
    if (!g) {
      g = { chave, nome: l.plano ? porId.get(l.plano)!.nome : "Sem grupo", proprio: null, planoId: l.plano, categorias: [] };
      tela.grupos.push(g);
    }
    g.categorias.push({ id: cat.id, nome: cat.nome, tipo: cat.tipo ?? null, ativo: cat.ativo !== false, escolhida: !!(c.grupoDe[cat.id] || c.linhaDe[cat.id]) });
  }
  return [...telas, ...(solta.grupos.length ? [solta] : []), ...(fora.grupos.length ? [fora] : [])];
}

/* ───────── As mudanças da tela (cada uma devolve a configuração nova) ───────── */

const sem = (r: Record<string, string>, tirar: (k: string, v: string) => boolean) => Object.fromEntries(Object.entries(r).filter(([k, v]) => !tirar(k, v)));

export function criarItem(c: ConfigDre, tipo: "linha" | "total", nomeNovo: string, idNovo: string, depoisDe?: string): ConfigDre {
  const itens = [...c.itens];
  const i = depoisDe ? itens.findIndex((x) => x.id === depoisDe) : -1;
  itens.splice(i < 0 ? itens.length : i + 1, 0, { tipo, id: idNovo, nome: nomeNovo.trim() });
  return { ...c, itens };
}
export const renomearItem = (c: ConfigDre, idItem: string, novo: string): ConfigDre => ({ ...c, itens: c.itens.map((i) => (i.id === idItem ? { ...i, nome: novo.trim() } : i)) });

/** Põe o item na posição de outro (arrastar) ou uma casa para cima ou para baixo */
export function moverItem(c: ConfigDre, idItem: string, para: "cima" | "baixo" | { lugarDe: string }): ConfigDre {
  const i = c.itens.findIndex((x) => x.id === idItem);
  const j = para === "cima" ? i - 1 : para === "baixo" ? i + 1 : c.itens.findIndex((x) => x.id === para.lugarDe);
  if (i < 0 || j < 0 || j >= c.itens.length || i === j) return c;
  const itens = [...c.itens];
  itens.splice(j, 0, ...itens.splice(i, 1));
  return { ...c, itens };
}

/** Exclui a linha ou o total. Os grupos próprios da linha saem junto, e as categorias dela voltam ao automático */
export function excluirItem(c: ConfigDre, idItem: string): ConfigDre {
  const fora = new Set(c.grupos.filter((g) => g.linha === idItem).map((g) => g.id));
  return {
    itens: c.itens.filter((i) => i.id !== idItem), grupos: c.grupos.filter((g) => !fora.has(g.id)),
    linhaDe: sem(c.linhaDe, (_, l) => l === idItem), grupoDe: sem(c.grupoDe, (_, g) => fora.has(g)),
  };
}

export const criarGrupo = (c: ConfigDre, linha: string, nomeNovo: string, idNovo: string): ConfigDre => ({ ...c, grupos: [...c.grupos, { id: idNovo, nome: nomeNovo.trim(), linha }] });
export const renomearGrupo = (c: ConfigDre, idGrupo: string, novo: string): ConfigDre => ({ ...c, grupos: c.grupos.map((g) => (g.id === idGrupo ? { ...g, nome: novo.trim() } : g)) });
export const excluirGrupo = (c: ConfigDre, idGrupo: string): ConfigDre => ({ ...c, grupos: c.grupos.filter((g) => g.id !== idGrupo), grupoDe: sem(c.grupoDe, (_, g) => g === idGrupo) });

/** O grupo próprio para outra linha (vai para o fim dela), ou uma casa para cima ou para baixo dentro da linha */
export function moverGrupo(c: ConfigDre, idGrupo: string, para: "cima" | "baixo" | { linha: string }): ConfigDre {
  const g = c.grupos.find((x) => x.id === idGrupo);
  if (!g) return c;
  if (typeof para === "object") return { ...c, grupos: [...c.grupos.filter((x) => x.id !== idGrupo), { ...g, linha: para.linha }] };
  const daLinha = c.grupos.filter((x) => x.linha === g.linha);
  const vizinho = daLinha[daLinha.indexOf(g) + (para === "cima" ? -1 : 1)];
  if (!vizinho) return c;
  return { ...c, grupos: c.grupos.map((x) => (x === g ? vizinho : x === vizinho ? g : x)) };
}

/** O destino de uma categoria: uma linha, um grupo próprio, ou o automático (null) */
export type Destino = { linha: string } | { grupo: string } | null;
export function moverCategorias(c: ConfigDre, ids: readonly string[], para: Destino): ConfigDre {
  const alvo = new Set(ids);
  const linhaDe = sem(c.linhaDe, (k) => alvo.has(k)), grupoDe = sem(c.grupoDe, (k) => alvo.has(k));
  for (const k of ids) { if (para && "linha" in para) linhaDe[k] = para.linha; else if (para) grupoDe[k] = para.grupo; }
  return { ...c, linhaDe, grupoDe };
}

/** As ligações com categoria que saiu do plano ficam de fora antes de gravar */
export function limparConfig(c: ConfigDre, plano: readonly { id: string }[]): ConfigDre {
  const ids = new Set(plano.map((x) => x.id));
  return { ...c, linhaDe: sem(c.linhaDe, (k) => !ids.has(k)), grupoDe: sem(c.grupoDe, (k) => !ids.has(k)) };
}

/** O nome da linha ou do total do sistema, para saber se foi renomeado (null = criado pela empresa) */
export const nomePadraoDoItem = (idItem: string): string | null => ESTRUTURA_PADRAO.find((i) => i.id === idItem)?.nome ?? null;
