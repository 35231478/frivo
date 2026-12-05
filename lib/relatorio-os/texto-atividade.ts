/**
 * R4 (teste de campo 05/12): o TEXTO DO TÉCNICO no relatório. O relatório (página, PDF e relatório geral) lê o texto da
 * atividade SÓ por esta função.
 *
 * Vale o texto CORRIGIDO pelo escritório no "Conferir e enviar" (atividades_os.relatorio_texto), quando houver; senão, o
 * relato que o técnico escreveu (atividades_os.observacao), que nunca é alterado: é o original guardado. O `resumo` NÃO
 * entra: é o texto montado pela máquina com as respostas do formulário, que já saem na seção do formulário.
 */
export function textoDoTecnico(a: { observacao?: string | null; relatorioTexto?: string | null }): string | null {
  return (a.relatorioTexto ?? "").trim() || (a.observacao ?? "").trim() || null;
}

/** O tamanho máximo do texto corrigido (o mesmo do relato do técnico no app) */
export const MAX_TEXTO_RELATORIO = 4000;

/**
 * O que gravar quando o escritório salva o texto: igual ao original, ou vazio, é "sem correção" (volta a valer o
 * original). null = nada a guardar.
 */
export function correcaoDoTexto(original: string | null | undefined, corrigido: string | null | undefined): string | null {
  const novo = (corrigido ?? "").trim();
  if (!novo || novo === (original ?? "").trim()) return null;
  return novo;
}
