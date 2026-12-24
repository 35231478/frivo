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

/** Mais que isto por dia desde a última leitura é número digitado errado (um dígito a mais ou trocado) */
export const KM_MAXIMO_POR_DIA = 2_000;

/** Uma leitura; `dia` é o dia civil ("2026-12-24"). Sem o dia, conta um dia entre uma e outra */
export interface LeituraKm { km: number; dia?: string | null }

/** Por que a leitura não segue a anterior: menor que ela, ou alta demais para os dias que passaram; null = segue */
function foraDaSequencia(l: LeituraKm, anterior: LeituraKm): "menor" | "salto" | null {
  if (l.km < anterior.km) return "menor";
  const dias = l.dia && anterior.dia ? Math.round((Date.parse(l.dia) - Date.parse(anterior.dia)) / 86_400_000) : 1;
  return l.km - anterior.km > KM_MAXIMO_POR_DIA * Math.max(dias, 1) ? "salto" : null;
}

/**
 * O aviso da leitura menor que a anterior ou alta demais. Não impede o envio (painel trocado, leitura antiga errada).
 * Sem o dia da anterior (a do cadastro do veículo), só a menor avisa.
 */
export function avisoKm(l: LeituraKm | null | undefined, anterior: LeituraKm | null | undefined): string | null {
  if (!l || !anterior) return null;
  const fora = foraDaSequencia(l, anterior);
  if (fora === "menor") return `Menor que a leitura anterior: ${textoKm(anterior.km)}.`;
  return fora === "salto" && anterior.dia ? `Muito acima da leitura anterior: ${textoKm(anterior.km)}.` : null;
}

/** Os trechos da sequência: cada leitura (em ordem de data) com o trecho dela; null = fora da sequência, a conferir */
export function trechosDasLeituras(leituras: readonly LeituraKm[]): (number | null)[] {
  let ultima: LeituraKm | null = null, trecho = 0;
  return leituras.map((l, i) => {
    if (ultima && foraDaSequencia(l, ultima)) {
      // A de outro dia segue esta e não a de antes: o painel foi trocado, ou a errada era a anterior. Começa outro trecho
      const seguinte = leituras.slice(i + 1).find((x) => !l.dia || x.dia !== l.dia);
      if (!seguinte || foraDaSequencia(seguinte, l) || !foraDaSequencia(seguinte, ultima)) return null;
      trecho++;
    }
    ultima = l;
    return trecho;
  });
}

/** A última leitura que segue a sequência: a quilometragem atual do veículo */
export function ultimaValida<T extends LeituraKm>(leituras: readonly T[]): T | null {
  const trechos = trechosDasLeituras(leituras);
  return leituras.filter((_, i) => trechos[i] !== null).at(-1) ?? null;
}

export interface LeituraHodometro extends LeituraKm { noPeriodo: boolean }

/**
 * Os quilômetros rodados no período: da última leitura antes dele (sem ela, a primeira do período) até a última do período.
 * As leituras vêm em ordem de data. A leitura fora da sequência não entra na conta, e o painel trocado soma os dois trechos.
 * null = não dá para calcular: menos de duas leituras que sirvam.
 */
export function kmRodados(leituras: readonly LeituraHodometro[]): number | null {
  const trechos = trechosDasLeituras(leituras);
  const validas = leituras.map((l, i) => ({ ...l, trecho: trechos[i] })).filter((l) => l.trecho !== null);
  const dentro = validas.filter((l) => l.noPeriodo);
  const contam = [...validas.filter((l) => !l.noPeriodo).slice(-1), ...dentro];
  if (!dentro.length || contam.length < 2) return null;
  return contam.reduce((s, l, i) => s + (i && contam[i - 1].trecho === l.trecho ? l.km - contam[i - 1].km : 0), 0);
}

/** A soma dos veículos que têm o número; null = nenhum tem */
export function somaKm(kms: readonly (number | null)[]): number | null {
  const com = kms.filter((k): k is number => k != null);
  return com.length ? com.reduce((s, k) => s + k, 0) : null;
}
