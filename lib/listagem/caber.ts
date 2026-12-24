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
 * O mesmo, com o conteúdo medido: a sobra vai antes para as colunas que cortam ou quebram linha, na proporção do que falta
 * a cada uma, e só o resto fica com `quem`. Ninguém encolhe. Sem sobra, ou sem nada cortado, devolve vazio.
 */
export function sobraParaQuemCorta(colunas: { id: string; largura: number; natural: number; parada?: boolean }[], quem: string | undefined, disponivel: number): Map<string, number> {
  const sobra = disponivel - colunas.reduce((s, c) => s + c.largura, 0);
  const falta = new Map(colunas.filter((c) => !c.parada && c.natural > c.largura).map((c) => [c.id, Math.ceil(c.natural - c.largura)]));
  const total = [...falta.values()].reduce((s, n) => s + n, 0);
  const alvo = colunas.find((c) => c.id === quem);
  if (!(disponivel > 0) || sobra <= 0 || !total || !alvo) return new Map();
  const parte = Math.min(1, sobra / total);
  const novas = new Map(colunas.filter((c) => falta.has(c.id)).map((c) => [c.id, c.largura + Math.floor((falta.get(c.id) as number) * parte)]));
  const dado = [...novas].reduce((s, [id, n]) => s + n - (colunas.find((c) => c.id === id) as { largura: number }).largura, 0);
  novas.set(alvo.id, (novas.get(alvo.id) ?? alvo.largura) + sobra - dado);
  return novas;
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
/** O que o título pede, quebrado em até duas linhas */
export function pisoDoTitulo(titulo: string, ordenavel = false): number {
  // A palavra mais longa não quebra: ela cabe inteira na linha ("RECEBIMENTO", ~8 px por letra em caixa alta espaçada)
  const maiorPalavra = Math.max(0, ...titulo.split(/\s+/).map((p) => p.length));
  return Math.ceil(Math.max((titulo.length * 7) / 2, maiorPalavra * 8) + 16 + (ordenavel ? 20 : 0));
}
/**
 * O mesmo, com o título medido na tela: `linha`, a célula com o título numa linha só; `palavra`, com uma palavra por linha.
 * O que sobra fora do texto (a seta, o respiro) sai das duas medidas, e o texto se divide em até duas linhas.
 */
export function pisoMedidoDoTitulo(titulo: string, linha: number, palavra: number): number {
  const palavras = titulo.trim().split(/\s+/), tudo = palavras.join(" ").length;
  const maior = Math.max(...palavras.map((p) => p.length));
  if (palavras.length < 3 || maior >= tudo) return Math.ceil(palavra);
  // A melhor quebra em duas linhas: a que deixa a linha mais comprida menor
  let metade = tudo;
  for (let i = 1; i < palavras.length; i++) metade = Math.min(metade, Math.max(palavras.slice(0, i).join(" ").length, palavras.slice(i).join(" ").length));
  const texto = (linha - palavra) / (1 - maior / tudo);
  return Math.ceil(Math.max(palavra, linha - texto + (texto * metade) / tudo + 4));
}
export function pisoDaColuna(titulo: string, largura: number, opcoes: { ordenavel?: boolean; minimo?: number; valor?: boolean } = {}): number {
  const doTitulo = pisoDoTitulo(titulo, opcoes.ordenavel);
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

/**
 * A folga vai para a coluna que corta (anotação do Edione, 24/12: em Contas a receber o Resumo cortava com a Situação e a
 * Forma sobrando). Cada coluna chega com a largura de agora, a do conteúdo inteiro numa linha (`natural`) e o menor
 * tamanho que ela aceita (`piso`, o do título). As que têm mais do que o conteúdo pede cedem, na proporção da folga; as que
 * cortam recebem, na proporção do que falta, depois de cada título partido (largura abaixo do piso) ter o dele. Ninguém desce abaixo do próprio conteúdo nem recebe mais do que precisa, e a
 * soma não muda. Sem nada cortado, ou sem folga, devolve vazio.
 */
export interface ColunaComFolga { id: string; largura: number; natural: number; piso: number; parada?: boolean }
export function folgaParaQuemCorta(colunas: ColunaComFolga[]): Map<string, number> {
  const novas = new Map<string, number>();
  const falta = colunas.map((c) => (c.parada ? 0 : Math.max(0, Math.ceil(c.natural - c.largura))));
  const folga = colunas.map((c, i) => (c.parada || falta[i] ? 0 : Math.max(0, Math.floor(c.largura - Math.max(c.natural, c.piso)))));
  const totalFalta = falta.reduce((s, n) => s + n, 0), totalFolga = folga.reduce((s, n) => s + n, 0);
  if (Math.min(totalFalta, totalFolga) <= 0) return novas;
  // Primeiro a que está abaixo do próprio título, que partiria no meio da palavra; o resto vai para o conteúdo cortado
  const doTitulo = colunas.map((c, i) => Math.min(falta[i], Math.max(0, Math.ceil(c.piso - c.largura))));
  const totalTitulo = doTitulo.reduce((s, n) => s + n, 0), paraTitulo = Math.min(totalTitulo, totalFolga);
  const paraConteudo = Math.min(totalFalta - totalTitulo, totalFolga - paraTitulo);
  // O arredondamento fica com a última de cada lado: a soma das larguras é a mesma de antes
  const repartir = (partes: number[], total: number, passa: number, sinal: 1 | -1) => {
    if (passa <= 0) return;
    let resta = passa, ate = total;
    colunas.forEach((c, i) => {
      if (!partes[i]) return;
      const n = Math.round((resta * partes[i]) / ate);
      ate -= partes[i]; resta -= n;
      novas.set(c.id, (novas.get(c.id) ?? c.largura) + sinal * n);
    });
  };
  repartir(folga, totalFolga, paraTitulo + paraConteudo, -1);
  repartir(doTitulo, totalTitulo, paraTitulo, 1); repartir(falta.map((n, i) => n - doTitulo[i]), totalFalta - totalTitulo, paraConteudo, 1);
  return novas;
}
