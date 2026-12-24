/**
 * R4 (teste de campo 05/12): o TEXTO DO TÉCNICO no relatório. O relatório (página, PDF e relatório geral) lê o texto da
 * atividade SÓ por esta função.
 *
 * Vale o texto CORRIGIDO pelo escritório no "Revisar e enviar" (atividades_os.relatorio_texto), quando houver; senão, o
 * relato que o técnico escreveu (atividades_os.observacao), que nunca é alterado: é o original guardado. O `resumo` NÃO
 * entra: é o texto montado pela máquina com as respostas do formulário, que já saem na seção do formulário.
 */
export function textoDoTecnico(a: { observacao?: string | null; relatorioTexto?: string | null }): string | null {
  return (a.relatorioTexto ?? "").trim() || (a.observacao ?? "").trim() || null;
}

/**
 * As linhas que o APP monta sozinho no relato da conclusão (lib/tecnico/conclusao-os › resumoAutomatico) e que o
 * relatório já mostra organizadas em outro lugar: a contagem e o que pediu atenção (no resumo do topo, por
 * equipamento), os serviços extras e os materiais (nas seções deles). "Não atendido: ..." fica: não sai em outro lugar.
 */
const LINHAS_DO_APP: readonly RegExp[] = [
  /^\d+ (de \d+ )?equipamentos? atendidos?\.$/i,
  /^Serviço sem equipamento\.$/i,
  /^Serviço realizado(: .+)?\.$/,
  /^\d+ ambientes? medidos?: .+\.$/,
  /^Fora da faixa em .+: .+\.$/,
  /^Atenção em .+: .+\.$/,
  /^Serviços? extras?: .+\.$/,
  /^Materiais: .+\.$/,
];

/**
 * A OBSERVAÇÃO GERAL do técnico no fim do relatório (revisão do Edione, vistoria OS-4474): o texto do técnico sem as
 * linhas montadas pelo app, que já estão no resumo organizado. Sobrou nada: null (a seção não sai).
 */
export function observacaoGeral(texto: string | null | undefined): string | null {
  const linhas = (texto ?? "").split("\n").map((l) => l.trim());
  const ficam = linhas.filter((l) => !LINHAS_DO_APP.some((r) => r.test(l)));
  return ficam.join("\n").replace(/\n{3,}/g, "\n\n").trim() || null;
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
