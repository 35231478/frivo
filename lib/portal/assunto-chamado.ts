/**
 * O chamado aberto a partir de um aviso do portal já vem com a descrição do pedido (a pessoa pode mudar). O endereço
 * leva só o código do assunto: texto da URL nunca entra no formulário.
 */
export const ASSUNTO_COLETA = "coleta-laudo";

const DESCRICAO: Record<string, string> = {
  [ASSUNTO_COLETA]: "Coleta para novo laudo da qualidade do ar.",
};

/** A descrição que o assunto pede; assunto desconhecido, nenhuma */
export const descricaoDoAssunto = (assunto: unknown): string | undefined =>
  typeof assunto === "string" && Object.hasOwn(DESCRICAO, assunto) ? DESCRICAO[assunto] : undefined;
