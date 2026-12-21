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
