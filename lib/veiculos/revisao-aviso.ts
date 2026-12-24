/**
 * O aviso da próxima revisão do veículo, pela data e pela quilometragem (o que chegar primeiro). A lista, os indicadores,
 * o selo da linha, o sino e as Pendências usam esta regra.
 *
 *  - vencida: a data passou ou o hodômetro alcançou a quilometragem da revisão;
 *  - próxima: a data está nos dias de aviso da empresa ou faltam até AVISO_REVISAO_KM quilômetros.
 */
export const AVISO_REVISAO_KM = 1_000;

export interface RevisaoDoVeiculo { quilometragemAtual: number | null; proximaRevisaoKm: number | null; proximaRevisaoData: Date | null }
/** `km`: a quilometragem da revisão, quando é ela que avisa; `faltam`: os quilômetros até lá (só na próxima) */
export interface AvisoRevisao { situacao: "vencida" | "proxima"; km: number | null; faltam: number | null }

/** `inicioHoje` e `limite` são os de datasAviso (lib/veiculo-listagem) */
export function avisoDaRevisao(v: RevisaoDoVeiculo, { inicioHoje, limite }: { inicioHoje: Date; limite: Date }): AvisoRevisao | null {
  const faltam = v.proximaRevisaoKm != null && v.quilometragemAtual != null ? v.proximaRevisaoKm - v.quilometragemAtual : null;
  if (faltam != null && faltam <= 0) return { situacao: "vencida", km: v.proximaRevisaoKm, faltam: null };
  if (v.proximaRevisaoData && v.proximaRevisaoData < inicioHoje) return { situacao: "vencida", km: null, faltam: null };
  if (faltam != null && faltam <= AVISO_REVISAO_KM) return { situacao: "proxima", km: v.proximaRevisaoKm, faltam };
  if (v.proximaRevisaoData && v.proximaRevisaoData < limite) return { situacao: "proxima", km: null, faltam: null };
  return null;
}
