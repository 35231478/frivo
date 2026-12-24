/**
 * Ordenar a lista de OS pela coluna Tipo de OS (como no Field). O tipo fica na atividade, e a OS pode ter vários: o banco
 * não ordena por um campo de uma lista, então a ordem é feita aqui, com o mesmo texto que a coluna mostra. A OS sem tipo
 * fica no fim nas duas direções; empate, a mais nova em cima (a ordem padrão da lista).
 */
import { comparaNatural } from "@/lib/utils";

/** O texto da coluna: os tipos das atividades, sem repetir, em ordem alfabética */
export const tiposDaOs = (nomes: (string | null | undefined)[]): string[] =>
  [...new Set(nomes.filter((x): x is string => !!x))].sort(comparaNatural);

export interface OsPorTipo { id: string; criadoEm: Date; tipos: string[] }

export function compararPorTipo(dir: "asc" | "desc") {
  return (a: OsPorTipo, b: OsPorTipo): number => {
    const ta = a.tipos.join(", "), tb = b.tipos.join(", ");
    if (!ta !== !tb) return ta ? -1 : 1;
    const c = comparaNatural(ta, tb) * (dir === "asc" ? 1 : -1);
    return c || b.criadoEm.getTime() - a.criadoEm.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  };
}

/**
 * O mesmo que `sort(compararPorTipo(dir))`, para a lista inteira: são poucos textos diferentes para muitas OS, então o
 * texto é comparado uma vez entre os diferentes e as OS se ordenam pela posição dele.
 */
export function ordenarPorTipo(lista: readonly OsPorTipo[], dir: "asc" | "desc"): OsPorTipo[] {
  const texto = new Map(lista.map((o) => [o.id, o.tipos.join(", ")]));
  const posicao = new Map<string, number>();
  let anterior: string | null = null, n = 0;
  for (const t of [...new Set(texto.values())].filter(Boolean).sort(comparaNatural)) {
    if (anterior !== null && comparaNatural(anterior, t) !== 0) n++;
    posicao.set(t, dir === "asc" ? n : -n);
    anterior = t;
  }
  const chave = (o: OsPorTipo) => posicao.get(texto.get(o.id)!) ?? Infinity; // sem tipo: no fim nas duas direções
  return lista.map((o) => ({ o, k: chave(o), t: o.criadoEm.getTime() }))
    .sort((a, b) => (a.k === b.k ? 0 : a.k < b.k ? -1 : 1) || b.t - a.t || (a.o.id < b.o.id ? -1 : a.o.id > b.o.id ? 1 : 0))
    .map((x) => x.o);
}
