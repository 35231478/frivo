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

/**
 * A VERSÃO QUE O CLIENTE LEU: a página fica aberta no celular enquanto a empresa reabre, muda o valor e envia de novo. Sem
 * conferir, a assinatura dada na página antiga aprovava o valor novo, que o cliente não viu. Cada envio depois de reabrir
 * tem data própria, e o reenvio sem mudança guarda a primeira: a data do envio, com o total, diz a versão.
 */
export const versaoDoOrcamento = (o: { enviadoEm: Date | null; totalGeral: unknown }): string => `${o.enviadoEm?.getTime() ?? 0}-${Number(o.totalGeral).toFixed(2)}`;
export const MSG_VERSAO_NOVA = "A empresa enviou uma versão nova deste orçamento. Confira o valor e os itens antes de responder.";
/** A resposta veio de uma página aberta antes da versão que vale? Sem a versão no corpo (página de antes da mudança), vale o que já valia */
export const respondeVersaoAntiga = (corpo: unknown, o: { enviadoEm: Date | null; totalGeral: unknown }): boolean => {
  const lida = corpo && typeof corpo === "object" ? (corpo as { versao?: unknown }).versao : null;
  return typeof lida === "string" && lida !== versaoDoOrcamento(o);
};
export const corpoVersaoNova = () => ({ erro: MSG_VERSAO_NOVA, versaoNova: true as const });
/** A tela: a rota disse que existe uma versão mais nova? */
export const temVersaoNova = (corpo: unknown): boolean => !!corpo && typeof corpo === "object" && (corpo as { versaoNova?: unknown }).versaoNova === true;

/** A tela: a rota disse que já estava respondido? */
export const foiRespondido = (corpo: unknown): boolean => !!corpo && typeof corpo === "object" && (corpo as { jaRespondido?: unknown }).jaRespondido === true;
