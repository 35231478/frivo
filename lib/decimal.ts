/**
 * Decimal → número, no SERVIDOR, antes de passar dados do Prisma a um componente cliente ("use client").
 *
 * O Prisma devolve as colunas `@db.Decimal` como objetos Decimal (decimal.js). Eles não atravessam a fronteira
 * servidor → cliente: em desenvolvimento o React acusa "Only plain objects can be passed to Client Components…
 * Decimal objects are not supported"; em produção viram texto pelo toJSON e a tela recebe "540.00" onde
 * esperava 540. As rotas de API não precisam disto (o JSON.stringify já transforma), só as páginas.
 *
 * Um jeito só: a página entrega ao componente cliente `semDecimal(dados)`. Percorre objetos simples e listas,
 * troca cada Decimal pelo número e deixa o resto como está (Date continua Date, que o React sabe passar).
 * O que a página decide NÃO mandar (ex.: o custo sem "ver custo") continua sendo cortado antes, pela regra dela.
 */
import { Prisma } from "@prisma/client";

/** O tipo depois da troca: cada Decimal vira number, o resto fica igual (em qualquer profundidade). */
export type SemDecimal<T> = T extends Prisma.Decimal
  ? number
  : T extends Date
    ? T
    : T extends readonly (infer U)[]
      ? SemDecimal<U>[]
      : T extends (...args: never[]) => unknown
        ? T
        : T extends object
          ? { [K in keyof T]: SemDecimal<T[K]> }
          : T;

/** É um Decimal do Prisma? (a instância ou um igual vindo de outra cópia do decimal.js) */
export function ehDecimal(v: unknown): v is Prisma.Decimal {
  return Prisma.Decimal.isDecimal(v);
}

/** Um valor só: Decimal (ou número, ou texto numérico) → number; null/undefined → null. */
export function decimalParaNumero(v: Prisma.Decimal | number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  return ehDecimal(v) ? v.toNumber() : Number(v);
}

/** Objeto simples ({} ou Object.create(null)) — o que o React passa ao cliente e o que vale percorrer. */
function objetoSimples(v: object): boolean {
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * Cópia dos dados com todo Decimal trocado por número, em qualquer profundidade. Não muda o original.
 * Listas e objetos simples são copiados; Date, Map, Set e o resto passam como estão.
 */
export function semDecimal<T>(dados: T): SemDecimal<T> {
  return trocar(dados) as SemDecimal<T>;
}

function trocar(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (ehDecimal(v)) return v.toNumber();
  if (Array.isArray(v)) return v.map(trocar);
  if (!objetoSimples(v)) return v;
  const saida: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) saida[k] = trocar(x);
  return saida;
}
