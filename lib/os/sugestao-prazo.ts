/**
 * SUGESTÃO DE PRAZO da OS (a gaveta "Editar OS") — regra pura, sem banco. O servidor junta as amostras em
 * lib/calendario/sugestao-server.ts.
 *
 * "Quanto tempo uma OS deste tipo costuma levar?": a MÉDIA, nas últimas OS CONCLUÍDAS do mesmo tipo na
 * empresa, dos dias corridos entre o primeiro dia de visita (o menor dia agendado das atividades; sem
 * atividade com data, o início da OS) e o dia da conclusão — tudo em dias de Brasília. Com menos de 3
 * amostras a média não diz nada: vale o prazo padrão do tipo (Configurações › Tipos de OS); sem ele,
 * nenhuma sugestão.
 *
 * Prazo sugerido = dia da visita + a média arredondada para cima (0 = o próprio dia). A gaveta mostra
 * "Usar dd/mm"; nada é gravado sem a pessoa clicar e salvar.
 */
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";

/** Quantas OS concluídas entram na média (as mais recentes) */
export const AMOSTRAS_MAX = 30;
/** Abaixo disto a média não vale (cai no padrão do tipo) */
export const AMOSTRAS_MIN = 3;

export interface AmostraDeExecucao {
  /** O primeiro dia de visita (ou o início da OS) */
  inicio: Date | string | null | undefined;
  /** A conclusão da OS */
  fim: Date | string | null | undefined;
}

const DIA_MS = 864e5;
/** Dias corridos entre dois instantes, contados pelo dia de Brasília (nunca negativo) */
export function diasCorridos(inicio: Date | string, fim: Date | string): number {
  const a = diaCivilDeChave(chaveDiaBR(inicio)), b = diaCivilDeChave(chaveDiaBR(fim));
  if (!a || !b) return 0;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / DIA_MS));
}

/** A média de dias de execução, ou null com menos de AMOSTRAS_MIN amostras válidas */
export function mediaDeExecucao(amostras: readonly AmostraDeExecucao[]): { dias: number; amostras: number } | null {
  const dias = amostras.filter((a) => a.inicio && a.fim).map((a) => diasCorridos(a.inicio!, a.fim!));
  if (dias.length < AMOSTRAS_MIN) return null;
  return { dias: dias.reduce((s, d) => s + d, 0) / dias.length, amostras: dias.length };
}

export interface SugestaoDePrazo {
  /** Dias a somar ao dia da visita (0 = o próprio dia) */
  dias: number;
  motivo: string;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Prazo em dias: a média (≥ 3 amostras), senão o padrão do tipo, senão nada */
export function sugerirPrazo(o: { media: { dias: number; amostras: number } | null; diasDoTipo?: number | null }): SugestaoDePrazo | null {
  if (o.media) {
    const dias = Math.max(0, Math.ceil(o.media.dias - 1e-9));
    const em = `${o.media.amostras} OS deste tipo`;
    return { dias, motivo: dias === 0 ? `concluídas no mesmo dia, na média de ${em}` : `média de ${plural(dias, "dia", "dias")} em ${em}` };
  }
  if (o.diasDoTipo != null && Number.isInteger(o.diasDoTipo) && o.diasDoTipo >= 0) {
    const quanto = o.diasDoTipo === 0 ? "o próprio dia" : plural(o.diasDoTipo, "dia", "dias");
    return { dias: o.diasDoTipo, motivo: `prazo padrão do tipo de OS: ${quanto} (ainda sem ${AMOSTRAS_MIN} OS concluídas para a média)` };
  }
  return null;
}

/** "AAAA-MM-DD" + n dias (dia civil) */
export function somarDiasIso(dia: string, n: number): string | null {
  const d = diaCivilDeChave(dia);
  if (!d || Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + n * DIA_MS).toISOString().slice(0, 10);
}
