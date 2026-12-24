/**
 * SÉRIE E NUMERAÇÃO DO RPS/DPS (regras puras). Quem numera é o emissor (numeração automática): a nota sai com a série e o
 * próximo número do cadastro da empresa lá (nfse.config.rps.numeracao). Aqui só se lê o que está no emissor e se confere
 * o que a pessoa digitou; nada fica gravado no Frivo, para não haver dois números diferentes.
 */
export interface SerieRps { serie: string; numero: number; nacional: boolean }
export interface NumeracaoRps { series: SerieRps[]; automatica: boolean }

export const NUMERO_RPS_MAXIMO = 999_999_999;
/** A série "-" é a série vazia no emissor (prefeituras que aceitam RPS sem série) */
export const SERIE_VAZIA = "-";
export const rotuloSerieRps = (s: string) => (s === SERIE_VAZIA ? "Sem série" : s);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);

/** O que o emissor devolve em GET /empresa/{cnpj} (nfse.config.rps); fora do formato conta como sem série */
export function lerNumeracaoRps(empresa: Obj | null): NumeracaoRps {
  const rps = obj(obj(obj(empresa?.nfse)?.config)?.rps);
  const lista = Array.isArray(rps?.numeracao) ? rps.numeracao : [];
  const series = lista.flatMap((x): SerieRps[] => {
    const o = obj(x);
    const serie = typeof o?.serie === "string" || typeof o?.serie === "number" ? String(o.serie).trim() : "";
    const numero = Number(o?.numero);
    return serie && Number.isInteger(numero) && numero >= 0 ? [{ serie, numero, nacional: o?.nacional === true }] : [];
  });
  return { series, automatica: rps?.numeracaoAutomatica !== false };
}

/** Confere a série e o próximo número digitados. Padrão Nacional: a série da DPS é um número de 1 a 49999 */
export function erroNumeracaoRps(p: { serie: string; numero: number }, nacional: boolean): { campo: "serie" | "numero"; erro: string } | null {
  const serie = p.serie.trim();
  if (!serie) return { campo: "serie", erro: "Informe a série." };
  if (nacional) {
    if (!/^\d{1,5}$/.test(serie) || Number(serie) < 1 || Number(serie) > 49_999) return { campo: "serie", erro: "No Padrão Nacional, a série vai de 1 a 49999." };
  } else if (!/^(-|[A-Za-z0-9]{1,5})$/.test(serie)) return { campo: "serie", erro: "A série tem até 5 letras ou números." };
  if (!Number.isInteger(p.numero) || p.numero < 1 || p.numero > NUMERO_RPS_MAXIMO) return { campo: "numero", erro: "O próximo número vai de 1 a 999.999.999." };
  return null;
}

/* ───────── O RPS de uma emissão (editor da nota) ───────── */

/** O que a pessoa mudou no editor; vazio = o próximo número do emissor e a data de hoje */
export interface RpsDaNota { numero?: number; /** "AAAA-MM-DD" */ data?: string }

/** A série que a nota vai levar: com uma só, é ela; sem série ou com mais de uma, quem escolhe é o emissor */
export const serieDaEmissao = (n: NumeracaoRps): SerieRps | null => (n.series.length === 1 ? n.series[0] : null);

export function erroRpsDaNota(r: RpsDaNota | undefined, hoje: string): { campo: "numero" | "data"; erro: string } | null {
  if (r?.numero !== undefined && (!Number.isInteger(r.numero) || r.numero < 1 || r.numero > NUMERO_RPS_MAXIMO)) return { campo: "numero", erro: "O número vai de 1 a 999.999.999." };
  if (r?.data !== undefined) {
    const d = new Date(`${r.data}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.data) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== r.data) return { campo: "data", erro: "Informe a data." };
    if (r.data > hoje) return { campo: "data", erro: "A data não pode ser depois de hoje." };
  }
  return null;
}

/**
 * O campo `rps` da nota de ordem `i` da emissão. Numeração automática (a de sempre): só a data, porque o número novo já foi
 * posto na sequência do emissor. Desligada: o número vai na nota, em ordem. Nada mudado = sem o campo, como antes.
 */
export function rpsNoEnvio(r: RpsDaNota | undefined, n: NumeracaoRps, i: number) {
  const serie = serieDaEmissao(n);
  const comNumero = r?.numero !== undefined && !n.automatica && serie;
  if (!r?.data && !comNumero) return {};
  return { rps: {
    // Meio-dia de Brasília: a data não muda com o fuso. A competência acompanha a data do RPS
    ...(r?.data ? { dataEmissao: `${r.data}T12:00:00-03:00`, competencia: r.data } : {}),
    ...(comNumero ? { ...(serie.serie !== SERIE_VAZIA ? { serie: serie.serie } : {}), numero: r!.numero! + i } : {}),
  } };
}
