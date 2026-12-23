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
