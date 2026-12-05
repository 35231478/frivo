/**
 * A faixa "só leitura" da OS no app do técnico. Atividade CANCELADA pelo escritório não é "concluída": o técnico
 * precisa saber que a visita foi cancelada (e que reabrir é com o escritório), não que ele terminou o serviço.
 */
export type TomFaixa = "ok" | "atencao";
export interface FaixaSomenteLeitura { texto: string; tom: TomFaixa }

export const MSG_CANCELADA = "Atividade cancelada pelo escritório. Só leitura: se precisar voltar a ela, fale com o escritório.";

/**
 * O status da atividade NO APP: a da OS cancelada pelo escritório vale como CANCELADA (só leitura, some do Meu dia e
 * da Agenda), ainda que a atividade em si esteja aberta. Cancelar a OS não mexe nas atividades: reaberta a OS, elas
 * voltam como estavam. A já concluída continua concluída (é histórico).
 */
export function statusNoApp(statusAtividade: string, statusOs: string | null | undefined): string {
  return statusOs === "CANCELADA" && statusAtividade !== "CONCLUIDA" ? "CANCELADA" : statusAtividade;
}

/** De onde veio a conclusão, pela fila deste aparelho (A26) */
export interface OrigemConclusao {
  /** A fila deste aparelho tem o "concluir" desta atividade (a conclusão é daqui) */
  concluiuAqui: boolean;
  /** Gravações desta atividade que o servidor recusou */
  recusadas: number;
}

/** A26: a conclusão é deste aparelho (o "concluir" está na fila) e quantas gravações desta atividade voltaram recusadas */
export function origemDaConclusao(fila: { atividadeId: string; tipo: string; estado: string }[], atividadeId: string): OrigemConclusao {
  const daqui = fila.filter((o) => o.atividadeId === atividadeId);
  return { concluiuAqui: daqui.some((o) => o.tipo === "concluir"), recusadas: daqui.filter((o) => o.estado === "erro").length };
}

export function faixaSomenteLeitura(status: string, aEnviar = 0, origem?: OrigemConclusao): FaixaSomenteLeitura {
  if (status === "CANCELADA") return { texto: MSG_CANCELADA, tom: "atencao" };
  if (!origem || origem.concluiuAqui) return { texto: `Atividade concluída${aEnviar ? " no aparelho (a enviar)" : ""}. Só leitura.`, tom: "ok" };
  // A26: outro técnico (ou o escritório) concluiu — o que este aparelho tinha na fila volta recusado; não foi ele que concluiu
  if (origem.recusadas) {
    const n = origem.recusadas;
    return { texto: `Atividade concluída por outro técnico ou pelo escritório. ${n === 1 ? "1 gravação deste aparelho não entrou" : `${n} gravações deste aparelho não entraram`}: veja em Perfil › Sincronização.`, tom: "atencao" };
  }
  return { texto: `Atividade concluída. Só leitura.${aEnviar ? ` ${aEnviar === 1 ? "1 gravação" : `${aEnviar} gravações`} deste aparelho a enviar.` : ""}`, tom: "ok" };
}
