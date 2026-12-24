/**
 * QUEM ESTÁ FORA NUM DIA, pelo cadastro do colaborador: férias, afastado ou dia em que a jornada dele não trabalha. A mesma
 * conta para a pergunta "quem está livre?" (lib/operacao/pessoas-do-dia-server), a Linha do tempo e a Agenda.
 * Com escala (12x36) ou sem jornada, o cadastro não diz se a pessoa trabalha no dia: não é ausência.
 */
import { DIAS_SEMANA, faixasDoColaborador } from "@/lib/colaborador/jornada";

type ComJornada = Parameters<typeof faixasDoColaborador>[0] & { statusColaborador: string; jornadaEscala: string | null };

/** O que ler do colaborador para saber */
export const SELECT_AUSENCIA = {
  statusColaborador: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true,
} as const;

export function motivoDaAusencia(p: ComJornada, dia: string): string | null {
  if (p.statusColaborador === "FERIAS") return "férias";
  if (p.statusColaborador === "AFASTADO") return "afastado";
  const diaSemana = DIAS_SEMANA[(new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7];
  const faixas = p.jornadaEscala ? [] : faixasDoColaborador(p);
  if (faixas.length && !faixas.some((f) => (f.dias as readonly string[]).includes(diaSemana))) return "não trabalha no dia";
  return null;
}
