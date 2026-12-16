/**
 * FICHA DA OS, parte 5b — a fila A FATURAR (proposta, seção 3.9). Regras puras.
 *
 * A fila de quem fatura (Financeiro › Medições e faturamento): as OS concluídas com algo a cobrar que ainda não
 * entraram em nenhuma medição viva. Ela aparece em Pendências e no sino com a contagem e o valor ("OS a faturar 4 ·
 * R$ 6.840,00"), não um aviso por OS; o número só baixa quando a OS é faturada. No sino, a fila fica na lista, fora
 * do número vermelho (é uma fila de trabalho, não um aviso novo).
 *
 * Começa em `conferencia_desde` (a mesma data da etapa A conferir): a fila não nasce cheia com as OS antigas que a
 * empresa faturou fora do Frivo. Com a etapa A conferir ligada e "Faturar espera a conferência", a OS que espera a
 * conferência ainda não está a faturar:
 *  - modo TODAS (padrão): toda concluída com algo a cobrar passa pela conferência, então a fila são as CONFERIDAS;
 *  - modo DESTAQUE: só as com destaque passam por ela, então saem da fila as que estão na fila A conferir;
 *  - etapa desligada ou "Faturar espera" desligado: TODAS as concluídas com algo a cobrar.
 */
import type { EtapaConferir } from "@/lib/os/conferencia";

export type ModoFilaFaturar = "CONFERIDAS" | "SEM_AS_A_CONFERIR" | "TODAS";

export function modoFilaFaturar(etapa: EtapaConferir): ModoFilaFaturar {
  if (!etapa.ligada || !etapa.faturarEspera) return "TODAS";
  return etapa.quais === "TODAS" ? "CONFERIDAS" : "SEM_AS_A_CONFERIR";
}

/** O filtro da lista de OS (`/ordens?faturar=os`) */
export const FILTRO_A_FATURAR = "os";
export const ROTULO_OS_A_FATURAR = "OS a faturar";
export const DICA_OS_A_FATURAR =
  "OS concluídas com algo a cobrar, ainda sem fatura nem medição. Com a conferência ligada, entram depois de conferidas.";
/** A lista já filtrada, sem o recorte do período (a fila não depende da data agendada) */
export const URL_OS_A_FATURAR = `/ordens?faturar=${FILTRO_A_FATURAR}&periodo=todos`;
/** Uma OS só: a seção Valores dela, onde fica o Faturar */
export const urlDaOsAFaturar = (id: string) => `/ordens/${id}?aba=financeiro`;

export interface FilaAFaturar { osAFaturar: number; osAFaturarTotal: number; osAFaturarOsId: string | null }
export const SEM_OS_A_FATURAR: FilaAFaturar = { osAFaturar: 0, osAFaturarTotal: 0, osAFaturarOsId: null };

/** O que a fila mostra a partir das OS dela (na ordem da fila) e do valor a cobrar de cada uma */
export function resumoDaFila(ids: readonly string[], valorPorOs: ReadonlyMap<string, number>): FilaAFaturar {
  const total = ids.reduce((s, id) => s + (valorPorOs.get(id) ?? 0), 0);
  return { osAFaturar: ids.length, osAFaturarTotal: Math.round(total * 100) / 100, osAFaturarOsId: ids.length === 1 ? ids[0] : null };
}
