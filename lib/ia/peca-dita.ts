/**
 * Frivo IA, "separar o material": qual material previsto da OS a pessoa disse. Puro, e só para a lista curta de uma OS:
 * primeiro a regra de sempre (lib/ia/fechar-os-server › porNome); sem achar, vale a palavra abreviada ou com erro de
 * digitação. A medida dita (35, 3/8, 410) tem de estar no nome: "tubo 1/4" nunca vira o de 3/8.
 */
import { normalizarFala } from "@/lib/ia/contar";
import { palavras, serve } from "@/lib/ia/palavras-ditas";
import { noTermoDaTela } from "@/lib/ia/termos-da-tela";

/** "três oitavos" → 3/8, "um quarto" → 1/4, "12k" → 12000 */
export const comMedida = (dito: string) => normalizarFala(dito)
  .replace(/\b(\d) (quarto|oitavo)s?\b/g, (_, n: string, d: string) => `${n}/${d === "quarto" ? 4 : 8}`).replace(/\bmeia polegada\b/g, "1/2").replace(/\bga(?:is|z|iz)\b/g, "gas")
  .replace(/\b(\d{1,2}) ?(?:k|mil)\b/g, "$1000");

const GENERICA = /^(?:peca|material|materiai|item|iten|coisa|produto|tralha|kit)s?$/;
/** "as peças", "o material": o que foi dito não é o nome de nenhuma */
export const semNome = (dito: string) => palavras(dito).every((p) => GENERICA.test(p));

const medidas = (s: string): string[] => normalizarFala(s).match(/\d[\d/]*/g) ?? [];

/** As peças da lista que servem ao que foi dito. `inteiro`: nada do que foi dito ficou sem par no nome */
export function pecasDitas<T>(dito: string, itens: T[], nome: (x: T) => string, porNome: (dito: string, l: T[], nome: (x: T) => string) => T[]): { achadas: T[]; inteiro: boolean } {
  const d = comMedida(dito), nums = medidas(d);
  const certas = itens.filter((x) => { const doNome = medidas(nome(x)); return nums.every((n) => doNome.includes(n)); });
  const iguais = porNome(d, certas, nome);
  if (iguais.length) return { achadas: iguais, inteiro: true };
  // "tubo fino", "cap. de partida": vale quando a primeira palavra, que diz o que a peça é, combina. "Gás 410" também como "fluido refrigerante 410"
  for (const como of new Set([d, noTermoDaTela(d)])) {
    const ditas = palavras(como).filter((p) => !/^\d/.test(p));
    const notas = certas.map((x) => { const doNome = palavras(nome(x)); return { x, n: ditas.filter((p) => serve(p, doNome)).length, cabeca: ditas.length > 0 && serve(ditas[0], doNome) }; });
    const melhor = Math.max(0, ...notas.map((a) => a.n)), achadas = notas.filter((a) => a.n && a.n === melhor && (a.cabeca || a.n === ditas.length)).map((a) => a.x);
    if (achadas.length) return { achadas, inteiro: melhor === ditas.length };
  }
  // "os de 45": só a medida, com dois algarismos ou mais
  return { achadas: nums.some((n) => n.length > 1) ? certas : [], inteiro: false };
}

/** A quantidade é a que a pessoa disse, nunca a que a IA calculou: "3", "um", "meio", "um e meio", "1,5" */
export function quantidadeFoiDita(q: number, falas: readonly string[]): boolean {
  return falas.some((f) => {
    const t = normalizarFala(f), ditos = (t.match(/\d+(?:,\d+)?/g) ?? []).map((n) => Number(n.replace(",", ".")));
    if (/\bum[a]?\b/.test(t)) ditos.push(1);
    const meio = /\bmei[oa]\b/.test(t);
    // "Um quilo e duzentos" são 1,2 kg; "um metro e vinte", 1,2 m; "80 centímetros", 0,8 m
    for (const [, a, medida, b] of t.matchAll(/\b(\d+|uma?) (quilos?|kg|litros?|metros?|m) e (\d+)\b/g)) ditos.push(Number(((/^u/.test(a) ? 1 : Number(a)) + Number(b) / (medida[0] === "m" ? 100 : 1000)).toFixed(3)));
    if (/\d ?(?:cm|centimetros?)\b/.test(t) && ditos.includes(Math.round(q * 100))) return true;
    // "800 gramas" num produto em kg
    if (/\d ?(?:g|gramas?|ml|mm)\b/.test(t) && ditos.includes(Math.round(q * 1000))) return true;
    return ditos.includes(q) || (meio && (q === 0.5 || ditos.includes(q - 0.5)));
  });
}
