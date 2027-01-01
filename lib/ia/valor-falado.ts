/**
 * Frivo IA: o valor em reais dito por extenso, como se fala: "quarenta e nove e noventa" (49,90), "oitenta e cinco reais
 * e quarenta" (85,40), "dois e quinhentos" (2.500) e "mil e meio" (1.500). Puro. Devolve as leituras em centavos: serve
 * para conferir se o valor da ferramenta é o que a pessoa disse, nunca para escolher um valor.
 */
import { semAcento } from "@/lib/ia/entender";

const UNIDADES = ["zero", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZENAS = ["vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CENTENAS = ["cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
const NUMERO = new Map<string, number>([
  ...UNIDADES.map((p, n) => [p, n] as const), ...DEZENAS.map((p, n) => [p, (n + 2) * 10] as const), ...CENTENAS.map((p, n) => [p, (n + 1) * 100] as const),
  ["uma", 1], ["duas", 2], ["catorze", 14], ["cem", 100],
]);

/** Até 999: a dezena só vem depois da centena, e a unidade, depois da dezena. O que não cabe mais é outro número */
function grupo(p: string[], i: number): { valor: number; fim: number } | null {
  let valor = 0, teto = 1000, fim = i;
  for (let j = i; j < p.length; j++) {
    if (p[j] === "e" && fim > i && NUMERO.has(p[j + 1])) continue;
    const n = NUMERO.get(p[j]);
    if (n === undefined || n >= teto) break;
    valor += n;
    teto = n >= 100 ? 100 : n >= 20 ? 10 : 0;
    fim = j + 1;
  }
  return fim > i ? { valor, fim } : null;
}

export function valoresFalados(texto: string): number[] {
  const p = semAcento(texto.toLowerCase()).replace(/[^a-z0-9\s]/g, " . ").split(/\s+/).filter(Boolean);
  const valores: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const g = grupo(p, i);
    let reais = g?.valor ?? 1, fim = g?.fim ?? i;
    const mil = p[fim] === "mil" || (fim > i && p[fim] === "milhar");
    if (!g && !mil) continue;
    if (mil) {
      reais *= 1000;
      fim++;
      if (p[fim] === "e" && p[fim + 1] === "meio") { valores.push((reais + 500) * 100); i = fim + 1; continue; }
      const resto = grupo(p, p[fim] === "e" ? fim + 1 : fim);
      if (resto) { reais += resto.valor; fim = resto.fim; }
    }
    const emReais = /^(?:reais|real|conto|contos|pila|pilas)$/.test(p[fim] ?? "");
    const depois = p[fim + (emReais ? 1 : 0)] === "e" ? grupo(p, fim + (emReais ? 2 : 1)) : null;
    valores.push(reais * 100);
    if (depois) {
      if (depois.valor < 100) valores.push(reais * 100 + depois.valor);
      else if (!mil && reais < 100 && depois.valor % 100 === 0) valores.push((reais * 1000 + depois.valor) * 100);
      fim = depois.fim;
    }
    i = Math.max(i, fim - 1);
  }
  return valores;
}
