import type { Session } from "next-auth";
import { pode } from "@/lib/permissoes";

/**
 * Quem informa o pedido do cliente: para OS, quem edita OS ou lança faturas (Financeiro › Medições); para
 * orçamento, quem edita orçamentos ou lança faturas. Liberar sem pedido é a permissão própria (Ordens de serviço ›
 * Liberar sem pedido do cliente; o administrador sempre).
 */
export function podeInformarPedido(session: Session, alvo: { os: boolean; orcamentos: boolean }) {
  const { permissoes, role } = session.user;
  const fatura = pode(permissoes, "financeiro", "medicoes", role);
  return (!alvo.os || fatura || pode(permissoes, "ordens", "editar", role)) && (!alvo.orcamentos || fatura || pode(permissoes, "orcamentos", "editar", role));
}
export const podeLiberarSemPedido = (session: Session) => pode(session.user.permissoes, "ordens", "liberarSemPedido", session.user.role);

/**
 * SEG-18 (varredura de segurança 18/12): quem VÊ o pedido do cliente (a gaveta, o anexo, os alvos). A gaveta só abre
 * na OS, no orçamento e na fatura: quem vê algum dos três. Antes bastava estar logado (um perfil só de RH ou de
 * estoque lia os pedidos, com o PDF do cliente).
 */
export function podeVerPedidos(session: Session) {
  const { permissoes, role } = session.user;
  return pode(permissoes, "ordens", "visualizar", role) || pode(permissoes, "orcamentos", "visualizar", role)
    || pode(permissoes, "financeiro", "visualizar", role) || pode(permissoes, "financeiro", "medicoes", role);
}
/** O valor do pedido e o total do que ele cobre: a regra da lista de OS (Orçamentos ou Financeiro) e quem informa o pedido */
export function veValorDoPedidoCliente(session: Session) {
  const { permissoes, role } = session.user;
  return pode(permissoes, "orcamentos", "visualizar", role) || pode(permissoes, "financeiro", "visualizar", role)
    || pode(permissoes, "financeiro", "medicoes", role) || pode(permissoes, "ordens", "editar", role);
}
export const MSG_SEM_PERMISSAO_VER_PEDIDO = "Sem permissão para ver o pedido do cliente. Fale com o administrador.";
export const MSG_SEM_PERMISSAO_PEDIDO = "Sem permissão para informar o pedido do cliente. Fale com o administrador.";
export const MSG_SEM_PERMISSAO_LIBERAR = "Sem permissão para liberar sem pedido do cliente. Fale com o administrador.";

/** Os ids do corpo (até 500 de cada) */
export const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64).slice(0, 500) : []);
