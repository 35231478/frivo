/**
 * A rolagem horizontal da TabelaPro (components/listagem/tabela-pro), as contas puras.
 *
 * O problema (anotação do dono, 30/11): numa tabela larga e comprida (Configurações › Serviços, na gaveta), a barra
 * de rolagem horizontal do navegador fica no PÉ da tabela — só aparece depois de rolar a lista até o fim. Para ver a
 * última coluna da primeira linha, era preciso descer, arrastar e subir de novo.
 *
 * A solução, num componente só:
 *  1. **A barra fica no pé da área visível.** A barra nativa da tabela some e uma barra irmã (a "barra flutuante")
 *     acompanha a rolagem: enquanto o fim da tabela está abaixo do que se vê, ela sobe até o pé visível (da janela,
 *     da `<main>` ou da gaveta — o ancestral rolável mais baixo); no fim, volta ao lugar dela, logo abaixo da última
 *     linha. Não depende de `position: sticky`, que os cartões em volta (`overflow-hidden`, para o canto arredondado)
 *     e o painel da gaveta (`transform`) quebrariam: é um deslocamento medido a cada rolagem.
 *  2. **A primeira coluna fica presa à esquerda** (com a caixa de seleção antes dela, quando há): rolando para a
 *     direita, a linha continua identificada. Presa só quando cabe com folga (até 60% da largura visível).
 */

/** Altura da barra flutuante (px): a de uma barra fina do navegador, com folga para o dedo no trackpad */
export const ALTURA_BARRA = 14;

/** A coluna, para as contas (o mesmo formato da ColunaPro) */
export interface ColunaRolagem { id: string; fixa?: boolean; grudada?: boolean }

/**
 * As colunas presas à esquerda e o `left` de cada uma: as de serviço do começo (caixa de seleção) e a primeira coluna
 * de dados — a que identifica a linha. `null` quando não prende nada: sem coluna de dados, ou quando o que ficaria
 * preso passa de 60% da largura visível (numa gaveta estreita, a coluna presa comeria a tela).
 */
export function colunasPresas(
  visiveis: ColunaRolagem[],
  larguraDe: (c: ColunaRolagem) => number | undefined,
  larguraVisivel: number,
): Map<string, number> | null {
  const presas = new Map<string, number>();
  let left = 0;
  for (const c of visiveis) {
    if (c.grudada) return null; // a grudada à direita antes de qualquer dado: nada a prender
    presas.set(c.id, left);
    // A elástica (sem largura) presa: conta o mínimo que a tabela reserva para ela
    left += larguraDe(c) ?? 160;
    if (!c.fixa) {
      if (larguraVisivel > 0 && left > larguraVisivel * 0.6) return null;
      return presas;
    }
  }
  return null;
}

/**
 * Quanto a barra flutuante sobe (px, ≥ 0) para ficar no pé da área visível.
 *  - `barraFundo`: onde o pé da barra está no lugar dela (logo abaixo da tabela), em coordenadas da tela;
 *  - `visivelFundo`: o pé do que se vê (o menor entre a janela e os ancestrais que recortam);
 *  - `tabelaTopo`: o topo da área da tabela — a barra nunca sobe acima do cabeçalho (com a tabela quase fora da
 *    tela por cima, ela fica com a tabela).
 */
export function deslocamentoBarra(o: { barraFundo: number; visivelFundo: number; tabelaTopo: number; altura?: number }) {
  const altura = o.altura ?? ALTURA_BARRA;
  const sobe = o.barraFundo - o.visivelFundo;
  if (sobe <= 0) return 0; // o pé da tabela já está à vista: a barra no lugar dela
  // Sobe no máximo até encostar no topo da tabela (+ a própria altura): a tabela que saiu de vista leva a barra junto
  const maximo = Math.max(0, o.barraFundo - altura - (o.tabelaTopo + altura * 2));
  return Math.round(Math.min(sobe, maximo));
}

/** A propriedade `overflow` que recorta (ou rola) o conteúdo: o que não é `visible` */
const recorta = (v: string) => v !== "visible" && v !== "";

/**
 * O pé do que se vê do elemento: o menor entre a altura da janela e o pé de cada ancestral que recorta na vertical
 * (a `<main>` que rola, o corpo da gaveta, um cartão com `overflow-hidden`).
 */
export function fundoVisivel(el: Element): number {
  let fundo = typeof window === "undefined" ? Infinity : window.innerHeight;
  for (let p = el.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (recorta(s.overflowY) || recorta(s.overflow)) fundo = Math.min(fundo, p.getBoundingClientRect().bottom);
  }
  return fundo;
}
