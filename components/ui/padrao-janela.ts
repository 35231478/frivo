"use client";

/**
 * O padrão do Conta Azul ligado nas janelas (Modal), nas gavetas (Drawer) e na tela cheia, num lugar só:
 *  - o rodapé: a fileira de botões no fim do conteúdo vira o rodapé preso embaixo, com o Cancelar à esquerda e a ação
 *    à direita (lib/ui/janela.ts acha e marca; o CSS em app/globals.css arruma);
 *  - o teclado: Enter num campo confirma a ação do rodapé quando o campo não está num formulário (no formulário, o
 *    Enter já envia); Ctrl+Enter (⌘+Enter no Mac) confirma de qualquer campo, inclusive de uma caixa de texto;
 *    Ctrl+Shift+Enter salva e abre outro em branco, onde a tela tem o "Salvar e nova".
 */
import { useEffect } from "react";
import { acaoDoRodape, acharRodape, ehEnviar, marcarRodape } from "@/lib/ui/janela";
import { primeiroCampo } from "@/components/ui/tela-cheia";

/** Computador (mouse e teclado): no celular, focar um campo abre o teclado da tela por cima da janela */
export const noComputador = () => typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

/**
 * Ao abrir, no computador, o foco vai para o 1º campo do conteúdo (como no Conta Azul), para digitar direto; sem campo,
 * fica no painel. Um campo que já pegou o foco sozinho (autoFocus) fica. O foco inicial não abre a lista de um seletor
 * (`data-foco-inicial`). Devolve true quando focou um campo.
 */
export function focarPrimeiroCampo(painel: HTMLElement | null, corpo: HTMLElement | null): boolean {
  if (!painel || !corpo || !noComputador()) return false;
  const ativo = document.activeElement as HTMLElement | null;
  if (ativo && painel.contains(ativo) && ativo !== painel) return false;
  const campo = primeiroCampo(corpo);
  if (!campo) return false;
  campo.setAttribute("data-foco-inicial", "");
  campo.focus({ preventScroll: true });
  campo.removeAttribute("data-foco-inicial");
  return document.activeElement === campo;
}

/** A última ação foi do teclado? (o foco que some por um clique ou um toque não volta sozinho) */
let ultimaFoiTecla = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => { ultimaFoiTecla = true; }, true);
  window.addEventListener("pointerdown", () => { ultimaFoiTecla = false; }, true);
}

/**
 * O campo com o foco saiu da tela (Avançar trocou o passo, Salvar e nova limpou o formulário, a linha foi excluída): o
 * foco caía na página, e o Tab recomeçava do zero. Volta ao 1º campo do pedaço que ficou. Só pelo teclado, no computador.
 */
export function useFocoQueSumiu(painelRef: React.RefObject<HTMLElement | null>, aberto = true) {
  useEffect(() => {
    const painel = painelRef.current;
    if (!aberto || !painel || typeof MutationObserver === "undefined") return;
    let caminho: HTMLElement[] = [];
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const guardar = (alvo: Element | null) => {
      caminho = [];
      for (let el = alvo as HTMLElement | null; el && painel.contains(el); el = el.parentElement) caminho.push(el);
    };
    const entrou = (e: FocusEvent) => guardar(e.target as Element);
    // O foco inicial já pode ter chegado antes desta escuta
    guardar(document.activeElement);
    const mudou = () => {
      if (!caminho.length || caminho[0].isConnected || !ultimaFoiTecla || !noComputador()) return;
      clearTimeout(relogio);
      // Quem trocou o campo pode já ter escolhido para onde o foco vai: espera um instante
      relogio = setTimeout(() => {
        const ativo = document.activeElement;
        if (ativo && ativo !== document.body && ativo !== painel) return;
        const ficou = caminho.find((el) => el.isConnected && painel.contains(el)) ?? painel;
        caminho = [];
        const campo = primeiroCampo(ficou) ?? primeiroCampo(painel);
        campo?.setAttribute("data-foco-inicial", "");
        campo?.focus();
        campo?.removeAttribute("data-foco-inicial");
      }, 60);
    };
    painel.addEventListener("focusin", entrou);
    const olho = new MutationObserver(mudou);
    olho.observe(painel, { childList: true, subtree: true });
    return () => { painel.removeEventListener("focusin", entrou); olho.disconnect(); clearTimeout(relogio); };
  }, [aberto, painelRef]);
}

/** "Salvar e nova" e "Salvar e clonar": o foco volta ao 1º campo, sem abrir a lista dele. No celular, fica como estava */
export function voltarAoInicio(formulario: string) {
  if (!noComputador()) return;
  setTimeout(() => {
    const lugar = document.querySelector<HTMLElement>(formulario), campo = lugar && primeiroCampo(lugar);
    campo?.setAttribute("data-foco-inicial", "");
    campo?.focus({ preventScroll: true });
    campo?.removeAttribute("data-foco-inicial");
  }, 0);
}

/** O Ctrl+Shift+Enter desta tecla? Aciona o "Salvar e nova" da camada, quando ela tem um. Devolve true quando acionou */
export function teclaDeSalvarENovo(e: KeyboardEvent, painel: HTMLElement | null): boolean {
  if (e.key !== "Enter" || !e.shiftKey || !(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing || e.defaultPrevented) return false;
  const camada = painel?.closest('[role="dialog"]') ?? painel;
  const botao = [...(painel?.querySelectorAll<HTMLButtonElement>("[data-salvar-e-novo]") ?? [])].find((b) => b.closest('[role="dialog"]') === camada && !b.disabled);
  if (!botao) return false;
  e.preventDefault(); e.stopPropagation();
  // A tecla presa não salva o formulário seguinte, ainda em branco
  if (!e.repeat) botao.click();
  return true;
}

/**
 * Procura e marca o rodapé do conteúdo enquanto a camada está aberta, e de novo quando o conteúdo muda (um passo
 * seguinte, um botão que aparece). `oProprio`: o lugar do rodapé da gaveta, em que os filhos podem ser os botões.
 */
export function usePadraoRodape(aberto: boolean, corpoRef: React.RefObject<HTMLElement | null>, opcoes: { oProprio?: boolean } = {}) {
  const oProprio = !!opcoes.oProprio;
  useEffect(() => {
    if (!aberto) return;
    let anterior: HTMLElement | null = null;
    let quadro = 0;
    const marcar = () => {
      quadro = 0;
      const corpo = corpoRef.current;
      if (!corpo) return;
      const rodape = marcarRodape(acharRodape(corpo, { oProprio }));
      // O rodapé mudou de lugar (outro passo): o antigo volta a ser uma fileira comum
      if (anterior && anterior !== rodape && anterior.getAttribute("data-rodape-janela") === "auto") {
        anterior.removeAttribute("data-rodape-janela");
        anterior.querySelector(":scope > [data-cancelar-janela]")?.removeAttribute("data-cancelar-janela");
      }
      anterior = rodape;
    };
    marcar();
    // A gaveta monta o corpo depois de abrir (anima): se ainda não há corpo, tenta no próximo quadro
    const inicio = requestAnimationFrame(marcar);
    const corpo = corpoRef.current;
    const observador = typeof MutationObserver !== "undefined" && corpo
      ? new MutationObserver(() => { if (!quadro) quadro = requestAnimationFrame(marcar); })
      : null;
    if (observador && corpo) observador.observe(corpo, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(inicio);
      if (quadro) cancelAnimationFrame(quadro);
      observador?.disconnect();
    };
  }, [aberto, corpoRef, oProprio]);
}

const CAMPO_DE_LINHA = /^(text|email|tel|number|password|url|date|time|datetime-local|month|week)$/;

/** O campo em que o Enter confirma: uma caixa de uma linha (não busca, não lista que se abre, não caixa de texto) */
function campoQueConfirma(el: HTMLElement): boolean {
  if (!(el instanceof HTMLInputElement) || !CAMPO_DE_LINHA.test(el.type)) return false;
  if (el.getAttribute("role") === "combobox" || el.getAttribute("aria-expanded") === "true" || el.hasAttribute("aria-activedescendant")) return false;
  return !el.closest("[data-enter-proprio]");
}

/** O rodapé da camada: o último marcado dentro dela que não é de uma camada de dentro */
function rodapeDa(painel: HTMLElement): HTMLElement | null {
  const camada = painel.closest('[role="dialog"]');
  const todos = [...painel.querySelectorAll<HTMLElement>("[data-rodape-janela]")].filter((r) => r.closest('[role="dialog"]') === camada);
  return todos[todos.length - 1] ?? null;
}

/**
 * Enter e Ctrl+Enter na camada do topo. Devolve true quando confirmou (a tecla foi usada).
 *  - Ctrl+Enter / ⌘+Enter: de qualquer lugar da camada, a ação do rodapé;
 *  - Enter num campo de uma linha fora de formulário (ou num formulário sem botão de enviar): a ação do rodapé.
 * Quem já tratou o Enter (uma lista aberta, um campo que adiciona itens) chama preventDefault, e aqui nada acontece.
 */
export function teclaDeConfirmar(e: KeyboardEvent, painel: HTMLElement | null): boolean {
  if (teclaDeSalvarENovo(e, painel)) return true;
  if (e.key !== "Enter" || e.isComposing || e.defaultPrevented || e.altKey || e.shiftKey || !painel) return false;
  const alvo = e.target as HTMLElement | null;
  if (!alvo || !painel.contains(alvo)) return false;
  const comando = e.ctrlKey || e.metaKey;
  if (!comando) {
    if (!campoQueConfirma(alvo)) return false;
    const form = (alvo as HTMLInputElement).form;
    // No formulário com botão de enviar, o Enter é do navegador (envia o formulário)
    if (form && [...form.elements].some(ehEnviar)) return false;
  }
  const acao = acaoDoRodape(rodapeDa(painel));
  if (!acao) return false;
  e.preventDefault();
  e.stopPropagation();
  // Presa, a tecla não confirma o passo seguinte da janela
  if (!(comando && e.repeat)) acao.click();
  return true;
}
