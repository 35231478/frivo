/**
 * DRE GERENCIAL (lacunas do Conta Azul, 22/12; o "Editar" da DRE gerencial de lá): a empresa cria grupos próprios dentro
 * de uma linha da DRE ("04.1 Despesas com pessoal"), com o nome e a ordem dela, e põe neles as categorias que quiser,
 * sem mexer no plano de categorias. A categoria num grupo próprio aparece nele e na linha dele; sem grupo próprio,
 * segue como hoje (o grupo do plano, na linha escolhida em Linhas da DRE ou pelo código).
 * Regras PURAS; a gravação está em grupos-dre-server.ts, a montagem em dre.ts (idGrupoDre).
 */
import { z } from "zod";
import { SECOES_DRE, idGrupoDre, type CategoriaDre, type SecaoDre } from "@/lib/financeiro/dre";
import { rotuloLinha } from "@/lib/financeiro/linhas-dre";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

export const TITULO_GRUPOS_DRE = "Grupos da DRE";
export const API_GRUPOS_DRE = "/api/categorias-financeiras/grupos-dre";
export const NOME_GRUPO_DRE_MAX = 80;

export interface GrupoDreProprio { id: string; secao: SecaoDre; nome: string; ordem: number }

export const MSG_GRUPOS_DRE = {
  nomeRepetido: "Já existe um grupo com este nome nesta linha da DRE.",
  naoEncontrado: "Grupo da DRE não encontrado. Atualize a página.",
  categoriaInvalida: "Escolha só categorias do plano da empresa (não os grupos do plano).",
} as const;

/** Os grupos próprios como "categorias" de grupo para a montagem da DRE (o rótulo é o nome; a linha, a do grupo) */
export function categoriasDosGruposDre(grupos: readonly GrupoDreProprio[]): CategoriaDre[] {
  return grupos.map((g) => ({ id: idGrupoDre(g.id), nome: g.nome, rotulo: g.nome, grupo: true, linhaDre: g.secao, ordemDre: g.ordem }));
}

/** Os grupos de uma linha, na ordem da empresa */
export const gruposDaLinha = (grupos: readonly GrupoDreProprio[], secao: SecaoDre) =>
  grupos.filter((g) => g.secao === secao).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));

/** As linhas que aceitam grupo próprio (todas as da DRE), com o rótulo sem o sinal */
export const OPCOES_LINHA_GRUPO = SECOES_DRE.map((s) => ({ valor: s, rotulo: rotuloLinha(s) }));

/**
 * As categorias que podem ir num grupo próprio, no plano: os grupos do plano com as categorias dentro (só as
 * categorias; o grupo do plano não vai), pelo código e pelo nome. As sem grupo do plano ficam num bloco "Sem grupo".
 */
export function categoriasEscolhiveis(categorias: readonly CategoriaFinanceiraOpcao[]): { id: string; rotulo: string; categorias: CategoriaFinanceiraOpcao[] }[] {
  const grupos = categorias.filter((c) => c.grupo);
  const nomeOrd = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");
  const blocos = grupos
    .sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "", "pt-BR", { numeric: true }) || nomeOrd(a, b))
    .map((g) => ({ id: g.id, rotulo: `${g.codigo ? `${g.codigo} ` : ""}${g.nome}`, categorias: categorias.filter((c) => !c.grupo && c.grupoId === g.id).sort(nomeOrd) }))
    .filter((b) => b.categorias.length);
  const idsGrupo = new Set(grupos.map((g) => g.id));
  const soltas = categorias.filter((c) => !c.grupo && !(c.grupoId && idsGrupo.has(c.grupoId))).sort(nomeOrd);
  return soltas.length ? [...blocos, { id: "", rotulo: "Sem grupo", categorias: soltas }] : blocos;
}

/** A posição nova ao mover para cima ou para baixo dentro da linha: a lista com as ordens 0..n-1 (o que mudou) */
export function reordenar(grupos: readonly GrupoDreProprio[], id: string, direcao: "cima" | "baixo"): { id: string; ordem: number }[] {
  const alvo = grupos.find((g) => g.id === id);
  if (!alvo) return [];
  const linha = gruposDaLinha(grupos, alvo.secao);
  const i = linha.findIndex((g) => g.id === id);
  const j = direcao === "cima" ? i - 1 : i + 1;
  if (j < 0 || j >= linha.length) return [];
  [linha[i], linha[j]] = [linha[j], linha[i]];
  return linha.map((g, k) => ({ id: g.id, ordem: k })).filter((n, k) => linha[k].ordem !== n.ordem);
}

const nome = z.string().trim().min(1, "Informe o nome do grupo.").max(NOME_GRUPO_DRE_MAX, `Use até ${NOME_GRUPO_DRE_MAX} caracteres.`);
const secao = z.enum(SECOES_DRE as [SecaoDre, ...SecaoDre[]], { errorMap: () => ({ message: "Escolha a linha da DRE." }) });
const categoriaIds = z.array(z.string().trim().min(1).max(40)).max(500);

export const schemaCriarGrupoDre = z.object({ nome, secao, categoriaIds: categoriaIds.default([]) }).strict();
export const schemaAlterarGrupoDre = z.object({
  nome: nome.optional(), secao: secao.optional(), categoriaIds: categoriaIds.optional(),
  mover: z.enum(["cima", "baixo"]).optional(),
}).strict().refine((d) => Object.keys(d).length > 0, { message: "Nada para alterar." });

/** O rótulo da linha do grupo na lista ("04 Despesas operacionais") */
export const rotuloLinhaDoGrupo = (s: SecaoDre) => rotuloLinha(s);
