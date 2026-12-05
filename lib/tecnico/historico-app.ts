/**
 * T1 (19) — o HISTÓRICO do app do técnico coerente com o que se vê: cada tela interna empilha UMA entrada e cada
 * entrada sabe quais vistas estão embaixo dela (a pilha). Assim:
 *  - o gesto de voltar do iPhone (e o voltar do Android) desfaz uma tela por vez;
 *  - "Meu dia" na barra de baixo e o voltar das telas VOLTAM no histórico até a vista pedida (de um equipamento, duas
 *    entradas: o equipamento e a OS), em vez de empilhar o Meu dia por cima — o voltar do aparelho nunca cai de novo
 *    na OS de onde se saiu.
 * Regras puras (o estado de cada entrada do `history`); quem mexe no histórico é components/tecnico/contexto.
 */

/** No estado de cada entrada de vista: o endereço da vista logo abaixo (A2) e a pilha inteira das de baixo */
export const CHAVE_DE = "frivoDe";
export const CHAVE_PILHA = "frivoPilha";
/** O histórico não cresce sem fim: as mais antigas saem da pilha (o voltar continua; só o "voltar até" esquece) */
export const PILHA_MAX = 30;

type Estado = Record<string, unknown> | null | undefined;

/** As vistas embaixo desta entrada (da mais antiga à mais nova). Entrada antiga, só com o "de": ele sozinho. */
export function pilhaDoEstado(s: Estado): string[] {
  const p = s?.[CHAVE_PILHA];
  if (Array.isArray(p) && p.every((x) => typeof x === "string")) return p as string[];
  return typeof s?.[CHAVE_DE] === "string" ? [s[CHAVE_DE] as string] : [];
}

/** O estado da entrada que se empilha por cima de `atual` (a vista que está na tela) */
export function estadoAoEmpilhar(atual: string, estadoAtual: Estado): Record<string, unknown> {
  return { [CHAVE_DE]: atual, [CHAVE_PILHA]: [...pilhaDoEstado(estadoAtual), atual].slice(-PILHA_MAX) };
}

/** O estado da entrada que TROCA a atual (mesmo lugar na pilha) */
export function estadoAoTrocar(estadoAtual: Estado): Record<string, unknown> | null {
  const pilha = pilhaDoEstado(estadoAtual);
  return pilha.length ? { [CHAVE_DE]: pilha[pilha.length - 1], [CHAVE_PILHA]: pilha } : null;
}

/** Quantos passos de "voltar" até a vista `url` (a mais perto do topo); null = ela não está embaixo desta */
export function passosAte(pilha: readonly string[], url: string): number | null {
  const i = pilha.lastIndexOf(url);
  return i < 0 ? null : pilha.length - i;
}
