/**
 * A22 (auditoria 05/12): a trava "sem equipamento" dita PARA O TÉCNICO, no app. A mensagem do servidor
 * (MSG_SEM_EQUIPAMENTO + MSG_SAIDAS_SEM_EQUIPAMENTO, em lib/execucao/pendencias) é a do escritório: manda "usar um tipo de
 * OS que não exige equipamento" (coisa do escritório) e oferece vincular por QR mesmo com o módulo desligado. Aqui:
 * o que ele pode fazer AGORA, com o que a empresa usa.
 * N13: a justificativa vai na fila, junto do "Concluir" — vale também sem sinal (antes precisava de sinal e da fila vazia).
 */
export interface SituacaoSemEquipamento {
  /** Equipamentos vinculados ainda não atendidos */
  naoAtendidos: number;
  /** Módulos da empresa (retrato antigo, sem a informação: tudo ligado) */
  temEquipamentos: boolean;
  temQr: boolean;
  /** Quem pode concluir OS (Ordens › Concluir) pode concluir sem equipamento, justificando */
  podeJustificar: boolean;
  /** A tela tem o botão Adicionar equipamento logo abaixo (escanear, escolher do local ou cadastrar) */
  temBotao?: boolean;
}

/** N13: com ou sem sinal, o mesmo caminho — o motivo vai junto da conclusão, na fila do aparelho */
export const MSG_JUSTIFICAR_SEM_SINAL = "Serviço sem equipamento (visita técnica, vistoria)? Conclua justificando o motivo, mesmo sem sinal: vai na fila.";

export function textoSemEquipamentoNoApp(s: SituacaoSemEquipamento): { oQueFazer: string; saida: string } {
  const n = s.naoAtendidos;
  const oQueFazer = n > 0
    ? `${n === 1 ? "O equipamento desta OS ainda não foi atendido" : `Os ${n} equipamentos desta OS ainda não foram atendidos`}: abra ${n === 1 ? "o equipamento" : "um deles"} e preencha o que falta.`
    : !s.temEquipamentos
      ? "Esta OS precisa de um equipamento atendido para concluir."
      : s.temBotao
      ? "Para concluir, adicione pelo menos 1 equipamento."
      : `Para concluir, vincule pelo menos 1 equipamento: ${s.temQr ? "leia o QR Code ou escolha na lista" : "escolha na lista"} do local.`;
  const saida = !s.podeJustificar
    ? "Serviço sem equipamento (visita técnica, vistoria)? Fale com o escritório: ele libera a conclusão."
    : MSG_JUSTIFICAR_SEM_SINAL;
  return { oQueFazer, saida };
}
