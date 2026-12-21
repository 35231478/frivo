/**
 * A faixa "só leitura" da OS no app do técnico. Atividade CANCELADA pelo escritório não é "concluída": o técnico
 * precisa saber que a visita foi cancelada (e que reabrir é com o escritório), não que ele terminou o serviço.
 */
import { chaveDiaBR, horaBR } from "@/lib/fuso";

export type TomFaixa = "ok" | "atencao";
export interface FaixaSomenteLeitura { texto: string; tom: TomFaixa }

/** g2-53: curta (o topo já diz "Cancelada" e não há botões) */
export const MSG_CANCELADA = "Cancelada pelo escritório.";
/** A faixa da concluída aqui, sem nada a enviar: a OS não mostra (g2-52: o topo "Concluída" e a falta de botões já dizem) */
export const MSG_CONCLUIDA = "Atividade concluída. Só leitura.";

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
  // g2-19: "celular" (o "aparelho" se confundia com o de ar)
  if (!origem || origem.concluiuAqui) return { texto: aEnviar ? "Atividade concluída no celular (a enviar). Só leitura." : MSG_CONCLUIDA, tom: "ok" };
  // A26: outro técnico (ou o escritório) concluiu — o que este aparelho tinha na fila volta recusado; não foi ele que concluiu
  if (origem.recusadas) {
    const n = origem.recusadas;
    return { texto: `Atividade concluída por outro técnico ou pelo escritório. ${n === 1 ? "1 gravação deste celular não entrou" : `${n} gravações deste celular não entraram`}: veja em Perfil › Sincronização.`, tom: "atencao" };
  }
  return { texto: `${MSG_CONCLUIDA}${aEnviar ? ` ${aEnviar === 1 ? "1 gravação" : `${aEnviar} gravações`} deste celular a enviar.` : ""}`, tom: "ok" };
}

/**
 * G12 (teste de campo de 19/12): o topo da atividade concluída no app. "Concluída às 15:47" no dia; em outro dia,
 * "Concluída em 18/12 às 15:47"; sem a hora (retrato antigo), "Concluída".
 */
export function textoConcluidaEm(concluidaEm: Date | string | null | undefined, agora: Date | number): string {
  const em = concluidaEm ? new Date(concluidaEm) : null;
  if (!em || Number.isNaN(em.getTime())) return "Concluída";
  const dia = chaveDiaBR(em);
  if (dia === chaveDiaBR(agora)) return `Concluída às ${horaBR(em)}`;
  return `Concluída em ${dia.split("-").reverse().slice(0, 2).join("/")} às ${horaBR(em)}`;
}

/** G12: a conclusão ainda está neste celular (a enviar): o "Reabrir" espera, o servidor ainda não sabe que concluiu */
export const MSG_CONCLUSAO_A_ENVIAR = "A enviar";
/** G12 e direção A (21/12): o resumo da concluída abre recolhido em duas linhas ("Ver tudo") */
export const LINHAS_RESUMO_CONCLUIDA = 2;
/** Mais de duas linhas, ou um parágrafo que passa de duas linhas do celular (cerca de 90 letras): abre recolhido */
export const resumoConcluidaLongo = (resumo: string): boolean => resumo.split("\n").length > LINHAS_RESUMO_CONCLUIDA || resumo.length > 90;
