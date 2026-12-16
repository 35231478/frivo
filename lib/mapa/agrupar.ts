/**
 * AGRUPAMENTO DOS PINOS POR REGIÃO (Operações › Mapa, padrão Field) — regra pura, sem Leaflet.
 *
 * Os pinos que ficariam a menos de `raioPx` pixels um do outro, na escala do mapa naquele zoom, viram um grupo com o
 * número de itens. Aproximar o mapa separa os grupos; clicar no grupo aproxima até caber os itens dele. A partir de
 * `ZOOM_SEM_GRUPOS` (nível da rua) só se juntam os que estão no mesmo endereço (`MESMO_LUGAR_PX`): aproximar não os
 * separaria, então o clique abre a lista do que está ali.
 *
 * Guloso e estável: os pontos entram na ordem recebida, cada um no primeiro grupo cujo centro esteja dentro do raio;
 * o centro do grupo é a média dos pontos dele.
 */
export const RAIO_GRUPO_PX = 56;
export const ZOOM_SEM_GRUPOS = 16;
/** A partir do ZOOM_SEM_GRUPOS só se juntam os que estão praticamente no mesmo ponto (o mesmo endereço) */
export const MESMO_LUGAR_PX = 4;

export interface PontoTela<T> { item: T; x: number; y: number }
export interface Grupo<T> { itens: T[]; x: number; y: number }

export function agrupar<T>(pontos: PontoTela<T>[], raioPx = RAIO_GRUPO_PX): Grupo<T>[] {
  const grupos: (Grupo<T> & { sx: number; sy: number })[] = [];
  const r2 = raioPx * raioPx;
  for (const p of pontos) {
    const g = grupos.find((c) => (c.x - p.x) ** 2 + (c.y - p.y) ** 2 <= r2);
    if (g) {
      g.itens.push(p.item);
      g.sx += p.x; g.sy += p.y;
      g.x = g.sx / g.itens.length; g.y = g.sy / g.itens.length;
    } else {
      grupos.push({ itens: [p.item], x: p.x, y: p.y, sx: p.x, sy: p.y });
    }
  }
  return grupos.map(({ itens, x, y }) => ({ itens, x, y }));
}
