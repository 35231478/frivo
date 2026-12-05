/**
 * R4 (teste de campo 05/12): as HORAS REAIS da visita no relatório (chegada, início, fim, duração). Puro.
 *
 * Só o que o app do técnico gravou; nenhuma hora é inventada (a hora AGENDADA nunca sai como início):
 *  - chegada: o toque "Cheguei" (atividade_avisos, evento CHEGOU; o primeiro);
 *  - início: atividades_os.iniciada_em (a 1ª gravação no app);
 *  - fim: atividades_os.concluida_em (o toque de concluir);
 *  - duração: do início ao fim menos as pausas (lib/pausas/regras › tempoDeExecucaoMs), só com início e fim.
 * Sem nenhuma hora real, o relatório mostra só o dia da visita (o agendado, sem a hora).
 */
import { tempoDeExecucaoMs, type Intervalo } from "@/lib/pausas/regras";
import { formatarData } from "@/lib/utils";

type Data = Date | string;
const instante = (d: Data | null | undefined) => (d ? new Date(d) : null);

export interface HorasReais {
  /** O dia da visita: o do início real; sem ele, o agendado (só o dia) */
  dia: Date | null;
  chegada: Date | null;
  inicio: Date | null;
  fim: Date | null;
  /** Minutos de execução (sem as pausas); null sem início e fim */
  duracaoMin: number | null;
}

export function horasReais(a: {
  iniciadaEm?: Data | null; concluidaEm?: Data | null; dataAgendada?: Data | null;
  avisosCliente?: { evento: string; registradoEm: Data }[]; pausas?: Intervalo[];
}): HorasReais {
  const chegadas = (a.avisosCliente ?? []).filter((x) => x.evento === "CHEGOU").map((x) => new Date(x.registradoEm)).sort((x, y) => x.getTime() - y.getTime());
  const inicio = instante(a.iniciadaEm), fim = instante(a.concluidaEm);
  // A chegada só vale até o início (um "Cheguei" de outro dia, depois de começar, não é a chegada desta visita)
  const chegada = chegadas.find((c) => !inicio || c.getTime() <= inicio.getTime()) ?? null;
  const duracaoMin = inicio && fim && fim.getTime() > inicio.getTime() ? Math.round(tempoDeExecucaoMs(inicio, fim, a.pausas ?? []) / 60_000) : null;
  return { dia: inicio ?? chegada ?? instante(a.dataAgendada), chegada, inicio, fim, duracaoMin };
}

/** A hora no fuso de Brasília ("14:05"); em outro dia que não o da visita, com o dia ("06/12 08:10") */
export function textoHora(d: Data, dia: Data | null): string {
  const mesmoDia = !dia || formatarData(d) === formatarData(dia);
  return formatarData(d, mesmoDia ? "HH:mm" : "dd/MM HH:mm");
}

/** "45 min", "2 h", "2 h 10 min" */
export function textoDuracao(min: number | null): string | null {
  if (min === null || min < 0) return null;
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
