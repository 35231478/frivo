/**
 * O "Formatar" do relatório personalizado (diferenças do Conta Azul, linha 180), regras puras: as casas decimais, o R$, o
 * separador de milhar e o destaque de cada coluna de valor. Só muda como o número aparece: a soma, a ordem e o que vai
 * na planilha e no CSV continuam sendo o valor inteiro.
 */
export const CORES_DESTAQUE = ["vermelho", "verde", "amarelo"] as const;
export type CorDestaque = (typeof CORES_DESTAQUE)[number];
export const OPERADORES_DESTAQUE = ["maior", "menor"] as const;
export type OperadorDestaque = (typeof OPERADORES_DESTAQUE)[number];

export interface FormatoColuna {
  /** 0 a 3; sem escolha, o do tipo da coluna (o dinheiro com 2) */
  casas?: number;
  moeda?: true;
  semMilhar?: true;
  destaque?: { op: OperadorDestaque; valor: number; cor: CorDestaque };
}
export type Formatos = Readonly<Record<string, FormatoColuna>>;
export const CASAS = [0, 1, 2, 3] as const;

type TipoNumero = "valor" | "numero" | "percentual";
const CASAS_DO_TIPO: Record<TipoNumero, readonly [number, number]> = { valor: [2, 2], percentual: [1, 1], numero: [0, 3] };

/** O número com o formato da coluna; o dinheiro negativo com o sinal antes do R$ */
export function numeroFormatado(v: number, tipo: TipoNumero, f?: FormatoColuna): string {
  const [min, max] = f?.casas !== undefined ? [f.casas, f.casas] : CASAS_DO_TIPO[tipo];
  const n = Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: !f?.semMilhar });
  // O que arredonda para zero não leva sinal ("0", não "-0")
  const sinal = v < 0 && /[1-9]/.test(n) ? "-" : "";
  return `${sinal}${tipo === "valor" && f?.moeda ? "R$ " : ""}${n}${tipo === "percentual" ? "%" : ""}`;
}

export function corDoDestaque(v: string | number | null | undefined, f?: FormatoColuna): CorDestaque | null {
  const d = f?.destaque;
  return d && typeof v === "number" && (d.op === "maior" ? v > d.valor : v < d.valor) ? d.cor : null;
}

/** O formato de número da planilha; null = o do tipo da coluna */
export function codigoDaPlanilha(tipo: TipoNumero, f?: FormatoColuna): string | null {
  if (!f || (f.casas === undefined && !f.moeda && !f.semMilhar)) return null;
  const casas = f.casas ?? CASAS_DO_TIPO[tipo][0], decimais = casas ? `.${"0".repeat(casas)}` : "";
  const n = `${f.semMilhar ? "0" : "#,##0"}${decimais}`;
  return tipo === "valor" && f.moeda ? `"R$ "${n};-"R$ "${n}` : n;
}

/** Sem nada escolhido, a coluna sai da lista */
export function limparFormatos(formatos: Formatos | null | undefined, colunas: readonly string[]): Record<string, FormatoColuna> | undefined {
  const r = Object.fromEntries(Object.entries(formatos ?? {}).filter(([id, f]) => colunas.includes(id) && (f.casas !== undefined || f.moeda || f.semMilhar || f.destaque)));
  return Object.keys(r).length ? r : undefined;
}

/* No endereço (`fmt`): "liquido~c0~m~s~maior1000-verde;aberto~c1" */
export function formatosParaUrl(formatos: Formatos | null | undefined): string {
  return Object.entries(formatos ?? {}).map(([id, f]) => [
    id, ...(f.casas !== undefined ? [`c${f.casas}`] : []), ...(f.moeda ? ["m"] : []), ...(f.semMilhar ? ["s"] : []),
    ...(f.destaque ? [`${f.destaque.op}${f.destaque.valor}-${f.destaque.cor}`] : []),
  ].join("~")).join(";");
}
export function formatosDaUrl(v: string | null | undefined): Record<string, FormatoColuna> | undefined {
  const r: Record<string, FormatoColuna> = {};
  for (const parte of (v ?? "").slice(0, 2000).split(";")) {
    const [id, ...marcas] = parte.split("~");
    if (!/^[\w-]{1,40}$/.test(id)) continue;
    const f: FormatoColuna = {};
    for (const m of marcas) {
      if (/^c[0-3]$/.test(m)) f.casas = Number(m[1]);
      else if (m === "m") f.moeda = true;
      else if (m === "s") f.semMilhar = true;
      else {
        const d = /^(maior|menor)(-?\d{1,12}(?:\.\d{1,3})?)-(vermelho|verde|amarelo)$/.exec(m);
        if (d) f.destaque = { op: d[1] as OperadorDestaque, valor: Number(d[2]), cor: d[3] as CorDestaque };
      }
    }
    if (Object.keys(f).length) r[id] = f;
  }
  return Object.keys(r).length ? r : undefined;
}
