/**
 * R4 (teste de campo 05/12): as HORAS REAIS da visita no relatório (chegada, início, fim, duração). Puro.
 *
 * Só o que o app do técnico gravou; nenhuma hora é inventada (a hora AGENDADA nunca sai como início):
 *  - chegada: o toque "Cheguei" (atividade_avisos, evento CHEGOU; o primeiro);
 *  - início: atividades_os.iniciada_em (a 1ª gravação no app);
 *  - fim: atividades_os.concluida_em (o toque de concluir);
 *  - tempo em serviço: do início ao fim menos as pausas (lib/pausas/regras › tempoDeExecucaoMs), só com início e fim;
 *    as pausas somadas saem ao lado ("Tempo em serviço 5 h 43 min (pausas 1 h 38 min)"), para a conta fechar com a
 *    chegada e o fim que o cliente lê (revisão do REL-4453: "Duração 5 h 43 min" entre 08:10 e 15:31 parecia errado).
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
  /** Minutos parados entre o início e o fim (as pausas somadas); 0 sem pausa; null sem início e fim */
  pausasMin: number | null;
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
  const pausasMin = duracaoMin === null ? null : Math.max(0, Math.round((fim!.getTime() - inicio!.getTime()) / 60_000) - duracaoMin);
  return { dia: inicio ?? chegada ?? instante(a.dataAgendada), chegada, inicio, fim, duracaoMin, pausasMin };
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

/**
 * DOC-32 (QA 07/12): quando a atividade foi feita, para o cabeçalho do card do relatório da OS. Nunca a data em
 * que a atividade foi criada: "07/12/2026, das 21:14 às 21:30"; só com o início, "07/12/2026, início às 21:14";
 * só com o "Cheguei", "07/12/2026, chegada às 21:10"; concluída pelo escritório sem início no app,
 * "07/12/2026, concluída às 13:08". Sem hora real, o agendado dito como agendado ("Agendada para 04/12/2026"), nunca
 * como se fosse a execução; sem nada, null.
 */
export function textoQuandoFeita(h: Pick<HorasReais, "dia" | "chegada" | "inicio" | "fim">): string | null {
  if (h.fim && !h.inicio && !h.chegada) return `${formatarData(h.fim)}, concluída às ${formatarData(h.fim, "HH:mm")}`;
  if (!h.dia) return null;
  const dia = formatarData(h.dia);
  if (h.inicio && h.fim) return `${dia}, das ${textoHora(h.inicio, h.dia)} às ${textoHora(h.fim, h.dia)}`;
  if (h.inicio) return `${dia}, início às ${textoHora(h.inicio, h.dia)}`;
  if (h.chegada) return `${dia}, chegada às ${textoHora(h.chegada, h.dia)}`;
  return `Agendada para ${dia}`;
}

/**
 * DOC-41 (QA 07/12): o período de execução de várias atividades, do primeiro dia com hora REAL (início, chegada ou,
 * concluída pelo escritório, o fim) ao último. "07/12/2026" num dia só; "04/12/2026 a 07/12/2026" em vários. Sem
 * nenhuma hora real, null: o agendado não é execução.
 */
export function textoPeriodoExecucao(hs: Pick<HorasReais, "chegada" | "inicio" | "fim">[]): string | null {
  const reais = hs.filter((h) => h.inicio || h.chegada || h.fim);
  if (!reais.length) return null;
  const ini = reais.map((h) => (h.chegada ?? h.inicio ?? h.fim)!.getTime());
  const fim = reais.map((h) => (h.fim ?? h.inicio ?? h.chegada)!.getTime());
  const a = formatarData(new Date(Math.min(...ini))), b = formatarData(new Date(Math.max(...fim)));
  return a === b ? a : `${a} a ${b}`;
}

/** DOC-41: as horas registradas no app (sem as pausas), somadas; nenhuma registrada: null (a duração planejada não vale) */
export function minutosRegistrados(hs: Pick<HorasReais, "duracaoMin">[]): number | null {
  const regs = hs.map((h) => h.duracaoMin).filter((m): m is number => m !== null);
  return regs.length ? regs.reduce((s, m) => s + m, 0) : null;
}

/** O rótulo do tempo trabalhado (o mesmo na página, no PDF e no texto das horas) */
export const ROTULO_TEMPO_EM_SERVICO = "Tempo em serviço";

/** "5 h 43 min (pausas 1 h 38 min)"; sem pausa, só o tempo; sem início e fim, null */
export function textoTempoEmServico(h: Pick<HorasReais, "duracaoMin" | "pausasMin">): string | null {
  const t = textoDuracao(h.duracaoMin);
  if (!t) return null;
  const p = h.pausasMin ? textoDuracao(h.pausasMin) : null;
  return p ? `${t} (pausas ${p})` : t;
}
