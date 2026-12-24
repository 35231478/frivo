/**
 * O padrão das janelas (Modal) e das gavetas (Drawer) do sistema inteiro, como no Conta Azul:
 *  - três larguras fixas, as mesmas para janela e gaveta (no celular, a tela toda);
 *  - título em cima, uma linha, o conteúdo que rola só no meio, outra linha e o rodapé;
 *  - no rodapé, Cancelar à esquerda e a ação à direita.
 *
 * As classes ficam literais aqui (o Tailwind lê lib/).
 */
export type TamanhoJanela = "pequena" | "media" | "grande";

/** A largura de cada tamanho, em px */
export const LARGURA_JANELA: Record<TamanhoJanela, number> = { pequena: 480, media: 760, grande: 1120 };

/** Janela (Modal): a largura fixa; abaixo dela, a tela menos o respiro */
export const CLASSE_JANELA: Record<TamanhoJanela, string> = {
  pequena: "max-w-[480px]",
  media: "max-w-[760px]",
  grande: "max-w-[1120px]",
};

/** Gaveta (Drawer): a tela toda no celular; a partir de 640 px, a largura fixa (sem passar da tela) */
export const CLASSE_GAVETA: Record<TamanhoJanela, string> = {
  pequena: "w-full sm:w-[480px] sm:max-w-[calc(100vw-2rem)]",
  media: "w-full sm:w-[760px] sm:max-w-[calc(100vw-2rem)]",
  grande: "w-full sm:w-[1120px] sm:max-w-[calc(100vw-2rem)]",
};

/**
 * Janela e gaveta em tela cheia (os cadastros e a importação): o conteúdo na largura das páginas, 1606 px, a do Conta Azul
 * (lib/layout/largura-conteudo.ts), com 20 px de margem; o título, o X e o rodapé alinhados com ele. Eram 1120 e 1024 px.
 */
export const CLASSE_TELA_CHEIA = "w-full";
export const CLASSE_CORPO_TELA_CHEIA = "mx-auto w-full max-w-[1606px]";
export const BORDAS_TELA_CHEIA = "px-[max(1.25rem,calc((100%_-_1606px)/2))]";

/** Os nomes antigos do Modal (sm a 2xl) nos três tamanhos */
export type TamanhoModalAntigo = "sm" | "md" | "lg" | "xl" | "2xl";
const DO_MODAL: Record<TamanhoModalAntigo, TamanhoJanela> = { sm: "pequena", md: "pequena", lg: "media", xl: "grande", "2xl": "grande" };

export function tamanhoDaJanela(t: TamanhoJanela | TamanhoModalAntigo | undefined, padrao: TamanhoJanela = "pequena"): TamanhoJanela {
  if (!t) return padrao;
  return t in LARGURA_JANELA ? (t as TamanhoJanela) : DO_MODAL[t as TamanhoModalAntigo] ?? padrao;
}

/** Px das classes de largura do Tailwind que as gavetas antigas usavam */
const PX_TAILWIND: Record<string, number> = { sm: 384, md: 448, lg: 512, xl: 576, "2xl": 672, "3xl": 768, "4xl": 896, "5xl": 1024, "6xl": 1152, "7xl": 1280 };

/**
 * A `largura` antiga de uma gaveta (classes soltas, como "w-full sm:max-w-xl" ou "sm:w-[62vw] sm:max-w-[940px]") no
 * tamanho do padrão: vale a maior largura em px que as classes permitem. Até 576 px, pequena; até 800, média; acima,
 * grande. Sem número em px, média.
 */
export function tamanhoDaLargura(largura: string | undefined): TamanhoJanela {
  if (!largura) return "media";
  const px: number[] = [];
  for (const m of largura.matchAll(/(?:^|[\s:])(?:max-)?w-\[(\d+)px\]/g)) px.push(Number(m[1]));
  for (const m of largura.matchAll(/(?:^|[\s:])max-w-(sm|md|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl)\b/g)) px.push(PX_TAILWIND[m[1]]);
  if (!px.length) return "media";
  const maior = Math.max(...px);
  return maior <= 576 ? "pequena" : maior <= 800 ? "media" : "grande";
}

/* ───────── o rodapé: Cancelar à esquerda, a ação à direita ───────── */

const ROTULO_CANCELAR = /^(cancelar|voltar|fechar|não|nao|agora não|agora nao|descartar|sair)\b/i;
const ROTULO_ACAO_SECUNDARIA = /^(cancelar|voltar|fechar)\b/i;

const ehBotao = (el: Element) => el.matches("button, a[href], [role=button]");
/** Botão que envia o formulário (o <button> sem type dentro de um formulário também envia) */
export const ehEnviar = (b: Element) => b instanceof HTMLButtonElement ? b.type === "submit" && !!b.form : b.getAttribute("type") === "submit";
/** Um filho do rodapé: um botão, ou um invólucro com um botão só (ex.: o Button dentro de um Link, ou de uma dica) */
const botaoDe = (el: Element): HTMLElement | null => {
  if (ehBotao(el)) return el as HTMLElement;
  const dentro = el.querySelectorAll("button, a[href], [role=button]");
  return dentro.length === 1 ? (dentro[0] as HTMLElement) : null;
};

/** O último elemento do conteúdo: desce pelo último filho de cada nível (só os que aparecem) */
function ultimoNoFim(corpo: HTMLElement): HTMLElement[] {
  const cadeia: HTMLElement[] = [];
  let atual: HTMLElement | null = corpo;
  while (atual) {
    const filhos: HTMLElement[] = [...atual.children].filter((c) => c instanceof HTMLElement && !c.hidden && c.getAttribute("aria-hidden") !== "true" && c.tagName !== "SCRIPT" && c.tagName !== "STYLE" && c.tagName !== "TEMPLATE" && !(c.tagName === "INPUT" && (c as HTMLInputElement).type === "hidden")) as HTMLElement[];
    const ultimo: HTMLElement | undefined = filhos[filhos.length - 1];
    if (!ultimo) break;
    cadeia.push(ultimo);
    atual = ultimo;
  }
  return cadeia;
}

/**
 * Acha o rodapé de ações no fim do conteúdo de uma janela: a última fileira de botões (todos os filhos dela são
 * botões), com dois botões ou mais, ou com o botão de enviar o formulário. O que vem marcado com
 * `data-rodape-janela` vale sem procurar; `data-sem-rodape` no conteúdo desliga a procura. A fileira precisa estar
 * alinhada à direita ou nas pontas (justify-end ou justify-between): uma lista de opções empilhadas não é rodapé.
 */
export function acharRodape(corpo: HTMLElement, { oProprio = false }: { oProprio?: boolean } = {}): HTMLElement | null {
  const marcado = corpo.querySelector<HTMLElement>("[data-rodape-janela]");
  if (marcado) return marcado;
  if (corpo.closest("[data-sem-rodape]") || corpo.querySelector("[data-sem-rodape]")) return null;
  // Do mais fundo para cima: a fileira é o nível em que todos os filhos são botões
  // `oProprio`: o lugar do rodapé da gaveta (a prop `rodape`), em que os próprios filhos podem ser os botões
  const cadeia = oProprio ? [...ultimoNoFim(corpo).reverse(), corpo] : ultimoNoFim(corpo).reverse();
  for (const el of cadeia) {
    const filhos = [...el.children].filter((c) => !(c as HTMLElement).hidden);
    if (!filhos.length || ehBotao(el)) continue;
    const botoes = filhos.map(botaoDe);
    if (botoes.some((b) => !b)) continue;
    // Uma fileira de ações (alinhada à direita ou nas pontas), e não uma lista de opções empilhadas
    if (el !== corpo && !FILEIRA.test(el.getAttribute("class") ?? "")) return null;
    const enviar = (botoes as HTMLElement[]).some(ehEnviar);
    if ((botoes.length >= 2 && botoes.length <= 4) || enviar) return el;
    return null;
  }
  return null;
}

/** As classes de uma fileira de ações: alinhada à direita ou nas pontas (em qualquer largura) */
const FILEIRA = /(^|\s)([a-z]+:)?justify-(end|between)(\s|$)/;

/**
 * Marca o rodapé no padrão: `data-rodape-janela` na fileira (o CSS a prende embaixo, com a linha em cima) e
 * `data-cancelar-janela` no Cancelar (vai para a esquerda). Com um botão só, ele fica à direita. Devolve o rodapé.
 */
export function marcarRodape(rodape: HTMLElement | null): HTMLElement | null {
  if (!rodape) return null;
  if (!rodape.hasAttribute("data-rodape-janela")) rodape.setAttribute("data-rodape-janela", "auto");
  const filhos = [...rodape.children] as HTMLElement[];
  const jaMarcado = rodape.querySelector("[data-cancelar-janela]");
  if (!jaMarcado && filhos.length >= 2) {
    const cancelar = filhos.find((f) => ROTULO_CANCELAR.test((botaoDe(f)?.textContent ?? "").trim()));
    cancelar?.setAttribute("data-cancelar-janela", "");
  }
  return rodape;
}

/**
 * O botão da ação do rodapé (o que o Enter e o Ctrl+Enter confirmam): o de enviar, ou o último que não é Cancelar. A seta
 * do Salvar ▾ só abre um menu: contava como o último botão, e o Ctrl+Enter abria o menu em vez de salvar.
 */
export function acaoDoRodape(rodape: HTMLElement | null): HTMLElement | null {
  if (!rodape) return null;
  const botoes = [...rodape.querySelectorAll<HTMLElement>("button, a[href], [role=button]")]
    .filter((b) => !(b as HTMLButtonElement).disabled && b.getAttribute("aria-disabled") !== "true" && b.getAttribute("aria-haspopup") !== "menu" && !b.hidden && !b.closest("[data-cancelar-janela]"));
  const enviar = botoes.find(ehEnviar);
  if (enviar) return enviar;
  const acoes = botoes.filter((b) => !ROTULO_ACAO_SECUNDARIA.test((b.textContent ?? "").trim()));
  return acoes[acoes.length - 1] ?? null;
}
