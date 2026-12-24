/**
 * Os erros genéricos que as rotas da API devolvem ("Não autorizado", "Dados inválidos"…) chegam ao toast como estão.
 * Aqui eles ganham a frase da casa, com o que fazer (docs/vocabulario.md: aviso com o problema e a ação). Só o texto
 * exibido muda: a resposta da API, o status e o que é gravado continuam iguais. Mensagem que não está na lista passa
 * como veio.
 */
const GENERICOS: Record<string, string> = {
  "não autorizado": "Sessão encerrada. Entre de novo.",
  "sem permissão": "Sem permissão para esta ação. Fale com o administrador.",
  "módulo desativado": "Módulo inativo nesta empresa (Configurações › Módulos).",
  "erro no envio": "Não foi possível enviar. Tente de novo.",
  "erro inesperado": "Erro inesperado. Tente de novo.",
  "dados inválidos": "Dados inválidos. Confira os campos e tente de novo.",
  "não encontrado": "Registro não encontrado. Atualize a página.",
  "não encontrada": "Registro não encontrado. Atualize a página.",
};

export function textoDeErroParaTela(mensagem: string): string {
  const chave = mensagem.trim().replace(/\.$/, "").toLowerCase();
  return GENERICOS[chave] ?? mensagem;
}
