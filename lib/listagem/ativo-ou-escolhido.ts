/**
 * AS OPÇÕES DOS FILTROS DE CADASTRO: os ativos e o que já está no filtro, mesmo inativo. O filtro guardado (Filtros ›
 * Salvos, o link, a última visita) continua valendo depois que o cadastro é inativado: sem ele nas opções, a etiqueta não
 * tinha o nome para mostrar.
 */
export type OpcaoDoFiltro = { value: string; label: string; inativo?: true };

const idsDe = (param: string | string[] | null | undefined) =>
  [...new Set([param ?? []].flat().flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean))].slice(0, 200);

/** O `where` das opções: `param` é o valor do filtro no endereço (um id ou vários, separados por vírgula) */
export function ativoOuEscolhido(...params: (string | string[] | null | undefined)[]): { ativo: true } | { OR: ({ ativo: true } | { id: { in: string[] } })[] } {
  const ids = [...new Set(params.flatMap(idsDe))];
  return ids.length ? { OR: [{ ativo: true }, { id: { in: ids } }] } : { ativo: true };
}

/** A opção com o nome; o inativo diz que é, para a pessoa entender por que ele só aparece aqui */
export const opcaoDoFiltro = (value: string, nome: string, ativo: boolean): OpcaoDoFiltro =>
  ativo ? { value, label: nome } : { value, label: `${nome} (inativo)`, inativo: true };

/** Onde a lista também serve para ESCOLHER (dar a atividade a alguém, o cargo do novo cadastro), só os ativos */
export const soAtivos = <T extends { value: string; label: string }>(opcoes: readonly T[]): T[] => opcoes.filter((o) => !(o as { inativo?: true }).inativo);
