/**
 * Frivo IA: a peça dita no pedido de compra, entre os nomes do cadastro. Puro, sem banco.
 *  - aceita a palavra abreviada ("mot. vent. cond."), com letra trocada ("plcas eletornicas") e o nome de oficina ("gás" é
 *    fluido refrigerante);
 *  - a medida tem de bater: 1/4 nunca vira 3/8, nem 12.000 vira 18.000;
 *  - todas as palavras ditas têm de estar no nome. Mais de um serve: devolve todos, e a escolha é da pessoa.
 */
import { normalizarFala } from "@/lib/ia/contar";

const ABREVIADA: [RegExp, string][] = [
  [/\bcomp\b/g, "compressor"], [/\b(?:capac|cap)\b/g, "capacitor"], [/\b(?:mot|moto)\b/g, "motor"], [/\bvent\b/g, "ventilador"], [/\bevap\b/g, "evaporador"], [/\bcond\b/g, "condensadora"],
  [/\btb\b/g, "tubo"], [/\bcano de cobre\b/g, "tubo de cobre"], [/\buniv\b/g, "universal"], [/\beletr\b/g, "eletronica"], [/\bgas(?:es)?\b/g, "fluido refrigerante"],
  [/\bcondensador\b/g, "condensadora"], [/\bevaporadora\b/g, "evaporador"],
];
const FRACAO: [RegExp, string][] = [
  [/\b(?:1|um) quartos?\b/g, "1/4"], [/\b(?:3|tres) oitavos?\b/g, "3/8"], [/\b(?:5|cinco) oitavos?\b/g, "5/8"], [/\b(?:7|sete) oitavos?\b/g, "7/8"], [/\b(?:1|um) meio\b|\bmeia polegada\b/g, "1/2"], [/\b(?:3|tres) quartos?\b/g, "3/4"],
  [/\b4 1 (?:0|zero)\b|\bquatro um zero\b/g, "410"], [/\b2 2 dois\b|\bvinte e dois\b/g, "22"],
];
const LIGACAO = new Set(["de", "da", "do", "das", "dos", "a", "o", "as", "os", "um", "uma", "para", "com", "e", "em", "novo", "nova", "outro", "outra", "mais", "que", "desse", "dessa", "dessas", "pecas", "peca", "r"]);

/** "Tubos de cobre três oitavos" → ["tubo", "cobre", "3/8"]; "compressor 12k" → ["compressor", "12000"] */
export function palavrasDaPeca(s: string): string[] {
  let x = normalizarFala(s.replace(/(\d)\.(\d{3})\b/g, "$1$2").replace(/\b(\d+) ?k\b/gi, "$1000")).replace(/\b(\d+) (?:mil|1000)\b/g, "$1000").replace(/\br ?-? ?(\d{2,3})/g, "r$1").replace(/[µμ]/g, "u").replace(/(\d)(uf|v|a|mm)\b/g, "$1 $2");
  for (const [re, por] of [...FRACAO, ...ABREVIADA]) x = x.replace(re, por);
  return x.replace(/[^a-z0-9/ ]/g, " ").split(" ").filter((p) => p && !LIGACAO.has(p)).map((p) => (p.length > 6 && /[rlz]es$/.test(p) ? p.slice(0, -2) : p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p));
}

/** Quantas trocas separam as duas palavras; a troca de duas letras vizinhas conta uma */
function trocas(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function bate(dita: string, doNome: string): boolean {
  if (dita === doNome) return true;
  // A medida e o modelo são exatos: "410" é o R-410A, "35" não é o 45
  if (/\d/.test(dita)) return /\d/.test(doNome) && doNome.replace(/^r|[a-z]$/g, "") === dita.replace(/^r|[a-z]$/g, "");
  if (/\d/.test(doNome)) return false;
  if (dita.length >= 3 && doNome.startsWith(dita)) return true;
  if (dita[0] !== doNome[0] && dita.length < 6) return false;
  return trocas(dita, doNome) <= (Math.min(dita.length, doNome.length) >= 8 ? 3 : dita.length >= 6 ? 2 : dita.length >= 3 ? 1 : 0);
}

const soMedida = (ditas: string[]) => ditas.length > 0 && ditas.every((p) => /^\d/.test(p));

/**
 * Os que têm tudo o que foi dito. O nome igual, ou o único com o mesmo número de palavras, ganha dos outros.
 * `antes`: a peça dita antes, que completa a medida solta ("dois capacitores de 35 e dois de 45").
 */
export function acharPeca<T extends { nome: string }>(dito: string, cadastro: readonly T[], antes?: string): T[] {
  let ditas = palavrasDaPeca(dito);
  if (!ditas.length) return [];
  if (soMedida(ditas)) {
    const nome = antes ? palavrasDaPeca(antes).filter((p) => !/\d/.test(p)) : [];
    if (nome.length) ditas = [...nome, ...ditas];
    // Sem a peça antes, só uma medida que se reconhece sozinha: 35, 1/4, 410, 12.000
    else if (!ditas.some((p) => /\/|\d{2}/.test(p))) return [];
  }
  const certos = cadastro.map((c) => ({ c, doNome: palavrasDaPeca(c.nome) })).filter(({ doNome }) => ditas.every((d) => doNome.some((n) => bate(d, n))));
  const iguais = certos.filter(({ doNome }) => doNome.length === ditas.length);
  return (iguais.length === 1 ? iguais : certos).map((x) => x.c);
}
