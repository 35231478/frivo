import { pode, type Acao, type Permissoes } from "@/lib/permissoes";

/**
 * Quem VÊ as despesas de campo do escritório (a lista, o detalhe e o cupom): quem vê o financeiro ou quem tem "Equipes ›
 * Aprovar despesas de campo" (o encarregado, sem o resto do financeiro). Com o módulo
 * Financeiro desligado, as rotas recusam as duas portas (lib/permissoes-server › exigirDespesasCampo).
 */
export const PERMISSOES_VER_DESPESAS: [string, Acao][] = [["financeiro", "visualizar"], ["equipes", "aprovarDespesas"]];
/**
 * Quem APROVA e RECUSA: quem lança contas a pagar (Fluxo de caixa) ou quem tem a permissão própria. Corrigir, reabrir,
 * desaprovar, excluir, categorias e política continuam só no Fluxo de caixa; antecipar tem a permissão dele.
 */
export const PERMISSOES_APROVAR_DESPESAS: [string, Acao][] = [["financeiro", "fluxoCaixa"], ["equipes", "aprovarDespesas"]];

type Perm = Permissoes | null | undefined;
const alguma = (lista: [string, Acao][]) => (permissoes: Perm, role?: string) => lista.some(([m, a]) => pode(permissoes, m, a, role));
export const podeVerDespesasCampo = alguma(PERMISSOES_VER_DESPESAS);
export const podeAprovarDespesasCampo = alguma(PERMISSOES_APROVAR_DESPESAS);

/** Quem aprova só pela permissão própria não aprova a despesa dele (lib/despesas-campo/propria-server). */
export const MSG_DESPESA_PROPRIA = "A despesa é de quem está aprovando. Peça a aprovação a outra pessoa.";

/** No lugar da chave PIX ou da conta, para quem aprova sem ver os dados de pagamento do colaborador. */
export const DESTINO_NO_CADASTRO = "Dados de pagamento do cadastro";
/** O destino do reembolso como a API devolve: sem dados cadastrados, a frase que avisa continua. */
export const destinoVisivel = <T extends { destino: string; semDadosPagamento: boolean }>(d: T, podeVer: boolean): T =>
  podeVer || d.semDadosPagamento ? d : { ...d, destino: DESTINO_NO_CADASTRO };
