/**
 * Fechar mês do custo de pessoal (auditoria 05/12, D13 / F18): qualquer mês passado ou o atual (no calendário de
 * Brasília). Mês futuro é recusado. Fechar de novo um mês já fechado refaz a foto, como sempre.
 *
 * Regra pura para a tela (escolher "Outro mês"). A rota app/api/folha/fechar-mes já aceitava mês passado e recusa o
 * futuro com a MESMA conta e as MESMAS frases (o teste decisoes-caixa confere); ela fica intocada de propósito
 * (guarda da Leva 8C: a rota de fechar o mês continua como no master).
 */
import { competenciaValida } from "@/lib/folha/calculo";

export const MSG_COMPETENCIA_INVALIDA = "Competência inválida. Confira o mês e o ano.";
export const MSG_MES_FUTURO = "Mês futuro não pode ser fechado. Escolha o mês atual ou um anterior.";

/** Por que não dá para fechar `competencia` ("AAAA-MM") quando o mês atual é `atual`; null = pode fechar */
export function motivoNaoFecharMes(competencia: string, atual: string): string | null {
  if (!competenciaValida(competencia)) return MSG_COMPETENCIA_INVALIDA;
  if (competencia > atual) return MSG_MES_FUTURO;
  return null;
}
