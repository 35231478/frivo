/**
 * LISTA GRANDE EM LOTES (cliente com 200 equipamentos) — regra pura.
 *
 * A lista longa mostra um lote por vez, com "Ver mais" no fim. O total fica sempre à vista: nada some sem aviso.
 */
export const LOTE = 25;

/** Quantos aparecem: um lote por clique em "Ver mais", sem passar do total */
export const quantosMostrar = (total: number, lotes: number, tamanho = LOTE) => Math.min(total, Math.max(1, lotes) * tamanho);

/** "Mostrando 25 de 200" */
export const textoDoLote = (mostrados: number, total: number) => `Mostrando ${mostrados} de ${total}`;

/** "Ver mais 25"; no último lote, só o que falta ("Ver mais 8") */
export const textoVerMais = (mostrados: number, total: number, tamanho = LOTE) => `Ver mais ${Math.min(tamanho, total - mostrados)}`;

/**
 * Corta uma lista já agrupada em `n` itens, na ordem dos grupos: o grupo que começa depois do corte não entra, e cada
 * grupo diz quantos itens tem no total.
 */
export function cortarGrupos<G extends { itens: readonly unknown[] }>(grupos: readonly G[], n: number): (G & { total: number })[] {
  const saida: (G & { total: number })[] = [];
  let resta = n;
  for (const g of grupos) {
    if (resta <= 0) break;
    saida.push({ ...g, itens: g.itens.slice(0, resta) as unknown as G["itens"], total: g.itens.length });
    resta -= g.itens.length;
  }
  return saida;
}

/** Os locais (unidades) diferentes de uma lista de equipamentos; com mais de um, a tela diz o local de cada um */
export function variosLocais(locais: Iterable<string | null | undefined>): boolean {
  const vistos = new Set<string>();
  for (const l of locais) {
    vistos.add((l ?? "").trim().toLowerCase());
    if (vistos.size > 1) return true;
  }
  return false;
}
