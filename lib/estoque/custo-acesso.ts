/**
 * Quem pode ver o CUSTO DE COMPRA dos produtos (último custo de compra) — uma regra só, para o servidor e a tela.
 *
 * O custo de compra já aparece hoje em dois lugares, cada um com a sua permissão:
 *  - Estoque › visualizar: a ficha do produto no Estoque mostra o último custo e o custo de cada entrada;
 *  - Orçamentos › Ver custo e margem: custo, lucro e margem no Editar orçamento (leva B).
 * Quem tem uma delas já vê o dado; quem não tem nenhuma não pode recebê-lo por outra porta
 * (ex.: GET /api/estoque/custos, usado no editor de kit e nos materiais padrão do serviço).
 * Administrador (role ADMIN/SUPER_ADMIN) sempre pode — `pode` já cuida disso.
 */
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";

export type FuncaoPode = (modulo: string, acao: Acao) => boolean;

export function podeVerCustoDeCompra(pode: FuncaoPode): boolean {
  return pode("estoque", "visualizar") || pode("orcamentos", "verCusto");
}

/**
 * A mesma regra para a SESSÃO (servidor): papel TECNICO nunca vê custo (o app do técnico não mostra custo, nem
 * que o perfil tenha alguma permissão de estoque); os demais seguem `podeVerCustoDeCompra`. ADMIN/SUPER_ADMIN: sempre.
 */
export function usuarioVeCustoDeCompra(user: { permissoes?: unknown; role?: string | null } | null | undefined): boolean {
  if (!user || user.role === "TECNICO") return false;
  return podeVerCustoDeCompra((m, a) => pode(user.permissoes as Permissoes, m, a, user.role ?? undefined));
}

/** As telas que mostram o preço de venda do catálogo: basta uma */
const PORTAS_PRECO: [string, Acao][] = [
  ["orcamentos", "visualizar"], ["orcamentos", "criar"], ["contratos", "visualizar"], ["estoque", "visualizar"], ["compras", "visualizar"], ["projetos", "visualizar"], ["licitacao", "visualizar"],
  ["configuracoes", "visualizar"], ["financeiro", "visualizar"], ["financeiro", "medicoes"], ["ordens", "editar"], ["ordens", "conferirMateriais"],
];
/**
 * Quem recebe o PREÇO DE VENDA de produtos, serviços, kits e tabelas de preço. Os cadastros são lidos por todo login (os
 * seletores usam o nome); o preço só vai para quem abre alguma tela que o mostra. O perfil técnico nunca recebe valor.
 */
export function usuarioVePrecoDeVenda(user: { permissoes?: unknown; role?: string | null } | null | undefined): boolean {
  if (!user) return false;
  const p = user.permissoes as Permissoes, role = user.role ?? undefined;
  return !ehTecnicoPuro(role, p) && PORTAS_PRECO.some(([m, a]) => pode(p, m, a, role));
}

/** Os campos de preço de venda do catálogo, no registro e nos itens dentro dele (o kit, a composição, os itens da tabela) */
const CAMPOS_PRECO = new Set(["valorPadrao", "valorUnitario", "valorMetroAdicional", "margemVenda", "valorFixo", "valorFinal", "descontoPercent", "regraValor", "regraPercentual"]);
/** O registro sem os preços; número decimal do banco e data passam inteiros */
export function semPrecoDeVenda<T>(dado: T): T {
  if (Array.isArray(dado)) return dado.map(semPrecoDeVenda) as T;
  if (!dado || typeof dado !== "object" || Object.getPrototypeOf(dado) !== Object.prototype) return dado;
  return Object.fromEntries(Object.entries(dado).filter(([k]) => !CAMPOS_PRECO.has(k)).map(([k, v]) => [k, semPrecoDeVenda(v)])) as T;
}
