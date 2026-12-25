/**
 * A ORDEM E O NOME DOS CENTROS DE CUSTO, uma regra só para a lista, os seletores, os filtros e os relatórios: primeiro os
 * que têm código, em ordem numérica (2.02 antes de 10.01, a mesma conta dos grupos de categoria), depois os sem código,
 * pelo nome. Onde nenhum centro tem código, a ordem e o nome ficam como vieram. Regras puras.
 */
import { compararCodigo, rotuloGrupo } from "@/lib/financeiro/plano-categorias";

export interface CentroComCodigo { id: string; nome: string; codigo?: string | null }

/** "3.05 Obras"; sem código, só o nome */
export const rotuloDoCentro = (c: Pick<CentroComCodigo, "nome" | "codigo">) => rotuloGrupo({ codigo: c.codigo ?? null, nome: c.nome });

/** A lista por código. Sem código, cada um fica na ordem em que veio (a consulta já traz pelo nome) */
export const ordenarPorCodigo = <T extends object>(lista: readonly T[]): T[] => {
  const codigo = (x: T) => ("codigo" in x && typeof x.codigo === "string" ? x.codigo : null);
  return [...lista].sort((a, b) => compararCodigo(codigo(a), codigo(b)));
};

/** Compara dois centros pelo id, para a tela que só tem o id. Zero quando nenhum tem código: aí vale o nome */
export function comparadorDeCentros(centros: readonly Pick<CentroComCodigo, "id" | "codigo">[]): (a: string, b: string) => number {
  const codigos = new Map(centros.map((c) => [c.id, c.codigo]));
  return (a, b) => compararCodigo(codigos.get(a), codigos.get(b));
}

/** Os mesmos centros com o código no nome, para os relatórios e as listas simples */
export const comCodigoNoNome = <T extends CentroComCodigo>(centros: readonly T[]): T[] => centros.map((c) => ({ ...c, nome: rotuloDoCentro(c) }));

/** As opções do filtro Centro de custo das listas do Financeiro */
export const opcoesDeCentros = (centros: readonly (CentroComCodigo & { ativo: boolean })[]) =>
  centros.map((c) => ({ value: c.id, label: c.ativo ? rotuloDoCentro(c) : `${rotuloDoCentro(c)} (inativo)` }));
