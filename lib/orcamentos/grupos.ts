/**
 * Pavimento e ambiente nos itens do orçamento, da OS e da obra: um nível (pavimento) com o ambiente dentro. É opcional:
 * sem nenhum pavimento, tudo continua como sempre. Regra pura, a mesma na tela, no link, no PDF e na OS.
 *  - o grupo é o texto da linha (`pavimento`, `ambiente`); não há cadastro. Ambiente só existe dentro de um pavimento;
 *  - a ordem dos pavimentos é a da primeira linha de cada um, e a dos ambientes também;
 *  - a linha sem ambiente vem antes dos ambientes do pavimento dela (senão pareceria do último);
 *  - a linha sem pavimento vai para o fim, em "Outros itens".
 */
import { round2 } from "@/lib/arredondar";

export interface DoGrupo { pavimento?: string | null; ambiente?: string | null; ordem?: number | null }

export const MAX_NOME_GRUPO = 60;
export const OUTROS_ITENS = "Outros itens";

const limpo = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_NOME_GRUPO) : "");
/** "Térreo" e "terreo " são o mesmo pavimento */
const chave = (v: unknown) => limpo(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const mesmoNome = (a: unknown, b: unknown) => chave(a) === chave(b);

/** O que se grava na linha */
export function grupoDaLinha(i: DoGrupo): { pavimento: string | null; ambiente: string | null } {
  const pavimento = limpo(i.pavimento) || null;
  return { pavimento, ambiente: pavimento ? limpo(i.ambiente) || null : null };
}

export const temGrupos = (itens: readonly DoGrupo[]) => itens.some((i) => !!limpo(i.pavimento));

/** "Térreo · Recepção"; vazio = sem pavimento */
export function rotuloDoGrupo(i: DoGrupo): string {
  const g = grupoDaLinha(i);
  return [g.pavimento, g.ambiente].filter(Boolean).join(" · ");
}

export interface AmbienteDoGrupo<T> { ambiente: string | null; subtotal: number; itens: T[] }
export interface PavimentoDoGrupo<T> { pavimento: string | null; subtotal: number; ambientes: AmbienteDoGrupo<T>[] }

/** `valor`: o total da linha que a tela ou o documento mostra; os subtotais somam exatamente o que está à vista */
export function agruparItens<T extends DoGrupo>(itens: readonly T[], valor: (item: T) => number): PavimentoDoGrupo<T>[] {
  const pavimentos = new Map<string, { nome: string | null; ambientes: Map<string, { nome: string | null; itens: T[] }> }>();
  for (const item of itens) {
    const g = grupoDaLinha(item);
    const p = chave(g.pavimento), a = chave(g.ambiente);
    if (!pavimentos.has(p)) pavimentos.set(p, { nome: g.pavimento, ambientes: new Map() });
    const { ambientes } = pavimentos.get(p)!;
    if (!ambientes.has(a)) ambientes.set(a, { nome: g.ambiente, itens: [] });
    ambientes.get(a)!.itens.push(item);
  }
  const semNome = <V,>(m: Map<string, V>, onde: "inicio" | "fim") => {
    const vazio = m.get(""), outros = [...m.entries()].filter(([k]) => k !== "").map(([, v]) => v);
    return vazio === undefined ? outros : onde === "inicio" ? [vazio, ...outros] : [...outros, vazio];
  };
  return semNome(pavimentos, "fim").map((p) => {
    const ambientes = semNome(p.ambientes, "inicio").map((a) => ({ ambiente: a.nome, itens: a.itens, subtotal: round2(a.itens.reduce((s, i) => s + valor(i), 0)) }));
    return { pavimento: p.nome, ambientes, subtotal: round2(ambientes.reduce((s, a) => s + a.subtotal, 0)) };
  });
}

/** O título de um pavimento ou de um ambiente, com o subtotal dele */
export interface Faixa { nivel: "pavimento" | "ambiente"; pavimento: string | null; ambiente: string | null; nome: string; subtotal: number;
  /** O desconto do pavimento, em R$ (lib/orcamentos/desconto-pavimento) */
  desconto?: number;
}

/** As linhas na ordem dos grupos, cada uma com os títulos que vêm antes dela. Sem pavimento nenhum: como vieram, sem título */
export function linhasComFaixas<T extends DoGrupo>(itens: readonly T[], valor: (item: T) => number): { item: T; faixas: Faixa[] }[] {
  if (!temGrupos(itens)) return itens.map((item) => ({ item, faixas: [] }));
  return agruparItens(itens, valor).flatMap((p) => p.ambientes.flatMap((a, k) => a.itens.map((item, i) => ({
    item,
    faixas: i > 0 ? [] : [
      ...(k === 0 ? [{ nivel: "pavimento" as const, pavimento: p.pavimento, ambiente: null, nome: p.pavimento ?? OUTROS_ITENS, subtotal: p.subtotal }] : []),
      ...(a.ambiente ? [{ nivel: "ambiente" as const, pavimento: p.pavimento, ambiente: a.ambiente, nome: a.ambiente, subtotal: a.subtotal }] : []),
    ],
  }))));
}

/**
 * Serviços e produtos numa lista só, na posição em que foram gravados. O orçamento antigo numera cada lista a partir do
 * zero (posição repetida): vale a ordem de sempre, serviços e depois produtos. Linha sem posição vai para o fim.
 */
export function emOrdem<A extends DoGrupo, B extends DoGrupo>(servicos: readonly A[], produtos: readonly B[]): (A | B)[] {
  const todas: (A | B)[] = [...servicos, ...produtos];
  const posicoes = todas.flatMap((l) => (l.ordem == null ? [] : [l.ordem]));
  if (new Set(posicoes).size !== posicoes.length) return todas;
  return todas.map((l, i) => ({ l, i })).sort((a, b) => (a.l.ordem ?? Infinity) === (b.l.ordem ?? Infinity) ? a.i - b.i : (a.l.ordem ?? Infinity) - (b.l.ordem ?? Infinity)).map(({ l }) => l);
}

/** A ordem que se vê: com pavimento, a dos grupos; sem, serviços e depois produtos */
export function linhasNaTela<A extends DoGrupo, B extends DoGrupo>(servicos: readonly A[], produtos: readonly B[]): (A | B)[] {
  const todas = [...servicos, ...produtos];
  return temGrupos(todas) ? linhasComFaixas(emOrdem(servicos, produtos), () => 0).map((x) => x.item) : todas;
}

/** As posições que vieram da tela só valem se todas vieram e nenhuma se repete */
export function posicoesValidas(itens: readonly DoGrupo[]): boolean {
  const p = itens.map((i) => i.ordem);
  return p.length > 0 && p.every((x) => Number.isInteger(x) && (x as number) >= 0) && new Set(p).size === p.length;
}

/** O nome sugerido para o próximo pavimento: Térreo, 1º pavimento, 2º pavimento… */
export function proximoPavimento(nomes: readonly string[]): string {
  if (!nomes.length) return "Térreo";
  for (let n = 1; ; n++) if (!nomes.some((x) => mesmoNome(x, `${n}º pavimento`))) return `${n}º pavimento`;
}
export function proximoAmbiente(nomes: readonly string[]): string {
  for (let n = 1; ; n++) if (!nomes.some((x) => mesmoNome(x, `Ambiente ${n}`))) return `Ambiente ${n}`;
}

type Grupo = { pavimento: string | null; ambiente: string | null };
const mesmoGrupo = (a: DoGrupo, b: DoGrupo) => mesmoNome(a.pavimento, b.pavimento) && mesmoNome(a.ambiente, b.ambiente);
interface Linha extends DoGrupo { id: string; grupo?: string | null; derivada?: unknown }

/**
 * Onde a linha arrastada cai: antes ou depois de outra linha, ou no começo de um grupo (solta no título dele). Com
 * pavimento, ela fica no grupo do lugar; sem, serviço só anda entre serviços e produto entre produtos, porque a proposta
 * mostra as duas listas separadas. A peça dos materiais não anda: acompanha o serviço. null = não pode cair ali.
 */
export type Alvo = { id: string; depois: boolean } | { grupo: Grupo };
export function moverLinha<T extends Linha>(linhas: readonly T[], id: string, alvo: Alvo): T[] | null {
  const linha = linhas.find((l) => l.id === id);
  if (!linha || linha.derivada) return null;
  const agrupado = temGrupos(linhas), resto = linhas.filter((l) => l.id !== id);
  if ("grupo" in alvo) {
    // A primeira linha do grupo; no título do pavimento, a primeira dele inteiro
    const dentro = resto.findIndex((l) => mesmoNome(l.pavimento, alvo.grupo.pavimento) && (!alvo.grupo.ambiente || mesmoNome(l.ambiente, alvo.grupo.ambiente)));
    const em = dentro < 0 ? resto.length : dentro;
    return [...resto.slice(0, em), { ...linha, ...alvo.grupo }, ...resto.slice(em)];
  }
  const i = resto.findIndex((l) => l.id === alvo.id);
  if (i < 0 || (!agrupado && (resto[i].grupo ?? null) !== (linha.grupo ?? null))) return null;
  const em = alvo.depois && !resto[i].derivada ? i + 1 : i;
  return [...resto.slice(0, em), agrupado ? { ...linha, ...grupoDaLinha(resto[i]) } : linha, ...resto.slice(em)];
}

/** Uma posição para cima ou para baixo (o teclado). Na ponta do grupo, passa para o grupo vizinho */
export function passoDaLinha<T extends Linha>(linhas: readonly T[], id: string, passo: 1 | -1): T[] | null {
  const suas = linhas.filter((l) => !l.derivada), i = suas.findIndex((l) => l.id === id), vizinha = suas[i + passo];
  if (i < 0 || !vizinha) return null;
  if (temGrupos(linhas) && !mesmoGrupo(suas[i], vizinha)) return suas.map((l) => (l.id === id ? { ...l, ...grupoDaLinha(vizinha) } : l));
  return moverLinha(suas, id, { id: vizinha.id, depois: passo > 0 });
}

/**
 * As linhas de um pavimento repetidas em outro, com os ambientes, os preços e os materiais de cada uma. Entram no fim:
 * o pavimento novo vira o último, e o que já existe mantém o que tem. A peça dos materiais vem do serviço copiado.
 */
export function copiarPavimento<T extends Linha & { materiais?: { id?: string | null }[] | null }>(linhas: readonly T[], de: string, para: string, novoId: () => string): T[] {
  const pavimento = limpo(para);
  return linhas.filter((l) => !l.derivada && mesmoNome(l.pavimento, de)).map((l) => ({
    ...l, id: novoId(), pavimento, ordem: undefined,
    ...(l.materiais && { materiais: l.materiais.map((m) => ({ ...m, id: novoId() })) }),
  }));
}
