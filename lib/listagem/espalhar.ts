/**
 * Monitor largo (24/12): a coluna elástica ficava com todo o espaço que sobra, e a linha tinha metade da tela vazia entre o
 * nome e o valor. A elástica fica com o que o conteúdo dela pede, e a sobra vai para todas as colunas, na proporção da
 * largura de cada uma, como na lista de clientes do Conta Azul. Ninguém encolhe abaixo do conteúdo e a soma não muda.
 */
export interface ColunaEspalha {
  id: string;
  /** A largura de agora; sem ela, a elástica (o navegador dá o que resta) */
  largura?: number;
  /** Só na que fica com a sobra: o que o conteúdo, o título e a reserva dela pedem */
  pede?: number;
  /** Caixa de marcar, ações e a coluna que a pessoa ajustou não mudam */
  parada?: boolean;
}

/** Com menos do que isto sobrando, a linha já está cheia (notebook): nada muda */
export const SOBRA_MINIMA = 120;

/** As larguras novas; a última elástica fica de fora, para o navegador lhe dar o resto exato. Vazio: nada muda */
export function espalharSobra(colunas: ColunaEspalha[], disponivel: number): Map<string, number> {
  const novas = new Map<string, number>();
  if (!(disponivel > 0)) return novas;
  const elasticas = colunas.filter((c) => c.largura === undefined);
  const resto = disponivel - colunas.reduce((s, c) => s + (c.largura ?? 0), 0);
  const deCada = elasticas.length ? resto / elasticas.length : 0;
  const agora = (c: ColunaEspalha) => c.largura ?? deCada;
  const usa = (c: ColunaEspalha) => (c.pede === undefined ? agora(c) : Math.min(agora(c), c.pede));
  const sobra = colunas.reduce((s, c) => s + agora(c) - usa(c), 0);
  if (sobra < SOBRA_MINIMA) return novas;
  const movem = colunas.filter((c) => !c.parada);
  const base = movem.reduce((s, c) => s + usa(c), 0);
  if (!(base > 0) || movem.length < 2) return novas;
  const exata = elasticas.filter((c) => !c.parada).at(-1) ?? movem.find((c) => c.pede !== undefined);
  for (const c of movem) novas.set(c.id, Math.floor(usa(c) * (1 + sobra / base)));
  if (exata?.largura === undefined && exata) novas.delete(exata.id);
  else if (exata) novas.set(exata.id, (novas.get(exata.id) as number) + disponivel - colunas.reduce((s, c) => s + (novas.get(c.id) ?? agora(c)), 0));
  return novas;
}
