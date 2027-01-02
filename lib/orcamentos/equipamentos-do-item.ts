/**
 * O equipamento de cada linha do orçamento e da OS. Regra pura: a linha guarda os ids (sem chave estrangeira), e quem lê
 * mostra só os que ainda existem. Equipamento excluído não quebra orçamento antigo: some da lista e a linha continua.
 * É opcional: linha sem equipamento fica como sempre foi, e nenhum valor depende dele.
 */
export const MAX_EQUIPAMENTOS_DA_LINHA = 500;
/** Acima disso, a lista de nomes termina em "e mais N" */
export const MAX_NOMES = 4;

/** Os ids da linha, sem vazio nem repetido, na ordem em que foram marcados */
export function idsDeEquipamento(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && !!x.trim()))].slice(0, MAX_EQUIPAMENTOS_DA_LINHA);
}

/** Todos os equipamentos das linhas, sem repetir */
export const equipamentosDasLinhas = (linhas: readonly { equipamentoIds?: readonly string[] | null }[]): string[] =>
  [...new Set(linhas.flatMap((l) => l.equipamentoIds ?? []))];

/** "Consultório 1", "Consultório 2" e "Consultório 3" viram "Consultório 1 a 3" */
export function juntarSequencia(nomes: readonly string[]): string[] {
  const partes = nomes.map((n) => /^(.*\D)(\d{1,6})$/.exec(n));
  const saida: string[] = [];
  for (let i = 0; i < nomes.length;) {
    let j = i;
    while (partes[i] && partes[j + 1] && partes[j + 1]![1] === partes[i]![1] && Number(partes[j + 1]![2]) === Number(partes[j]![2]) + 1) j++;
    if (j - i >= 2) saida.push(`${nomes[i]} a ${partes[j]![2]}`); else saida.push(...nomes.slice(i, j + 1));
    i = j + 1;
  }
  return saida;
}

const emOrdem = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

/** Os nomes numa linha: em ordem, com as salas em sequência juntas e "e mais N" acima do limite */
export function listaDeNomes(nomes: readonly string[], limite = MAX_NOMES): string {
  const limpos = [...new Set(nomes.map((n) => n.replace(/\s+/g, " ").trim()).filter(Boolean))].sort(emOrdem);
  const juntos = juntarSequencia(limpos);
  return juntos.length <= limite ? juntos.join(", ") : `${juntos.slice(0, limite).join(", ")} e mais ${juntos.length - limite}`;
}
