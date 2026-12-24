/**
 * PROJETOS / OBRAS (D-67) — o pavimento do orçamento e a etapa da obra: regra PURA (sem banco, sem React). O orçamento diz
 * "1º pavimento", "Térreo"; a obra, "1º andar: infraestrutura", "Dutos do térreo". Aqui os dois se encontram.
 */

/** Sem acento, sem espaço sobrando e em minúsculas: "Térreo" e "terreo " são o mesmo */
export const semAcento = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

const ANDAR = "(?:andar|pavimento|piso|pavto|pav)";

/** O nível no nome: "0" (térreo), "3" (3º andar), "s2" (2º subsolo), "mezanino", "cobertura"; null = o nome não diz */
export function nivelDoNome(nome: string): string | null {
  const n = semAcento(nome);
  const sub = /(\d+)\s*[ºª°oa]?\s*subsolo|subsolo\s*(\d+)?/.exec(n);
  if (sub) return `s${Number(sub[1] ?? sub[2] ?? 1)}`;
  if (/\bterreo\b/.test(n)) return "0";
  if (/\b(cobertura|mezanino)\b/.test(n)) return n.includes("mezanino") ? "mezanino" : "cobertura";
  const numero = new RegExp(`(\\d+)\\s*[ºª°oa]?\\s*${ANDAR}\\b`).exec(n) ?? new RegExp(`\\b${ANDAR}\\.?\\s*(\\d+)`).exec(n) ?? /(\d+)\s*[ºª°]/.exec(n) ?? /^(\d{1,3})$/.exec(n);
  return numero ? String(Number(numero[1])) : null;
}
/** "Torre B: 3º andar" = "torre b" */
const torreDoNome = (nome: string) => /\b(?:torre|bloco)\s+(\w+)/.exec(semAcento(nome))?.[1] ?? null;

/** O nome do pavimento inteiro dentro do nome da etapa: "Loja 2" em "Dutos, loja 2", mas não em "Loja 21" */
function contem(etapa: string, pavimento: string): boolean {
  const e = semAcento(etapa), p = semAcento(pavimento), i = p ? e.indexOf(p) : -1;
  return i >= 0 && !/\w/.test(e[i - 1] ?? " ") && !/\w/.test(e[i + p.length] ?? " ");
}

/**
 * A etapa do pavimento: a que tem o nome dele ou, sem ela, a do mesmo andar (na mesma torre). Com várias etapas no andar,
 * a primeira da obra, porque é nela que o material começa a ser usado; a prévia deixa trocar.
 */
export function etapaDoPavimento(pavimento: string | null | undefined, etapas: readonly { id: string; nome: string }[]): string | null {
  if (!semAcento(pavimento)) return null;
  const peloNome = etapas.find((e) => contem(e.nome, pavimento!));
  if (peloNome) return peloNome.id;
  const nivel = nivelDoNome(pavimento!), torre = torreDoNome(pavimento!);
  if (nivel === null) return null;
  return etapas.find((e) => nivelDoNome(e.nome) === nivel && (!torre || !torreDoNome(e.nome) || torreDoNome(e.nome) === torre))?.id ?? null;
}
