/**
 * FOTOS DO RELATÓRIO — as regras puras que o PDF e a página usam do mesmo jeito (teste de campo 05/12, PR R1).
 *
 *  - Faixas: as fotos de um equipamento saem em "Antes do serviço", "Depois do serviço" e, por último, as demais
 *    (de item do checklist, do formulário, do serviço). A legenda que só repete o nome da faixa não aparece.
 *  - Divisão justa: quando nem todas cabem (teto do PDF), cada grupo (equipamento) leva primeiro uma foto de antes e
 *    uma de depois, e o resto entra em rodízio entre os grupos. Nunca corta calado: devolve quantas ficaram de fora.
 */
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

/** "antes", "depois", "outras" ou a faixa de um item do checklist ("item:<n>") */
export type IdFaixa = "antes" | "depois" | "outras" | `item:${number}`;
export interface FaixaFotos { id: IdFaixa; titulo: string; fotos: FotoRelatorio[] }

export const TITULO_FAIXA: Record<"antes" | "depois" | "outras", string> = {
  antes: "Antes do serviço",
  depois: "Depois do serviço",
  outras: "Outras fotos",
};

/** A seção das fotos que não são de um equipamento atendido ("Geral da OS" no app), em grade pequena: página e PDF */
export const TITULO_FOTOS_GERAIS = "Fotos gerais da OS";

const itemDa = (f: FotoRelatorio) => (f.momento ? null : (f.item ?? "").trim() || null);

/**
 * As faixas, na ordem: antes, depois, uma por ITEM do checklist (R4: o nome do item como título, uma vez só, na ordem
 * em que aparece) e as outras; só as que têm foto. Sem antes, depois nem item, a única faixa vira "Fotos".
 */
export function faixasDeFotos(fotos: FotoRelatorio[]): FaixaFotos[] {
  const antes: FotoRelatorio[] = [], depois: FotoRelatorio[] = [], outras: FotoRelatorio[] = [];
  const itens = new Map<string, FotoRelatorio[]>();
  for (const f of fotos) {
    const item = itemDa(f);
    if (f.momento === "ANTES") antes.push(f);
    else if (f.momento === "DEPOIS") depois.push(f);
    else if (item) itens.set(item, [...(itens.get(item) ?? []), f]);
    else outras.push(f);
  }
  const faixas: FaixaFotos[] = [];
  if (antes.length) faixas.push({ id: "antes", titulo: TITULO_FAIXA.antes, fotos: antes });
  if (depois.length) faixas.push({ id: "depois", titulo: TITULO_FAIXA.depois, fotos: depois });
  [...itens.entries()].forEach(([titulo, doItem], i) => faixas.push({ id: `item:${i}`, titulo, fotos: doItem }));
  if (outras.length) faixas.push({ id: "outras", titulo: faixas.length ? TITULO_FAIXA.outras : "Fotos", fotos: outras });
  return faixas;
}

/**
 * As faixas curtas lado a lado (pedido de 24/12, só no PDF): faixas seguidas com menos de `n` fotos dividem a mesma
 * linha enquanto a soma couber nela. A ordem não muda, e a faixa com uma linha cheia ou mais continua sozinha.
 */
export function faixasLadoALado<T extends { fotos: readonly unknown[] }>(faixas: T[], n: number): T[][] {
  const linhas: { faixas: T[]; total: number }[] = [];
  for (const f of faixas) {
    const ultima = linhas[linhas.length - 1];
    if (ultima && ultima.total + f.fotos.length <= n) { ultima.faixas.push(f); ultima.total += f.fotos.length; }
    else linhas.push({ faixas: [f], total: f.fotos.length });
  }
  return linhas.map((l) => l.faixas);
}

/** A legenda que vale mostrar embaixo da foto: a que só repete o título da faixa (antes, depois ou o item) sai (null) */
export function legendaNaFaixa(f: FotoRelatorio): string | null {
  const l = (f.legenda ?? "").trim();
  if (!l) return null;
  if (f.momento === "ANTES" && l === TITULO_FAIXA.antes) return null;
  if (f.momento === "DEPOIS" && l === TITULO_FAIXA.depois) return null;
  if (l === itemDa(f)) return null;
  return l;
}

/**
 * R4: o tipo de OS sem as abas de antes e depois (vistoria): as fotos saem sem as faixas "Antes do serviço" e "Depois
 * do serviço" e sem essas legendas. A foto de item continua na faixa do item.
 */
export function semAntesDepois(fotos: FotoRelatorio[]): FotoRelatorio[] {
  return fotos.map((f) => {
    if (!f.momento) return f;
    const l = (f.legenda ?? "").trim();
    return { ...f, momento: null, legenda: l === TITULO_FAIXA.antes || l === TITULO_FAIXA.depois ? "" : l };
  });
}

/** Fatias de `n` (as linhas da grade): cada linha é um bloco que não se parte entre páginas */
export function emLinhas<T>(itens: T[], n: number): T[][] {
  const linhas: T[][] = [];
  for (let i = 0; i < itens.length; i += n) linhas.push(itens.slice(i, i + n));
  return linhas;
}

/**
 * Divisão justa de `grupos` de fotos num teto de `maximo` fotos. Devolve, para cada grupo, as fotos que entram (na
 * ordem original) e quantas ficaram de fora no total. Ordem de escolha: 1) a primeira de antes de cada grupo; 2) a
 * primeira de depois de cada grupo; 3) grupo sem antes nem depois: a primeira foto; 4) rodízio pelo resto.
 */
export function divisaoJusta(grupos: FotoRelatorio[][], maximo: number): { grupos: FotoRelatorio[][]; foraDoPdf: number } {
  const total = grupos.reduce((s, g) => s + g.length, 0);
  if (total <= maximo) return { grupos, foraDoPdf: 0 };
  const escolhidas = grupos.map(() => new Set<number>());
  let vagas = Math.max(0, maximo);
  const pegar = (g: number, i: number) => {
    if (vagas <= 0 || i < 0 || escolhidas[g].has(i)) return;
    escolhidas[g].add(i);
    vagas--;
  };
  grupos.forEach((g, gi) => pegar(gi, g.findIndex((f) => f.momento === "ANTES")));
  grupos.forEach((g, gi) => pegar(gi, g.findIndex((f) => f.momento === "DEPOIS")));
  grupos.forEach((g, gi) => { if (g.length && escolhidas[gi].size === 0) pegar(gi, 0); });
  for (let volta = 0; vagas > 0; volta++) {
    let algum = false;
    grupos.forEach((g, gi) => {
      const prox = g.findIndex((_, i) => !escolhidas[gi].has(i));
      if (prox >= 0 && vagas > 0) { pegar(gi, prox); algum = true; }
    });
    if (!algum) break;
  }
  const saida = grupos.map((g, gi) => g.filter((_, i) => escolhidas[gi].has(i)));
  return { grupos: saida, foraDoPdf: total - saida.reduce((s, g) => s + g.length, 0) };
}

/* ───────── Relatório ao cliente (revisão do REL-4453): o que entra e o limite por equipamento ───────── */

/**
 * A foto entra no relatório? A escolha do escritório (aba Relatórios & Anexos) vale; sem escolha, a regra de fábrica:
 * a foto de um EQUIPAMENTO entra; a foto GERAL da OS (sem equipamento: estacionamento, veículo, fachada) só entra
 * marcada. As fotos do atendimento e dos serviços adicionais são sempre de um equipamento: só saem quando tiradas.
 */
export function fotoNoRelatorio(f: { noRelatorio?: boolean | null; equipamentoId?: string | null }): boolean {
  return f.noRelatorio ?? !!f.equipamentoId;
}

/** O limite de fotos por equipamento que o tipo de OS pode ter (Configurações › Impressão da OS). Vazio = todas */
export const OPCOES_FOTOS_POR_EQUIPAMENTO = [2, 4, 6, 8, 10, 12, 16, 20] as const;
export const limiteFotosValido = (v: unknown): v is number | null =>
  v === null || (typeof v === "number" && (OPCOES_FOTOS_POR_EQUIPAMENTO as readonly number[]).includes(v));

/**
 * As fotos de UM equipamento dentro do limite do tipo de OS (vazio ou zero = todas, o padrão). Passou do limite: a
 * divisão justa (a primeira de antes e a primeira de depois primeiro, depois em rodízio), na ordem original.
 */
export function limitarFotosPorEquipamento(fotos: FotoRelatorio[], limite: number | null | undefined): FotoRelatorio[] {
  if (!limite || limite <= 0 || fotos.length <= limite) return fotos;
  const antes = fotos.filter((f) => f.momento === "ANTES"), depois = fotos.filter((f) => f.momento === "DEPOIS");
  const outras = fotos.filter((f) => f.momento !== "ANTES" && f.momento !== "DEPOIS");
  // Os três montes em rodízio: o limite reparte entre antes, depois e as demais (um de cada vez)
  const ficam = new Set(divisaoJusta([antes, depois, outras].filter((g) => g.length), limite).grupos.flat());
  return fotos.filter((f) => ficam.has(f));
}
