"use client";

/**
 * LINHAS DE ITEM só com o teclado, como no Conta Azul (orçamento, venda, contrato, compra, movimentação, kit, NF-e).
 *  - Enter num campo da linha: o próximo campo dela; no fim da linha, o primeiro da linha de baixo;
 *  - Enter ou Tab no fim da ÚLTIMA linha: nasce outra, com o foco no primeiro campo;
 *  - última linha em branco: o Tab sai da lista sem criar outra.
 *
 * Como ligar: `{...LINHAS_TECLADO}` na caixa que envolve as linhas e o botão de adicionar; `data-linha-item` em cada linha
 * ("vazia" ou "cheia"); `data-nova-linha` no botão que adiciona (ou na pesquisa que adiciona, no orçamento).
 * Só no computador: no celular o Enter do teclado da tela continua o mesmo.
 */
import type { KeyboardEvent } from "react";
import { noComputador } from "@/components/ui/padrao-janela";

const CAMPOS = ["input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([readonly])", "select", "textarea[data-enter-segue]:not([readonly])", "[role=combobox]"]
  .map((s) => `${s}:not([disabled]):not([tabindex="-1"])`).join(", ");

/** Os campos da linha, na ordem da tela (os de uma lista aberta dentro dela não contam) */
const camposDa = (linha: Element) => [...new Set(linha.querySelectorAll<HTMLElement>(CAMPOS))].filter((c) => !c.closest("[data-lista-busca], [role=listbox]"));
const linhasDe = (caixa: Element) => [...caixa.querySelectorAll<HTMLElement>("[data-linha-item]")];

function focar(campo: HTMLElement | undefined) {
  if (!campo) return;
  campo.focus();
  if (campo instanceof HTMLInputElement) campo.select();
}

function aoTeclar(e: KeyboardEvent<HTMLElement>) {
  const alvo = e.target as HTMLElement;
  const enter = e.key === "Enter", tab = e.key === "Tab" && !e.shiftKey;
  if ((!enter && !tab) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.nativeEvent.isComposing) return;
  // Quem já usou a tecla (a lista aberta, que escolhe com Enter) fica com ela
  if (e.defaultPrevented && !alvo.hasAttribute("data-enter-segue")) return;
  const caixa = e.currentTarget, linha = alvo.closest<HTMLElement>("[data-linha-item]");
  if (!linha || !caixa.contains(linha) || !noComputador()) return;
  const campos = camposDa(linha), i = campos.indexOf(alvo);
  if (i < 0) return;
  const fim = i === campos.length - 1;
  if (!fim) { if (enter) { e.preventDefault(); focar(campos[i + 1]); } return; }
  const linhas = linhasDe(caixa), n = linhas.indexOf(linha);
  // As linhas só de leitura (as peças do serviço) não têm campo: não contam como a linha de baixo
  const abaixo = linhas.slice(n + 1).find((l) => camposDa(l).length);
  if (abaixo) { if (enter) { e.preventDefault(); focar(camposDa(abaixo)[0]); } return; }
  const nova = caixa.querySelector<HTMLElement>("[data-nova-linha]");
  if (!nova || (nova as HTMLButtonElement).disabled) return;
  if (linha.dataset.linhaItem === "vazia") { if (enter) e.preventDefault(); return; }
  e.preventDefault();
  if (nova instanceof HTMLInputElement) { focar(nova); return; }
  nova.click();
  // A linha nova aparece na próxima pintura
  let tentativas = 0;
  const procurar = () => {
    const ultima = linhasDe(caixa).at(-1);
    if (ultima && ultima !== linha && !linhas.includes(ultima)) focar(camposDa(ultima)[0]);
    else if (++tentativas < 10) setTimeout(procurar, 20);
  };
  setTimeout(procurar, 0);
}

export const LINHAS_TECLADO = { onKeyDown: aoTeclar, "data-linhas-teclado": "" } as const;
/** O estado da linha para o teclado: a em branco não puxa outra */
export const linhaDoTeclado = (preenchida: boolean) => ({ "data-linha-item": preenchida ? "cheia" : "vazia" }) as const;
