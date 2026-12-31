/**
 * O EXPEDIENTE DO COLABORADOR agora: fora dele, a localização não é lida, guardada nem mostrada (Operações › Mapa).
 * Regra pura, a mesma no servidor e no app.
 *
 *  - Férias e afastado: sempre fora.
 *  - A jornada do cadastro (as faixas, com a que passa da meia-noite). No intervalo nada novo é guardado; a última
 *    posição, de dentro do expediente, continua no mapa com o horário dela.
 *  - Sem jornada, ou com a escala escrita ("12x36"), que não diz se hoje é dia de trabalho: o horário comercial da empresa.
 *  - Feriado (nacional ou da empresa): fora.
 *  - Em serviço conta como expediente mesmo depois da hora: visita em andamento, sem pausa, ou o "A caminho" e o
 *    "Cheguei" recentes. A visita esquecida em andamento não: passou do limite, volta a valer a jornada.
 */
import { DIAS_SEMANA, faixasDoColaborador, minutosDaHora } from "@/lib/colaborador/jornada";
import { ehFeriado, expedienteDoDia, horaDeMinutos, type Expediente, type Jornada } from "@/lib/atendimento/prazo";
import { chaveDiaBR, horaBR } from "@/lib/fuso";

export interface QuemTrabalha {
  statusColaborador: string;
  jornadaFaixas?: unknown; jornadaEntrada?: string | null; jornadaSaida?: string | null; jornadaDias?: readonly string[] | null; jornadaEscala?: string | null;
}
export interface SituacaoExpediente {
  estado: "DENTRO" | "INTERVALO" | "FORA";
  /** Fora: por quê ("férias", "feriado", "não trabalha no dia", "expediente das 07:30 às 17:30"); dentro, vazio */
  motivo: string | null;
}

/** O que ler do colaborador */
export const SELECT_EXPEDIENTE = {
  statusColaborador: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true,
} as const;

/** Até quando a visita em andamento, ou o "A caminho" e o "Cheguei" sem início, contam como serviço */
export const LIMITE_EM_SERVICO_MS = 12 * 3_600_000;
export const LIMITE_DESLOCAMENTO_MS = 4 * 3_600_000;

const DENTRO: SituacaoExpediente = { estado: "DENTRO", motivo: null };
const fora = (motivo: string): SituacaoExpediente => ({ estado: "FORA", motivo });
const DIA_MIN = 24 * 60;
const diaSemana = (dia: string) => DIAS_SEMANA[(new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7] as string;
const vespera = (dia: string) => new Date(Date.parse(`${dia}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const textoDoDia = (e: Expediente) => `expediente das ${horaDeMinutos(e.inicio % DIA_MIN)} às ${horaDeMinutos(e.fim % DIA_MIN)}`;

/** A situação pela jornada, sem olhar o serviço em curso */
export function situacaoDoExpediente(p: QuemTrabalha, comercial: Jornada, quando: Date): SituacaoExpediente {
  if (p.statusColaborador === "FERIAS") return fora("férias");
  if (p.statusColaborador === "AFASTADO") return fora("afastado");
  const dia = chaveDiaBR(quando), agora = minutosDaHora(horaBR(quando))!;
  const feriado = (d: string) => !!comercial.feriados && ehFeriado(d, comercial.feriados);
  const faixas = p.jornadaEscala ? [] : faixasDoColaborador(p).filter((f) => f.dias.length && minutosDaHora(f.entrada) !== null && minutosDaHora(f.saida) !== null);

  if (!faixas.length) {
    const e = expedienteDoDia(comercial, dia);
    if (!e) return fora(feriado(dia) ? "feriado" : "não trabalha no dia");
    return agora >= e.inicio && agora < e.fim ? DENTRO : fora(textoDoDia(e));
  }

  // A faixa de hoje e a de ontem que passou da meia-noite
  let deHoje: Expediente | null = null;
  for (const [d, min] of [[dia, agora], [vespera(dia), agora + DIA_MIN]] as const) {
    if (feriado(d)) continue;
    for (const f of faixas) {
      if (!(f.dias as readonly string[]).includes(diaSemana(d))) continue;
      const inicio = minutosDaHora(f.entrada)!, s = minutosDaHora(f.saida)!, fim = s <= inicio ? s + DIA_MIN : s;
      if (d === dia) deHoje = { inicio, fim };
      if (min < inicio || min >= fim) continue;
      const noDia = (h: string | null) => { const m = minutosDaHora(h); return m === null ? null : m < inicio ? m + DIA_MIN : m; };
      const de = noDia(f.intervaloInicio), ate = noDia(f.intervaloFim);
      return de !== null && ate !== null && min >= de && min < ate ? { estado: "INTERVALO", motivo: null } : DENTRO;
    }
  }
  if (deHoje) return fora(textoDoDia(deHoje));
  return fora(feriado(dia) ? "feriado" : "não trabalha no dia");
}

export interface VisitaEmServico {
  iniciadaEm: Date | null; concluidaEm: Date | null; pausada: boolean;
  /** OS reaberta: a retomada. Até ela ninguém estava em serviço */
  retomadaEm?: Date | null;
  /** O último "A caminho" ou "Cheguei" */
  ultimoToqueEm: Date | null;
}

/** Estava em serviço na hora? Visita em andamento sem pausa, ou deslocamento recente ainda sem início */
export function emServico(visitas: readonly VisitaEmServico[], quando: Date): boolean {
  const t = quando.getTime();
  const dentroDe = (d: Date | null, limite: number) => !!d && d.getTime() <= t && t - d.getTime() <= limite;
  return visitas.some((v) => {
    if (v.concluidaEm && v.concluidaEm.getTime() <= t) return false;
    if (v.iniciadaEm && v.iniciadaEm.getTime() <= t) return !v.pausada && dentroDe(v.retomadaEm ?? v.iniciadaEm, LIMITE_EM_SERVICO_MS);
    return dentroDe(v.ultimoToqueEm, LIMITE_DESLOCAMENTO_MS);
  });
}

/** A situação que vale: a jornada ou, fora dela, o serviço em curso. Férias e afastado não mudam. */
export function expedienteAgora(p: QuemTrabalha, comercial: Jornada, visitas: readonly VisitaEmServico[], quando: Date): SituacaoExpediente {
  const s = situacaoDoExpediente(p, comercial, quando);
  if (s.estado === "DENTRO" || p.statusColaborador === "FERIAS" || p.statusColaborador === "AFASTADO") return s;
  return emServico(visitas, quando) ? DENTRO : s;
}

/** O que o app leva para decidir sozinho, sem sinal: a jornada, o horário da empresa e os feriados próximos */
export interface ExpedienteNoAparelho { quem: QuemTrabalha; comercial: (Expediente | null)[]; feriados: string[] }

/** No aparelho: a leitura automática (abrir, sincronizar, a cada 5 min) só acontece dentro do expediente */
export function dentroNoAparelho(e: ExpedienteNoAparelho | null | undefined, quando: Date): boolean {
  if (!e) return true; // página guardada de antes: o servidor decide
  const comercial = Object.assign([...e.comercial], { feriados: { datas: new Set(e.feriados), todoAno: new Set<string>() } }) as Jornada;
  return situacaoDoExpediente(e.quem, comercial, quando).estado === "DENTRO";
}
