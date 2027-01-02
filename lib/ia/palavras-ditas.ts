/**
 * Frivo IA: de qual solicitação ou OS a pessoa fala, pelo problema e pelo cliente como foram ditos. Puro: serve para
 * listas curtas (as pendentes, as que têm material a separar). A palavra que serve em qualquer serviço ("ar", "split") não
 * decide sozinha.
 */
import { falaNoNome } from "@/lib/ia/achar-conta-server";
import { normalizarFala } from "@/lib/ia/contar";

const LIGACAO = new Set([
  "a o as os um uma 1 de da do das dos",
  "em na no nas nos e que com para por la ali",
  "aquele aquela esse essa este isso esta estao ao q p c",
  "d mais muito nao sem se foi ele eles ela",
].flatMap((l) => l.split(" ")));
const GENERICA = /^(?:ar|ares|split|splits|splt|slpit|aparelho|maquina|equipamento|condicionado|climatizador|problema|defeito|chamado|servico|visita)$/;
export const palavras = (t: string) => normalizarFala(t).split(/[^a-z0-9]+/).filter((p) => p && !LIGACAO.has(p));

/** "barulhenta" e "barulho", "pingano" e "pingando": o mesmo começo, com cinco letras ou mais */
const mesmaRaiz = (a: string, b: string) => { const n = Math.min(a.length, b.length, 6); return n >= 5 && a.slice(0, n - (n > 5 ? 1 : 0)) === b.slice(0, n - (n > 5 ? 1 : 0)); };
/** "cx", "cam", "recep": o começo da palavra, ou as letras dela na ordem */
function abrevia(dita: string, palavra: string): boolean {
  if (dita.length < 2 || dita.length >= palavra.length || dita[0] !== palavra[0]) return false;
  if (palavra.startsWith(dita)) return dita.length > 2;
  let i = 0;
  for (const l of palavra) if (l === dita[i]) i++;
  return i === dita.length && !/[aeiou]$/.test(dita.slice(0, -1));
}
export const serve = (dita: string, texto: string[]) => texto.some((p) => p === dita || mesmaRaiz(dita, p) || abrevia(dita, p) || (dita.length > 3 && falaNoNome(dita, p)));

/**
 * As que mais combinam com o problema dito. `inteiro`: todas as palavras ditas estão no pedido; `soGenerica`: nenhuma
 * palavra própria do chamado combinou.
 */
export function doProblemaDito<T>(dito: string, itens: T[], textoDe: (x: T) => string): { achadas: T[]; inteiro: boolean; soGenerica: boolean } {
  const ditas = palavras(dito), proprias = ditas.filter((p) => !GENERICA.test(p)), gerais = ditas.filter((p) => GENERICA.test(p));
  const notas = itens.map((x) => { const texto = palavras(textoDe(x)); return { x, n: proprias.filter((p) => serve(p, texto)).length, g: gerais.filter((p) => serve(p, texto)).length }; });
  const melhor = Math.max(0, ...notas.map((a) => a.n));
  if (!melhor) return { achadas: proprias.length ? [] : notas.filter((a) => a.g).map((a) => a.x), inteiro: false, soGenerica: true };
  return { achadas: notas.filter((a) => a.n === melhor).map((a) => a.x), inteiro: melhor === proprias.length, soGenerica: false };
}

/** "mcdo bom preço", "bom preço fil.": cada palavra dita é uma do nome, inteira ou abreviada */
export const pelaAbreviacao = <T>(dito: string, itens: T[], nomes: (x: T) => string[]): T[] => {
  const ditas = palavras(dito);
  return ditas.length ? itens.filter((x) => nomes(x).some((n) => ditas.every((d) => serve(d, palavras(n))))) : [];
};
