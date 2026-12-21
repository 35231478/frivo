/**
 * A ÁREA VISÍVEL do app do técnico (PWA na tela de início, iPhone e Android) — regras PURAS.
 *
 * No iPhone (e no Chrome do Android, por padrão) o teclado NÃO encolhe a página: encolhe só a área visível
 * (`visualViewport`). Quem usa a altura da janela (100dvh, `innerHeight`) fica com o rodapé atrás do teclado — e quem
 * soma alturas fixas erra no iPhone instalado (o topo ganha a área do relógio, `safe-area-inset-top`). Por isso a tela
 * Chat mede: a altura visível de verdade, o topo e a barra inferior como estão desenhados.
 */

/** Quanto a área visível precisa encolher (sem zoom) para contar como teclado aberto */
export const TECLADO_MIN_PX = 120;

export interface AreaVisivel {
  /** A altura que se vê agora (sem o teclado) */
  altura: number;
  /** Quanto a área visível desceu na página (o iPhone rola a página ao abrir o teclado) */
  deslocamento: number;
  /** O teclado está aberto: a barra inferior some e o rodapé do chat encosta no teclado */
  teclado: boolean;
}

/**
 * O teclado está aberto? A área visível encolheu bem (não é zoom de pinça) e há um campo de texto em foco — a barra de
 * endereço do navegador que some/aparece e o zoom não contam.
 */
export function tecladoAberto(a: { alturaJanela: number; alturaVisivel: number; escala?: number; focoEmCampo: boolean }): boolean {
  if (!a.focoEmCampo) return false;
  if ((a.escala ?? 1) > 1.05) return false;
  return a.alturaJanela - a.alturaVisivel > TECLADO_MIN_PX;
}

/** O que a tela usa, a partir da janela (com ou sem `visualViewport`, que navegador antigo e teste não têm). */
export function areaVisivelDe(janela: { innerHeight: number; visualViewport?: { height: number; offsetTop: number; scale?: number } | null }, focoEmCampo: boolean): AreaVisivel {
  const vv = janela.visualViewport;
  const altura = Math.round(vv?.height ?? janela.innerHeight);
  return {
    altura,
    deslocamento: Math.max(0, Math.round(vv?.offsetTop ?? 0)),
    teclado: tecladoAberto({ alturaJanela: janela.innerHeight, alturaVisivel: altura, escala: vv?.scale, focoEmCampo }),
  };
}

/**
 * G9 (teste de campo 19/12, OS-4479): a PÁGINA está deslocada? No app só a área do app rola ([data-rolagem-app]); a
 * página fica parada. O iPhone rola a página para mostrar o campo acima do teclado e, quando o campo sai da tela com o
 * teclado aberto (o resumo do Concluir, ao concluir), pode não voltar: a área do app fica subida e o fim da tela, vazio.
 */
export function paginaDeslocada(janela: { scrollY?: number; pageYOffset?: number; visualViewport?: { offsetTop: number; scale?: number } | null }): boolean {
  // zoom de pinça: o deslocamento é do técnico (ele está olhando de perto), não do teclado
  if ((janela.visualViewport?.scale ?? 1) > 1.05) return false;
  return Math.round(janela.scrollY ?? janela.pageYOffset ?? 0) !== 0 || Math.round(janela.visualViewport?.offsetTop ?? 0) > 0;
}

/** O campo em foco é de digitar (abre teclado)? */
export function ehCampoDeTexto(el: Element | null | undefined): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") return !["checkbox", "radio", "button", "submit", "file", "range", "color"].includes((el as HTMLInputElement).type);
  return (el as HTMLElement).isContentEditable === true;
}

/**
 * Hotfix do chat no iPhone instalado (06/12) — onde fica a tela Chat (camada fixa entre o topo e a barra de baixo).
 * Sem teclado, ela segue a MESMA casca da barra: o fim dela é `--tec-barra` acima do fim da área do app (app-08: a
 * barra fica inteira dentro dela) — a caixa de escrever e os
 * chips ficam colados em cima da barra, sem faixa, qualquer que seja a área visível que o aparelho informe. Antes, a
 * altura vinha da área visível (que no app instalado termina antes da tela) e sobrava uma faixa entre o chat e a barra.
 * Com o teclado aberto, a barra some e a tela vai até a área visível (o campo logo acima do teclado).
 */
export function posicaoDaTelaChat(a: AreaVisivel): { top: string; bottom?: string; height?: string } {
  const top = `calc(var(--tec-topo, 0px) + ${a.deslocamento}px)`;
  if (a.teclado) return { top, height: `calc(${a.altura}px - var(--tec-topo, 0px) - var(--tec-barra, 0px))` };
  return { top, bottom: "var(--tec-barra, 0px)" };
}
