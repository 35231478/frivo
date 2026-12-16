/**
 * Anotação do Edione (varredura operacional, PR 3): filtro de situação Parado e Atenção na lista de equipamentos.
 * Puro (tela e servidor). A consulta da situação atual fica em lib/equipamento/situacao-atual.
 */
import type { SituacaoEquipamento } from "@/lib/relatorio-os/situacao";

/** O que o filtro aceita na URL (`?situacao=`) */
export const FILTROS_SITUACAO = ["parado", "atencao", "defeito"] as const;
export type FiltroSituacao = (typeof FILTROS_SITUACAO)[number];

export const ROTULO_FILTRO_SITUACAO: Record<FiltroSituacao, string> = {
  parado: "Parado",
  atencao: "Atenção",
  defeito: "Parado ou Atenção",
};

/** As situações gravadas que cada filtro pega */
export const SITUACOES_DO_FILTRO: Record<FiltroSituacao, readonly SituacaoEquipamento[]> = {
  parado: ["PARADO"],
  atencao: ["COM_RESTRICAO"],
  defeito: ["PARADO", "COM_RESTRICAO"],
};

export const lerFiltroSituacao = (v: string): FiltroSituacao | "" =>
  (FILTROS_SITUACAO as readonly string[]).includes(v) ? (v as FiltroSituacao) : "";

/** Os ids que o filtro pega, a partir do mapa da situação atual (id → situação) */
export const idsDoFiltroSituacao = (mapa: ReadonlyMap<string, SituacaoEquipamento>, filtro: FiltroSituacao): string[] =>
  [...mapa].filter(([, s]) => SITUACOES_DO_FILTRO[filtro].includes(s)).map(([id]) => id);
