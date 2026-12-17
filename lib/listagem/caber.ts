/**
 * A tabela cabe na tela sem rolar na horizontal (anotação do Edione, 17/12: a lista de OS em 1366 cortava o Status e
 * escondia o Cliente atrás da rolagem).
 *
 * Cada coluna pode dizer em que ordem sai quando falta espaço (`sai`: 1 sai primeiro). Enquanto a soma das larguras
 * passa da largura disponível, a próxima da fila sai. Coluna sem `sai` nunca sai por aqui. Coluna elástica (sem
 * largura) conta como LARGURA_ELASTICA, o mesmo respiro que a tabela já reserva para ela.
 *
 * Só vale para quem não escolheu as colunas: quem liga ou desliga uma coluna no menu "Colunas" passa a ver
 * exatamente o que escolheu (e a tabela rola, se precisar).
 */
export const LARGURA_ELASTICA = 160;

export interface ColunaQueCabe { id: string; largura?: number; sai?: number }

/** Os ids das colunas que saem para a tabela caber em `disponivel` px (vazio se já cabe ou se a largura é desconhecida) */
export function colunasQueSaem(colunas: ColunaQueCabe[], disponivel: number): Set<string> {
  const saem = new Set<string>();
  if (!(disponivel > 0)) return saem;
  let soma = colunas.reduce((s, c) => s + (c.largura ?? LARGURA_ELASTICA), 0);
  const fila = colunas.filter((c) => typeof c.sai === "number").sort((a, b) => (a.sai as number) - (b.sai as number));
  for (const c of fila) {
    if (soma <= disponivel) break;
    saem.add(c.id);
    soma -= c.largura ?? LARGURA_ELASTICA;
  }
  return saem;
}
