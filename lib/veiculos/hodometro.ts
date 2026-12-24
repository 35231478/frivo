/**
 * O HODÔMETRO do veículo: a quilometragem informada no checklist diário. Funções puras, usadas no app, no escritório e no
 * relatório de veículos.
 */

/** O maior número que um hodômetro mostra, com folga: sete dígitos */
export const KM_MAXIMO = 9_999_999;

/** "45.230", "45230" ou "45230 km" → 45230; vazio, letra ou número fora do limite → null */
export function lerKm(texto: string | null | undefined): number | null {
  const d = (texto ?? "").replace(/km/i, "").replace(/[.\s]/g, "");
  if (!/^\d{1,7}$/.test(d)) return null;
  const n = Number(d);
  return n <= KM_MAXIMO ? n : null;
}

export const textoKm = (km: number) => `${km.toLocaleString("pt-BR")} km`;

/** O aviso quando a leitura é menor que a anterior; não impede o envio (painel trocado, leitura antiga errada) */
export function avisoKmMenor(km: number | null | undefined, anterior: number | null | undefined): string | null {
  return km != null && anterior != null && km < anterior ? `Menor que a leitura anterior: ${textoKm(anterior)}.` : null;
}

export interface LeituraHodometro { km: number; noPeriodo: boolean }

/**
 * Os quilômetros rodados no período: da última leitura antes dele (sem ela, a primeira do período) até a última do período.
 * As leituras vêm em ordem de data. null = não dá para calcular: menos de duas leituras, ou a última menor que a primeira.
 */
export function kmRodados(leituras: readonly LeituraHodometro[]): number | null {
  const dentro = leituras.filter((l) => l.noPeriodo);
  if (!dentro.length) return null;
  const antes = leituras.filter((l) => !l.noPeriodo).at(-1);
  if (!antes && dentro.length < 2) return null;
  const total = dentro.at(-1)!.km - (antes ?? dentro[0]).km;
  return total >= 0 ? total : null;
}

/** A soma dos veículos que têm o número; null = nenhum tem */
export function somaKm(kms: readonly (number | null)[]): number | null {
  const com = kms.filter((k): k is number => k != null);
  return com.length ? com.reduce((s, k) => s + k, 0) : null;
}
