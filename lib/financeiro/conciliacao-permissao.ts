/**
 * Conciliação PR5: a permissão própria "Financeiro › Conciliar extrato". Arquivo puro (tela e servidor).
 *
 * Ver o extrato, as pendências e os arquivados continua no "Fluxo de caixa". Importar o extrato, conciliar, criar
 * lançamento ou transferência pela conciliação, arquivar e restaurar, desfazer e configurar (preferências e
 * automações) pedem as duas: o Fluxo de caixa (a tela) e o Conciliar.
 */
import { pode, type Permissoes } from "@/lib/permissoes";

export const SEM_PERMISSAO_CONCILIAR = "Sem permissão para conciliar. Peça ao administrador a permissão Financeiro › Conciliar extrato.";
/** O aviso no topo das pendências para quem vê o extrato sem poder conciliar */
export const SO_VER_CONCILIACAO = "Você vê o extrato e as pendências. Importar, conciliar, arquivar e desfazer pedem a permissão Financeiro › Conciliar extrato.";

export function podeConciliar(permissoes: Permissoes | null | undefined, role?: string): boolean {
  return pode(permissoes, "financeiro", "fluxoCaixa", role) && pode(permissoes, "financeiro", "conciliar", role);
}

/**
 * Caçada CO-1 (decisão de 22/12): conciliar sozinho não dá poder de lançar. Criar ou baixar a RECEITA pela conciliação
 * (o Novo lançamento numa entrada, ou conciliar com a conta a receber em aberto, que registra o recebimento) pede
 * Financeiro › Contas a receber; a DESPESA pede o que cria e paga a conta a pagar (hoje o Fluxo de caixa, que o
 * Conciliar já exige). Quem só concilia liga a linha do banco a um lançamento que já foi baixado.
 */
export const SEM_PERMISSAO_RECEITA_CONCILIACAO = "Criar ou baixar receita pela conciliação pede a permissão Financeiro › Contas a receber. Sem ela, concilie com um recebimento já baixado.";

export const SEM_PERMISSAO_DESPESA_CONCILIACAO = "Criar ou pagar despesa pela conciliação pede a permissão de lançar contas a pagar (Financeiro › Fluxo de caixa). Sem ela, concilie com um pagamento já baixado.";

/** O que a pessoa pode lançar pela conciliação (as rotas passam para o servidor; a tela esconde o que não pode) */
export function poderesDeLancar(u: { permissoes?: unknown; role?: string }) {
  const p = u.permissoes as Permissoes | null | undefined;
  return { podeReceber: podeLancarNaConciliacao(p, u.role, true), podePagar: podeLancarNaConciliacao(p, u.role, false) };
}

export function podeLancarNaConciliacao(permissoes: Permissoes | null | undefined, role: string | undefined, entrada: boolean): boolean {
  return entrada ? pode(permissoes, "financeiro", "contasReceber", role) : pode(permissoes, "financeiro", "fluxoCaixa", role);
}
