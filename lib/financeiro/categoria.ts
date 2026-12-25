/**
 * Categoria financeira de uma conta (a receber / a pagar) — Leva 5.1: o vínculo é o ID.
 * Puro (sem Prisma): usado pelas telas, pela exportação e pelos testes.
 */
import { comCodigoNoNome, type CentroComCodigo } from "@/lib/financeiro/centros-custo";

export interface CategoriaFinanceiraOpcao {
  id: string; nome: string; cor: string; ativo: boolean;
  /** Plano de categorias (PR 2): RECEITA, DESPESA ou vazio ("A classificar"); grupo só agrupa */
  tipo?: string | null; grupo?: boolean; grupoId?: string | null; codigo?: string | null;
  /** DRE configurável: a linha da DRE escolhida (vazio = automático, pelo código do grupo) */
  linhaDre?: string | null;
  /** DRE gerencial: o grupo próprio da DRE em que a categoria aparece (vazio = o grupo do plano) */
  dreGrupoId?: string | null;
}

export const COR_SEM_CATEGORIA = "#64748B";

export type CategoriaExibida =
  | { id: string; nome: string; cor: string; ativo: boolean; semCadastro: false }
  /** Conta antiga cujo nome não casou com nenhuma categoria na migração: só o texto */
  | { id: null; nome: string; cor: string; ativo: true; semCadastro: true };

/** Nome comparável: sem acento, sem caixa, sem o "s" do plural ("Contratos" = "contrato") */
const chaveNome = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/s$/, "");

/**
 * O que mostrar: a categoria LIGADA (nome e cor atuais — renomear a categoria não desliga a conta);
 * sem vínculo, a categoria cadastrada com o mesmo nome do texto gravado (QA-47: a previsão do contrato grava
 * "Contrato"); sem ela, o texto antigo gravado na conta; sem nada, null.
 */
export function categoriaDaConta(
  conta: { categoriaId?: string | null; categoria?: string | null },
  categorias: readonly CategoriaFinanceiraOpcao[],
): CategoriaExibida | null {
  const cat = conta.categoriaId
    ? categorias.find((c) => c.id === conta.categoriaId)
    : conta.categoria ? categorias.find((c) => c.ativo && chaveNome(c.nome) === chaveNome(conta.categoria!)) : undefined;
  if (cat) return { id: cat.id, nome: cat.nome, cor: cat.cor || COR_SEM_CATEGORIA, ativo: cat.ativo, semCadastro: false };
  if (conta.categoria) return { id: null, nome: conta.categoria, cor: COR_SEM_CATEGORIA, ativo: true, semCadastro: true };
  return null;
}

/** O valor do filtro para "sem categoria" e "sem centro de custo" */
export const SEM_CLASSIFICACAO = "sem";
/**
 * O valor do filtro que acha a conta pela categoria que a tela mostra: o id; o texto antigo sem cadastro ("texto:…",
 * codificado, porque o filtro separa por vírgula); ou "sem".
 */
export function chaveDaCategoria(conta: { categoriaId?: string | null; categoria?: string | null }, categorias: readonly CategoriaFinanceiraOpcao[]): string {
  const c = categoriaDaConta(conta, categorias);
  return !c ? SEM_CLASSIFICACAO : c.id ?? `texto:${encodeURIComponent(c.nome)}`;
}
const nomeDaChave = (chave: string, lista: readonly { id: string; nome: string }[], sem: string) =>
  chave === SEM_CLASSIFICACAO ? sem : chave.startsWith("texto:") ? decodeURIComponent(chave.slice(6)) : lista.find((x) => x.id === chave)?.nome;
/** Os nomes de um filtro que aceita mais de um valor: até dois nomes; depois, quantos ("5 selecionadas") */
export function nomesDoFiltro(valor: string | undefined, lista: readonly { id: string; nome: string }[], o: { sem: string; varios: string }): string | undefined {
  const chaves = (valor ?? "").split(",").filter(Boolean);
  if (chaves.length > 2) return `${chaves.length} ${o.varios}`;
  return chaves.map((c) => nomeDaChave(c, lista, o.sem)).filter(Boolean).join(", ") || undefined;
}
export const nomesDeCategorias = (v: string | undefined, lista: readonly { id: string; nome: string }[]) => nomesDoFiltro(v, lista, { sem: "Sem categoria", varios: "categorias" });
export const nomesDeCentros = (v: string | undefined, lista: readonly CentroComCodigo[]) => nomesDoFiltro(v, comCodigoNoNome(lista), { sem: "Sem centro de custo", varios: "centros" });
