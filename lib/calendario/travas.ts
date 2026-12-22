/**
 * O que trava o arrastar de um cartão da Agenda. A OS concluída ou cancelada e, desde o VO-38 (varredura de 22/12),
 * também a visita que já começou (em andamento ou concluída): a mesma regra da Linha do tempo
 * (app/api/linha-do-tempo/mover › MSG_JA_COMECOU) e da rota do arrastar (PATCH /api/ordens/[id]).
 */
export const OS_FINALIZADAS = ["CONCLUIDA", "CANCELADA"];

/** A visita do cartão já começou. `null` = cartão da OS pela data prevista, sem visita */
export const visitaIniciada = (c: { atividadeStatus?: string | null }) => !!c.atividadeStatus && c.atividadeStatus !== "AGENDADA";

export const cartaoTravado = (c: { status: string; atividadeStatus?: string | null }) => OS_FINALIZADAS.includes(c.status) || visitaIniciada(c);
