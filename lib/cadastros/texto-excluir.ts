/** O motivo que impede inativar também impede excluir: a mesma frase, com o verbo da ação pedida (servidor e tela) */
export const motivoParaExcluir = (bloqueio: string) => bloqueio
  .replace("ser inativado", "ser excluído").replace("antes de inativar", "antes de excluir")
  .replace("inativá-lo", "excluí-lo").replace("possível inativar", "possível excluir");
