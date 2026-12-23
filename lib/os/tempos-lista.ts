/**
 * As colunas do fim do menu Colunas da lista de OS, como no Field: a situação da última visita, o tempo total de
 * atividade e o tempo total pausado (puro). O tempo é o do app: do "Cheguei" ao fim, sem as pausas; a visita em
 * andamento conta até agora. A cancelada não conta.
 */
import { tempoDeExecucaoMs, tempoPausadoMs, type Intervalo } from "@/lib/pausas/regras";

export interface VisitaDaLista { status: string; dataAgendada: Date | null; iniciadaEm: Date | null; concluidaEm: Date | null; criadoEm: Date }

/** A última visita: a de data mais recente (início, senão agendamento, senão criação) */
export function ultimaVisita<T extends VisitaDaLista>(visitas: readonly T[]): T | null {
  const quando = (v: T) => (v.iniciadaEm ?? v.dataAgendada ?? v.criadoEm).getTime();
  return visitas.reduce<T | null>((a, v) => (!a || quando(v) >= quando(a) ? v : a), null);
}

export function temposDasVisitas(visitas: readonly (VisitaDaLista & { pausas: readonly Intervalo[] })[], agora: Date): { tempoAtividadeMs: number; tempoPausadoMs: number } {
  let tempoAtividadeMs = 0;
  let pausado = 0;
  for (const v of visitas) {
    if (!v.iniciadaEm || v.status === "CANCELADA") continue;
    // Concluída sem a hora do fim (registro antigo): não dá para medir
    const fim = v.concluidaEm ?? (v.status === "EM_ANDAMENTO" ? agora : null);
    if (!fim) continue;
    tempoAtividadeMs += tempoDeExecucaoMs(v.iniciadaEm, fim, v.pausas);
    pausado += tempoPausadoMs(v.iniciadaEm, fim, v.pausas);
  }
  return { tempoAtividadeMs, tempoPausadoMs: pausado };
}
