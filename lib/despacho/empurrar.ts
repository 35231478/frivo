/**
 * VISITA QUE ESTOUROU O HORÁRIO: a que está em andamento termina mais tarde e empurra as seguintes do mesmo técnico. Regra pura.
 *
 * A hora nova é a primeira em que ele consegue chegar: o fim da anterior mais o deslocamento, de 15 em 15 minutos. Visita que
 * já cabia no lugar não muda (o almoço ou um vão da agenda absorve o atraso). Minutos do dia, em Brasília.
 */
import { DURACAO_PADRAO_MIN, PASSO_MIN, minutosDeDeslocamento, type Ponto } from "@/lib/calendario/sugestao-horario";

export interface VisitaSeguinte { id: string; inicioMin: number; duracaoMin: number | null; local: Ponto | null }
export interface Empurrada { id: string; de: number; para: number; /** Termina depois do expediente */ fora: boolean }

export const OPCOES_TERMINA = [15, 30, 60, 120] as const;
export const TERMINA_PADRAO = 30;
const duracao = (m: number | null) => (m && m > 0 ? m : DURACAO_PADRAO_MIN);

export function empurrar(p: { terminaMin: number; local: Ponto | null; seguintes: readonly VisitaSeguinte[]; fimExpediente: number | null }): Empurrada[] {
  let livre = p.terminaMin, onde = p.local;
  const saida: Empurrada[] = [];
  for (const v of [...p.seguintes].sort((a, b) => a.inicioMin - b.inicioMin)) {
    const chega = Math.ceil((livre + minutosDeDeslocamento(onde, v.local)) / PASSO_MIN) * PASSO_MIN;
    const inicio = livre + minutosDeDeslocamento(onde, v.local) <= v.inicioMin ? v.inicioMin : chega;
    livre = inicio + duracao(v.duracaoMin); onde = v.local;
    // Depois das 23:45 não há hora neste dia: fica de fora, para trocar o dia ou o técnico
    if (inicio > v.inicioMin && inicio < 24 * 60) saida.push({ id: v.id, de: v.inicioMin, para: inicio, fora: p.fimExpediente !== null && livre > p.fimExpediente });
  }
  return saida;
}
