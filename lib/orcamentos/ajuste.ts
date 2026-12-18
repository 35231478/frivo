/**
 * PC2-13: "Pedir ajuste" no orçamento. O cliente, em vez de aprovar ou recusar, pede uma mudança com um comentário.
 *
 * O orçamento volta para rascunho (a revisão do escritório: dá para editar e enviar de novo), a linha do tempo guarda o
 * pedido (evento AJUSTE_PEDIDO, com quem pediu e o comentário) e o responsável recebe o aviso por e-mail e no celular.
 * Nada de SQL: o pedido em aberto sai da linha do tempo (o último evento do ciclo é o pedido e o orçamento segue em
 * rascunho). Reenviado, aprovado, recusado ou com o status mudado pela equipe, o pedido deixa de estar em aberto.
 */
export const EVENTO_AJUSTE = "AJUSTE_PEDIDO";
export const AJUSTE_MIN = 5;
export const AJUSTE_MAX = 1000;

/** Os eventos que mudam a etapa do orçamento: o mais recente diz se o pedido de ajuste ainda está em aberto */
const EVENTOS_DO_CICLO = new Set([EVENTO_AJUSTE, "ENVIADO", "ENVIADO_EMAIL", "ENVIADO_WHATSAPP", "STATUS", "APROVADO", "RECUSADO"]);

/** O texto do evento: "Nome: comentário" (a linha do tempo mostra assim) */
export const detalheDoAjuste = (nome: string, comentario: string) => `${nome.trim()}: ${comentario.trim()}`;

export interface AjustePedido {
  quem: string | null;
  comentario: string;
  em: Date;
}

/** Lê o evento do pedido de volta: o nome vai até o primeiro ": " */
export function lerAjuste(e: { detalhe: string | null; criadoEm: Date | string }): AjustePedido {
  const d = e.detalhe ?? "";
  const i = d.indexOf(": ");
  return i > 0
    ? { quem: d.slice(0, i), comentario: d.slice(i + 2), em: new Date(e.criadoEm) }
    : { quem: null, comentario: d, em: new Date(e.criadoEm) };
}

/**
 * O pedido de ajuste em aberto: o orçamento está em rascunho e o último evento do ciclo é o pedido.
 * `eventos` em qualquer ordem.
 */
export function ajusteEmAberto(status: string, eventos: readonly { tipo: string; detalhe: string | null; criadoEm: Date | string }[]): AjustePedido | null {
  if (status !== "RASCUNHO") return null;
  const doCiclo = eventos.filter((e) => EVENTOS_DO_CICLO.has(e.tipo))
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());
  const ultimo = doCiclo[0];
  return ultimo?.tipo === EVENTO_AJUSTE ? lerAjuste(ultimo) : null;
}
