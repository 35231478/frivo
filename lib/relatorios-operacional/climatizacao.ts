/** RELATÓRIOS DO OPERACIONAL › CLIMATIZAÇÃO: as situações e os meses do PMOC. Puro (serve ao servidor e à tela). */
import { chaveDiaBR } from "@/lib/fuso";
import type { Periodo } from "@/lib/periodo";
import type { SituacaoExecucao } from "@/lib/pmoc-cumprimento";

/** As situações da manutenção que aparecem (a cancelada antes da data não conta, como no documento do PMOC) */
export const SITUACOES_PMOC = ["REALIZADA", "ATRASADA", "NAO_REALIZADA", "PREVISTA"] as const satisfies readonly SituacaoExecucao[];
export type SituacaoPmoc = (typeof SITUACOES_PMOC)[number];
export const lerSituacaoPmoc = (v: string | null | undefined): SituacaoPmoc | null => SITUACOES_PMOC.find((s) => s === v) ?? null;
/** No plural, como os cartões */
export const ROTULO_PMOC: Record<SituacaoPmoc, string> = { REALIZADA: "Feitas", ATRASADA: "Atrasadas", NAO_REALIZADA: "Não realizadas", PREVISTA: "Previstas" };

const DIA_MS = 86_400_000;
/**
 * O PMOC é por mês: período de até 31 dias mostra o mês em que ele termina ("Últimos 7 dias" mostra o mês de hoje); maior,
 * os meses inteiros que ele toca. Sem fim, vai até o mês de hoje.
 */
export function mesesDoPmoc(dias: Periodo["dias"], agora: Date): { de: string | null; ate: string } {
  const fim = dias?.ate ?? chaveDiaBR(agora), ate = fim.slice(0, 7);
  if (!dias?.de) return { de: null, ate };
  const curto = Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${dias.de}T00:00:00Z`) < 31 * DIA_MS;
  return { de: curto ? ate : dias.de.slice(0, 7), ate };
}
