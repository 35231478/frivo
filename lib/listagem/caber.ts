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

/** O telefone cortado não serve ("(62) 90000..." no tablet em pé): a coluna dele nunca fica mais estreita que um número */
export const PISO_TELEFONE = 128;
export const pisoDoConteudo = (titulo: string) => (/^(telefone|celular|whatsapp)\b/i.test(titulo) ? PISO_TELEFONE : undefined);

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

/**
 * Antes de tirar colunas, as colunas encolhem (zoom do navegador em 110 e 125%, menu fixo: pedido do Edione, 22/12):
 * cada uma cede o que tem acima do seu piso (pisoDaColuna), na proporção do que tem para ceder, até a soma caber. O
 * texto e o título quebram linha; o valor fica inteiro. Coluna sem `piso` (ações, caixa de marcar) não encolhe.
 * Devolve a largura nova só das que encolheram (vazio se já cabe ou se a largura é desconhecida).
 */
export interface ColunaQueEncolhe { id: string; largura?: number; piso?: number }
export function largurasQueCabem(colunas: ColunaQueEncolhe[], disponivel: number): Map<string, number> {
  const novas = new Map<string, number>();
  if (!(disponivel > 0)) return novas;
  const soma = colunas.reduce((s, c) => s + (c.largura ?? LARGURA_ELASTICA), 0);
  let excesso = soma - disponivel;
  if (excesso <= 0) return novas;
  const cedem = colunas.filter((c) => typeof c.largura === "number" && typeof c.piso === "number" && c.largura > c.piso);
  const folga = cedem.reduce((s, c) => s + ((c.largura as number) - (c.piso as number)), 0);
  if (!(folga > 0)) return novas;
  const parte = Math.min(1, excesso / folga);
  for (const c of cedem) {
    const corte = Math.ceil(((c.largura as number) - (c.piso as number)) * parte);
    const nova = Math.max(c.piso as number, (c.largura as number) - corte);
    novas.set(c.id, nova);
    excesso -= (c.largura as number) - nova;
  }
  return novas;
}

/**
 * Tabela com largura real (lista de OS e Atividades, como no Field; pedido do Edione, 23/12): nada encolhe nem sai, a
 * tabela rola. Só quando sobra espaço (tela larga) a coluna `quem` fica com ele, para o navegador não esticar todas.
 */
export function larguraQueSobra(colunas: ColunaQueEncolhe[], quem: string | undefined, disponivel: number): Map<string, number> {
  const sobra = disponivel - colunas.reduce((s, c) => s + (c.largura ?? LARGURA_ELASTICA), 0);
  const alvo = colunas.find((c) => c.id === quem);
  return alvo && disponivel > 0 && sobra > 0 ? new Map([[alvo.id, (alvo.largura ?? LARGURA_ELASTICA) + sobra]]) : new Map();
}

/**
 * O piso de uma coluna que encolhe. O título quebra em até duas linhas (TabelaPro), então conta a metade dele (10 px, caixa
 * alta, espaçado: ~7 px por letra) ou a palavra mais longa, inteira; mais o respiro da célula (16 px) e a seta de ordenar
 * com o espaço dela (20 px).
 * - Texto: nunca menos de 96 px (cabe uma data, dd/mm/aaaa, que não quebra linha) nem de 55% da largura de desenho (o
 *   texto quebra, mas não vira uma tira).
 * - Valor (à direita, sem quebra): nunca menos de 112 px (cabe 1.234.567,89) nem de 70% da largura de desenho.
 */
export const PISO_TEXTO = 96;
export const PISO_VALOR = 112;
export function pisoDaColuna(titulo: string, largura: number, opcoes: { ordenavel?: boolean; minimo?: number; valor?: boolean } = {}): number {
  // A palavra mais longa não quebra: ela cabe inteira na linha ("RECEBIMENTO", ~8 px por letra em caixa alta espaçada)
  const maiorPalavra = Math.max(0, ...titulo.split(/\s+/).map((p) => p.length));
  const texto = Math.max((titulo.length * 7) / 2, maiorPalavra * 8);
  const doTitulo = Math.ceil(texto + 16 + (opcoes.ordenavel ? 20 : 0));
  const base = opcoes.valor ? Math.max(PISO_VALOR, Math.round(largura * 0.7)) : Math.max(PISO_TEXTO, Math.round(largura * 0.55));
  return Math.min(largura, Math.max(opcoes.minimo ?? 0, doTitulo, base));
}

/**
 * A ordem em que as colunas saem quando nem encolhidas cabem (pedido do Edione, 22/12: o corte automático vale para
 * todas as listas do financeiro). A ordem declarada na lista (`saiSemEspaco`) vem primeiro; depois saem, sozinhas, as
 * outras colunas que a pessoa pode desligar no menu "Colunas":
 *  - as de texto antes das de valor (o valor é o que a lista soma);
 *  - em cada grupo, da direita para a esquerda (a da direita é a menos importante na leitura).
 * Nunca saem: a fixa (seleção, ações), a obrigatória, a sem título e a 1ª coluna de dados (a que identifica a linha).
 */
export interface ColunaComSaida { id: string; sai?: number; fixa?: boolean; obrigatoria?: boolean; semTitulo?: boolean; valor?: boolean }
export function ordemDeSaida(colunas: ColunaComSaida[]): Map<string, number> {
  const ordem = new Map<string, number>();
  const podeSair = (c: ColunaComSaida) => !c.fixa && !c.obrigatoria && !c.semTitulo;
  const primeira = colunas.find((c) => !c.fixa && !c.semTitulo)?.id;
  let n = 0;
  for (const c of colunas.filter((c) => podeSair(c) && typeof c.sai === "number").sort((a, b) => (a.sai as number) - (b.sai as number))) ordem.set(c.id, ++n);
  const resto = colunas.filter((c) => podeSair(c) && typeof c.sai !== "number" && c.id !== primeira).reverse();
  for (const c of [...resto.filter((c) => !c.valor), ...resto.filter((c) => c.valor)]) ordem.set(c.id, ++n);
  return ordem;
}
