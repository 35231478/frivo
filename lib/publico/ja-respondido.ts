/**
 * RESPOSTA PERDIDA (internet ruim): o cliente aprova pelo link, o servidor grava, mas a resposta não chega ao celular. No
 * segundo toque, a rota diz que JÁ está respondido (409 com `jaRespondido`) e a tela recarrega e mostra o que vale, em
 * vez de "não está disponível" com o formulário aberto. Só constantes e a leitura: usado no servidor e na tela.
 */
export const MSG_SEM_CONEXAO = "Sem conexão. Confira a internet e toque de novo para enviar.";
/** Os planos mudaram com a página aberta: a tela já traz a lista nova */
export const MSG_PLANOS_ATUALIZADOS = "Os planos mudaram e a lista desta página foi atualizada. Confira e assine de novo.";

/** O orçamento já respondido: o que aconteceu com ele, na frase para o cliente. null = ainda sem resposta */
export function fraseDoOrcamentoRespondido(status: string): string | null {
  if (status === "APROVADO" || status === "CONVERTIDA") return "Este orçamento já foi aprovado.";
  if (status === "REPROVADO") return "Este orçamento já foi recusado.";
  if (status === "RASCUNHO") return "Este orçamento está em revisão na empresa.";
  return null;
}

export interface CorpoJaRespondido { erro: string; jaRespondido: true }
export const corpoJaRespondido = (erro: string): CorpoJaRespondido => ({ erro, jaRespondido: true });

/** A tela: a rota disse que já estava respondido? */
export const foiRespondido = (corpo: unknown): boolean => !!corpo && typeof corpo === "object" && (corpo as { jaRespondido?: unknown }).jaRespondido === true;
