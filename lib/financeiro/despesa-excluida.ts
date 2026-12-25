/**
 * A conta a pagar excluída: cancelada, com o evento EXCLUIDA em conta_pagar_eventos (a receita tem coluna própria,
 * `excluidaEm`). As somas já não contam a cancelada; as leituras que mostram canceladas usam SEM_DESPESA_EXCLUIDA.
 */
export const EVENTO_DESPESA_EXCLUIDA = "EXCLUIDA";
/** Pedaço do where de contas a pagar: tudo menos a excluída */
export const SEM_DESPESA_EXCLUIDA = { NOT: { status: "CANCELADO" as const, eventos: { some: { tipo: EVENTO_DESPESA_EXCLUIDA } } } };
