/**
 * Contas de outro sistema sem a coluna de competência: a data de emissão vale como competência (decisão da coordenação,
 * 01/01/2027). Os nomes vão no fim dos apelidos: com a coluna de competência na planilha, vale a dela. A conferência diz
 * de onde veio a data e deixa trocar para o vencimento.
 * Exceção: a receita com número de contrato segue o vencimento. A mensalidade de janeiro emitida em 28/12 fica em janeiro;
 * ligada a dezembro, janeiro seria cobrado de novo.
 */
import type { Celula } from "@/lib/folha/planilha";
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

/** A emissão está valendo como competência: nessa planilha, a receita com contrato segue o vencimento */
export const emissaoVale = (ligar: LigacaoColunas, colunas: readonly ColunaImportacao[]) => {
  const emissao = emissaoNoLugarDaCompetencia(ligar, colunas);
  return !!emissao && ligar.ligadas[COMPETENCIA] === emissao;
};
/** Receita com contrato, sem coluna de competência: a data vazia faz valer o vencimento */
export function mensalidadePeloVencimento(ligar: LigacaoColunas, colunas: readonly ColunaImportacao[], ehReceita: (v: Record<string, Celula>) => boolean = () => true) {
  const vale = emissaoVale(ligar, colunas);
  return (v: Record<string, Celula>) => { if (vale && String(v.contrato ?? "").trim() && ehReceita(v)) v[COMPETENCIA] = null; };
}
