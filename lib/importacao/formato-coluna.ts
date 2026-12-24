/**
 * O que só se vê olhando a COLUNA INTEIRA da planilha (puro): a data americana e o valor com ponto.
 *
 * "12/25/2026" sozinha já é erro. O perigo é a vizinha "03/04/2026": lida como 3 de abril, entraria trocada e sem
 * nenhum erro. Se a coluna tem uma data que só existe em mês/dia/ano, as que servem dos dois jeitos também viram erro.
 * O mesmo com "1.250" (mil duzentos e cinquenta, ou um vírgula vinte e cinco) ao lado de "980.50".
 */
import type { Celula } from "@/lib/folha/planilha";

export type TipoColuna = "data" | "valor";

const dois = (n: number) => String(n).padStart(2, "0");
const barras = (v: Celula) => { const m = typeof v === "string" ? /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[T ,].*)?$/.exec(v) : null; return m ? { a: +m[1], b: +m[2], ano: m[3] } : null; };
/** A data só existe em mês/dia/ano (12/25/2026)? Devolve como ela fica em dd/mm/aaaa */
export function dataAmericana(v: Celula): string | null {
  const d = barras(v);
  return d && d.b > 12 && d.b <= 31 && d.a >= 1 && d.a <= 12 ? `${dois(d.b)}/${dois(d.a)}/${d.ano.length === 2 ? `20${d.ano}` : d.ano}` : null;
}
/** A data só existe em dia/mês/ano (25/12/2026), escrita ou na célula de data do Excel */
function dataBrasileira(v: Celula): boolean {
  const d = barras(v);
  if (d) return d.a > 12 && d.b <= 12;
  return typeof v === "number" && v >= 30000 && v <= 80000 && new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).getUTCDate() > 12;
}
/** Dia e mês até 12 (e diferentes): serve nos dois formatos. A célula de data do Excel (número) também: ele inverte ao abrir. */
function dataAmbigua(v: Celula): string | null {
  const d = barras(v);
  if (d) return d.a <= 12 && d.b <= 12 && d.a !== d.b ? String(v).trim() : null;
  if (typeof v !== "number" || v < 30000 || v > 80000) return null;
  const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000);
  const [dia, mes] = [dt.getUTCDate(), dt.getUTCMonth() + 1];
  return dia <= 12 && dia !== mes ? `${dois(dia)}/${dois(mes)}/${dt.getUTCFullYear()}` : null;
}

const limpo = (v: Celula) => (typeof v === "string" ? v.replace(/^\s*-?\s*R\$\s*/i, "").replace(/\s/g, "").replace(/^-/, "") : "");
/** Só pode ser ponto decimal: 1250.50, 1,250.00 */
const valorAmericano = (v: Celula) => /^\d+\.\d{1,2}$/.test(limpo(v)) || /^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(limpo(v));
/** 1.250 ou 1,250: três algarismos depois do único separador */
const valorAmbiguo = (v: Celula) => /^[1-9]\d{0,2}[.,]\d{3}$/.test(limpo(v));

/** Os erros de formato de uma coluna, pela posição da célula em `celulas` */
export function errosDeFormato(tipo: TipoColuna, titulo: string, celulas: Celula[]): Map<number, string> {
  const erros = new Map<number, string>();
  if (tipo === "data") {
    // Mais datas que só existem em dia/mês/ano do que em mês/dia/ano: a americana é um erro de digitação isolado
    const americanas = celulas.filter((v) => dataAmericana(v)).length;
    if (!americanas || celulas.filter(dataBrasileira).length > americanas) return erros;
    celulas.forEach((v, i) => {
      const d = dataAmbigua(v);
      if (d) erros.set(i, `${titulo}: “${d}” pode estar com dia e mês trocados, porque a coluna tem datas em mês/dia/ano. Escreva todas em dd/mm/aaaa.`);
    });
    return erros;
  }
  const americano = celulas.some(valorAmericano);
  celulas.forEach((v, i) => {
    if (!valorAmbiguo(v)) return;
    const t = limpo(v), inteiro = t.replace(/[.,]/, "");
    // Só o ponto e nenhum valor com ponto decimal na coluna: é o milhar brasileiro (1.250 = mil duzentos e cinquenta)
    if (t.includes(".") && !americano) return;
    erros.set(i, `${titulo}: “${String(v).trim()}” pode ser lido de dois jeitos. Escreva com os centavos: ${inteiro},00 ou ${t.replace(".", ",").replace(/0$/, "")}.`);
  });
  return erros;
}

/**
 * O valor foi lido e entendido, e uma regra o recusou: a data que ainda não chegou, o contrato que já está no Frivo, o
 * número repetido, o cliente que ainda não foi importado. A coluna é a certa: dizer que está trocada manda a pessoa mexer no que não tem defeito.
 */
const VALOR_LIDO = /data futura|antes da data de início|já está no Frivo|já existe|já cadastrad|repetid|duplicad|Importe [^.]+ antes/i;

/** Uma coluna em que quase toda linha não pôde ser LIDA está, quase sempre, ligada à coluna errada da planilha */
export interface ErrosDaColuna { coluna: string; linhas: number; trocada: boolean }
/** Os erros agrupados pela coluna ("cnpj_cpf: …"), da que mais falha para a que menos falha */
export function errosPorColuna(linhas: { status: string; erros: string[] }[], titulos: string[]): ErrosDaColuna[] {
  const uteis = linhas.filter((l) => l.status !== "fora").length;
  const conta = new Map<string, number>(), ilegiveis = new Map<string, number>();
  for (const l of linhas) {
    if (l.status !== "erro") continue;
    const colunas = (erros: string[]) => new Set(erros.map((e) => e.slice(0, Math.max(0, e.indexOf(":")))).filter((x) => titulos.includes(x)));
    for (const t of colunas(l.erros)) conta.set(t, (conta.get(t) ?? 0) + 1);
    for (const t of colunas(l.erros.filter((e) => !VALOR_LIDO.test(e)))) ilegiveis.set(t, (ilegiveis.get(t) ?? 0) + 1);
  }
  return [...conta].map(([coluna, n]) => ({ coluna, linhas: n, trocada: uteis >= 3 && (ilegiveis.get(coluna) ?? 0) / uteis >= 0.8 })).sort((a, b) => b.linhas - a.linhas);
}
