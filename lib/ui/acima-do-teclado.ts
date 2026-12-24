/**
 * A lista que abre embaixo de um campo de pesquisa (cliente, serviço, produto) ficava atrás do teclado do celular: o
 * navegador só garante que o CAMPO apareça, não o que abre embaixo dele. Aqui o campo sobe para o alto da área visível
 * quando não sobra lugar para a lista. No computador, e com lugar de sobra, nada se mexe.
 */

/** O bastante para o Criar e mais duas ou três opções, com o rodapé da tela cheia, que fica por cima da lista */
export const LUGAR_DA_LISTA = 320;
/** O rótulo do campo continua à vista */
const RESPIRO = "3.5rem";
/** O teclado costuma abrir neste tempo: a conta é feita mesmo que o navegador não avise */
const ESPERA_DO_TECLADO_MS = 400;
/** Até quando o aviso de um teclado lento ainda vale. Depois, mudar a altura (a barra do navegador) não mexe na tela */
const LIMITE_DO_TECLADO_MS = 1500;

/** Falta lugar embaixo do campo para a lista, na parte da tela que o teclado deixou livre? */
export const faltaLugar = (fundoDoCampo: number, alturaVisivel: number, lugar = LUGAR_DA_LISTA) => alturaVisivel - fundoDoCampo < lugar;

const noCelular = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 767px)").matches;

/** Chame ao abrir a lista (o foco do campo). Devolve o desligar. */
export function subirAcimaDoTeclado(campo: HTMLElement | null): () => void {
  if (!campo || !noCelular()) return () => undefined;
  const visivel = window.visualViewport;
  const conferir = () => {
    if (!campo.isConnected) return;
    const desvio = visivel?.offsetTop ?? 0;
    if (!faltaLugar(campo.getBoundingClientRect().bottom - desvio, visivel?.height ?? window.innerHeight)) return;
    campo.style.scrollMarginTop = RESPIRO;
    campo.scrollIntoView({ block: "start" });
  };
  const desligar = () => { visivel?.removeEventListener("resize", conferir); clearTimeout(conta); clearTimeout(fim); };
  visivel?.addEventListener("resize", conferir);
  const conta = setTimeout(conferir, ESPERA_DO_TECLADO_MS);
  const fim = setTimeout(desligar, LIMITE_DO_TECLADO_MS);
  return desligar;
}
