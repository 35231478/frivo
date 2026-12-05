/**
 * R4 (teste de campo 05/12): o TEXTO DO TÉCNICO no relatório. O relatório (página, PDF e relatório geral) lê o texto da
 * atividade SÓ por esta função.
 *
 * Hoje é o relato que o técnico escreveu (atividades_os.observacao). O `resumo` NÃO entra: é o texto montado pela
 * máquina com as respostas do formulário, que já saem na seção do formulário.
 *
 * Ponto de troca para a conferência do escritório ("Conferir e enviar", PR R2): quando houver o texto corrigido pelo
 * escritório (com o original guardado), é aqui que ele passa a valer, sem mexer no documento nem no PDF.
 */
export function textoDoTecnico(a: { observacao?: string | null }): string | null {
  return (a.observacao ?? "").trim() || null;
}
