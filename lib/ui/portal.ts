/**
 * Onde um menu ou dica em portal entra: no elemento em tela cheia, quando houver (ex.: a Relação de contas), senão no
 * body. O que fica fora do elemento em tela cheia não aparece por cima dele (a tela cheia do navegador é a camada mais alta).
 */
export function alvoPortal(): HTMLElement {
  return (document.fullscreenElement as HTMLElement | null) ?? document.body;
}
