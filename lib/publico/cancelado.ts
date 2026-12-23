/**
 * SEG-12: quando o link público de um documento conta como CANCELADO. Num lugar só, para a página, a impressão, o título
 * da aba, as fotos e as rotas de ação digam a mesma coisa. Sem imports: vale em qualquer runtime.
 *
 *  - orçamento: status CANCELADO;
 *  - medição (fatura): status CANCELADA;
 *  - medição da obra: situação CANCELADA;
 *  - pedido de compra: status CANCELADO;
 *  - relatório da OS e aceite: a OS cancelada (o relatório e o aceite não têm "cancelado" próprio);
 *  - relatório de uma atividade: a OS ou a própria atividade cancelada.
 */
export const TITULO_CANCELADO = "Documento cancelado";
export const MSG_DOCUMENTO_CANCELADO = "Este documento foi cancelado.";

export const orcamentoCancelado = (status: string | null | undefined) => status === "CANCELADO";
export const medicaoCancelada = (status: string | null | undefined) => status === "CANCELADA";
export const pedidoCompraCancelado = (status: string | null | undefined) => status === "CANCELADO";
export const osCancelada = (status: string | null | undefined) => status === "CANCELADA";
export const atividadeDoRelatorioCancelada = (os: string | null | undefined, atividade: string | null | undefined) =>
  osCancelada(os) || atividade === "CANCELADA";
