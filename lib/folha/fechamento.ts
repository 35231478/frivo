/**
 * Fechar mês do custo de pessoal (auditoria 05/12, D13 / F18): qualquer mês passado ou o atual (no calendário de
 * Brasília). Mês futuro é recusado. Fechar de novo um mês já fechado refaz a foto, como sempre.
 *
 * Regra pura: o seletor de mês da Folha do mês, a prévia, o vale e o Gerar. A rota app/api/folha/fechar-mes faz a MESMA
 * conta com as MESMAS frases (o teste decisoes-caixa confere).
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
