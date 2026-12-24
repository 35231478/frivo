"use client";

/**
 * DIGITAÇÃO SÓ COM O TECLADO: o que as listas de escolha (BuscaSelect, SelectCadastroRapido, CampoCadastro) têm em comum.
 *  - escolheu com Enter: o foco vai para o próximo campo da tela, como no Conta Azul;
 *  - o cadastro criado pelo "+ Novo" volta escolhido, com o foco no campo dele;
 *  - com a lista fechada, a primeira letra já abre e pesquisa.
 * Só no computador: no celular, mudar o foco sozinho abriria o teclado da tela.
 */
import { noComputador } from "@/components/ui/padrao-janela";

const CAMPOS = [
  "input:not([type=hidden]):not([type=file]):not([readonly])", "select", "textarea:not([readonly])",
  "[role=combobox]", "button[aria-haspopup=listbox]", "button[role=radio]", "button[role=switch]",
].map((s) => `${s}:not([disabled]):not([tabindex="-1"]):not([aria-hidden=true])`).join(", ");

const visivel = (el: HTMLElement) => el.getClientRects().length > 0;

/** Um campo de formulário (e não um filtro de lista, em que escolher já filtra e o foco fica onde está) */
const emFormulario = (caixa: HTMLElement) => !!caixa.closest("[data-form-campo], form, [role=dialog]") && !caixa.closest("[data-filtros-da-lista]");

/** O primeiro campo depois de `caixa`, na ordem da tela e na mesma janela; null quando ela é a última */
export function campoDepoisDe(caixa: HTMLElement, aparece: (el: HTMLElement) => boolean = visivel): HTMLElement | null {
  const raiz = caixa.closest<HTMLElement>("[role=dialog]") ?? caixa.closest("form") ?? document.body;
  return [...raiz.querySelectorAll<HTMLElement>(CAMPOS)].find((el) => !caixa.contains(el)
    && !!(caixa.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
    // Uma janela aberta por cima dentro do mesmo bloco não é a continuação deste formulário
    && el.closest("[role=dialog]") === caixa.closest("[role=dialog]") && aparece(el)) ?? null;
}

/** Foca sem abrir a lista do campo (`data-foco-inicial`): quem abre é a digitação */
function focarSemAbrir(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.setAttribute("data-foco-inicial", "");
  el.focus();
  el.removeAttribute("data-foco-inicial");
}

/** O foco ainda é da lista (ou de ninguém, porque ela saiu da tela)? Se a tela já o levou para outro lugar, fica lá */
const focoLivre = (caixa: HTMLElement) => {
  const ativo = document.activeElement;
  return !ativo || ativo === document.body || caixa.contains(ativo) || ativo.contains(caixa);
};

/** Devolve o foco ao próprio campo (o botão ou a caixa de texto dele) */
export function focarOCampo(caixa: HTMLElement | null) {
  focarSemAbrir(caixa?.querySelector<HTMLElement>("[role=combobox], button[aria-haspopup=listbox], input"));
}

/** Escolheu com Enter: segue para o próximo campo. Sem próximo (ou num filtro, ou no celular), fica no próprio campo */
export function seguirParaOProximo(caixa: HTMLElement | null) {
  // Depois de a tela mostrar o escolhido: um campo pode aparecer ou ser liberado por ele (o Local, pelo cliente)
  setTimeout(() => {
    if (!caixa?.isConnected || !focoLivre(caixa)) return;
    const proximo = noComputador() && emFormulario(caixa) ? campoDepoisDe(caixa) : null;
    if (proximo) focarSemAbrir(proximo); else focarOCampo(caixa);
  }, 0);
}

/** O cadastro rápido salvou: o foco volta ao campo, já com o criado (a janela fecha antes) */
export function voltarAoCampo(caixaRef: { readonly current: HTMLElement | null }) {
  setTimeout(() => { const caixa = caixaRef.current; if (caixa && noComputador() && focoLivre(caixa)) focarOCampo(caixa); }, 0);
}

/** A tecla é uma letra ou um número digitado (e não um atalho)? Com a lista fechada, ela abre a lista já pesquisando */
export const ehDigitacao = (e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) =>
  e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;

/** O cursor no fim do que já foi digitado (a caixa de pesquisa abre com a primeira letra) */
export const cursorNoFim = (e: { currentTarget: HTMLInputElement }) => {
  const n = e.currentTarget.value.length;
  e.currentTarget.setSelectionRange(n, n);
};
