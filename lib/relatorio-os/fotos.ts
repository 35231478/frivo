/**
 * FOTOS DO RELATÓRIO — as regras puras que o PDF e a página usam do mesmo jeito (teste de campo 05/12, PR R1).
 *
 *  - Faixas: as fotos de um equipamento saem em "Antes do serviço", "Depois do serviço" e, por último, as demais
 *    (de item do checklist, do formulário, do serviço). A legenda que só repete o nome da faixa não aparece.
 *  - Divisão justa: quando nem todas cabem (teto do PDF), cada grupo (equipamento) leva primeiro uma foto de antes e
 *    uma de depois, e o resto entra em rodízio entre os grupos. Nunca corta calado: devolve quantas ficaram de fora.
 */
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

export type IdFaixa = "antes" | "depois" | "outras";
export interface FaixaFotos { id: IdFaixa; titulo: string; fotos: FotoRelatorio[] }

export const TITULO_FAIXA: Record<IdFaixa, string> = {
  antes: "Antes do serviço",
  depois: "Depois do serviço",
  outras: "Outras fotos",
};

const faixaDe = (f: FotoRelatorio): IdFaixa => (f.momento === "ANTES" ? "antes" : f.momento === "DEPOIS" ? "depois" : "outras");

/** As faixas, na ordem antes, depois, outras; só as que têm foto. Sem antes nem depois, a única faixa vira "Fotos". */
export function faixasDeFotos(fotos: FotoRelatorio[]): FaixaFotos[] {
  const por: Record<IdFaixa, FotoRelatorio[]> = { antes: [], depois: [], outras: [] };
  for (const f of fotos) por[faixaDe(f)].push(f);
  const faixas = (["antes", "depois", "outras"] as IdFaixa[]).filter((id) => por[id].length).map((id) => ({ id, titulo: TITULO_FAIXA[id], fotos: por[id] }));
  if (faixas.length === 1 && faixas[0].id === "outras") faixas[0] = { ...faixas[0], titulo: "Fotos" };
  return faixas;
}

/** A legenda que vale mostrar embaixo da foto: a que só repete o título da faixa sai (null) */
export function legendaNaFaixa(f: FotoRelatorio): string | null {
  const l = (f.legenda ?? "").trim();
  if (!l) return null;
  if (f.momento === "ANTES" && l === TITULO_FAIXA.antes) return null;
  if (f.momento === "DEPOIS" && l === TITULO_FAIXA.depois) return null;
  return l;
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
