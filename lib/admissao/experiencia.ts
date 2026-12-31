/**
 * O fim do contrato de experiência. Regra pura (servidor, tela e testes).
 *
 * Os prazos são os da empresa (Configurações › Admissão digital): a experiência e a prorrogação, em dias corridos. O dia da
 * admissão é o 1º dia, então 45 dias a partir do dia 1 terminam no dia 45. Zero = a empresa não usa aquele período.
 */
import { chaveDiaCivil, diasAteDiaCivil } from "@/lib/fuso";

/** Quantos dias antes do fim o colaborador entra no painel e no sino */
export const AVISO_EXPERIENCIA_DIAS = 15;

export type PeriodoExperiencia = "EXPERIENCIA" | "PRORROGACAO";
export interface PrazosExperiencia { experienciaDias: number; experienciaProrrogacaoDias: number }
export interface FimDaExperiencia { periodo: PeriodoExperiencia; dias: number; fim: Date; faltam: number }

export const ROTULO_PERIODO: Record<PeriodoExperiencia, string> = { EXPERIENCIA: "Experiência", PRORROGACAO: "Prorrogação" };

const ultimoDia = (admissao: Date, dias: number) => new Date(Date.parse(`${chaveDiaCivil(admissao)}T00:00:00Z`) + (dias - 1) * 86_400_000);

/** O próximo fim, se já está na janela do aviso. O que já terminou não volta: ou valeu a prorrogação, ou virou prazo indeterminado. */
export function fimDaExperiencia(admissao: Date | null | undefined, p: PrazosExperiencia, agora: Date = new Date()): FimDaExperiencia | null {
  if (!admissao || !(p.experienciaDias > 0)) return null;
  const total = p.experienciaDias + Math.max(0, p.experienciaProrrogacaoDias);
  const fins: [PeriodoExperiencia, number][] = [["EXPERIENCIA", p.experienciaDias]];
  if (total > p.experienciaDias) fins.push(["PRORROGACAO", total]);
  for (const [periodo, dias] of fins) {
    const fim = ultimoDia(admissao, dias), faltam = diasAteDiaCivil(fim, agora)!;
    if (faltam >= 0) return faltam <= AVISO_EXPERIENCIA_DIAS ? { periodo, dias, fim, faltam } : null;
  }
  return null;
}

export const textoFaltam = (faltam: number) => (faltam === 0 ? "Termina hoje" : faltam === 1 ? "Termina amanhã" : `Termina em ${faltam} dias`);
