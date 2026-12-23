/**
 * O registro que já usa um cadastro INATIVO continua mostrando o nome dele, marcado "(inativo)": as listas dos seletores
 * trazem só os ativos e, com `manter=`, também os que o registro em edição já tem. Sem isso, o campo gravado abria vazio.
 */
const MAX_MANTER = 50;

/** O endereço da lista com os ids que o registro já usa (sem nenhum, o endereço fica igual) */
export function comManter(url: string, ids: readonly (string | null | undefined)[]): string {
  const unicos = [...new Set(ids.filter((i): i is string => !!i))].slice(0, MAX_MANTER);
  return unicos.length ? `${url}${url.includes("?") ? "&" : "?"}manter=${unicos.map(encodeURIComponent).join(",")}` : url;
}

/** Os ids de `manter=` (quem consulta filtra pela empresa da sessão) */
export const idsManter = (p: URLSearchParams): string[] => (p.get("manter") ?? "").split(",").map((i) => i.trim()).filter(Boolean).slice(0, MAX_MANTER);

/** "Filial Norte (inativo)": a marca de sempre dos seletores */
export const nomeComSituacao = (x: { nome: string; ativo?: boolean | null }, feminino = false) =>
  (x.ativo === false ? `${x.nome} (${feminino ? "inativa" : "inativo"})` : x.nome);

/** Os ativos e, dos inativos, só o que este registro já usa */
export const paraEscolher = <T extends { id: string; ativo?: boolean | null }>(itens: readonly T[], atual: string | null | undefined): T[] =>
  itens.filter((i) => i.ativo !== false || i.id === atual);
