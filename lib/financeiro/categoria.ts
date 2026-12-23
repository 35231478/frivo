/**
 * Categoria financeira de uma conta (a receber / a pagar) — Leva 5.1: o vínculo é o ID.
 * Puro (sem Prisma): usado pelas telas, pela exportação e pelos testes.
 */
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
