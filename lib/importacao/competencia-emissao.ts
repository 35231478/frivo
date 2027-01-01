/**
 * Contas de outro sistema sem a coluna de competência: a data de emissão vale como competência (decisão da coordenação,
 * 01/01/2027). Os nomes vão no fim dos apelidos: com a coluna de competência na planilha, vale a dela. A conferência diz
 * de onde veio a data e deixa trocar para o vencimento.
 */
import { normalizar, type ColunaImportacao, type LigacaoColunas } from "@/lib/importacao/motor";

export const COMPETENCIA = "data_de_competencia";
export const APELIDOS_EMISSAO = ["emissao", "data_de_emissao", "data_emissao", "data_da_emissao", "dt_emissao", "emitido_em", "emitida_em"];

const ehEmissao = (cabecalho: string) => APELIDOS_EMISSAO.includes(normalizar(cabecalho));

/** A coluna de emissão da planilha quando é ela que dá (ou pode dar) a competência; null = a planilha tem a de competência */
export function emissaoNoLugarDaCompetencia(ligar: LigacaoColunas, colunas: readonly ColunaImportacao[]): string | null {
  const c = colunas.find((x) => x.chave === COMPETENCIA);
  const emissao = ligar.cabecalho.find(ehEmissao);
  if (!c || !emissao) return null;
  const propria = new Set([c.chave, normalizar(c.titulo), ...(c.apelidos ?? []).filter((a) => !APELIDOS_EMISSAO.includes(a))]);
  return ligar.cabecalho.some((h) => propria.has(normalizar(h))) ? null : emissao;
}
