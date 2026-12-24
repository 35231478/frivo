// @vitest-environment happy-dom
/**
 * LINHAS DE ITEM só com o teclado (components/ui/linhas-teclado): Enter anda pela linha, Enter ou Tab no fim da última
 * cria outra com o foco nela, a em branco não puxa outra; no orçamento, a pesquisa de itens anda com as setas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { ItensTabela, type CatalogoItem, type ItemTabela } from "@/components/orcamento/itens-tabela";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement; let root: Root; let computador = true;
beforeEach(() => {
  computador = true;
  vi.stubGlobal("matchMedia", () => ({ matches: computador, addEventListener() {}, removeEventListener() {} }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 1)); });
const $$ = (s: string) => [...document.body.querySelectorAll<HTMLElement>(s)];
const foco = () => document.activeElement as HTMLInputElement;
const tecla = async (key: string, mais: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mais });
  await act(async () => { foco().dispatchEvent(e); });
  await esperar();
  return e.defaultPrevented;
};
const escrever = async (v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(foco(), v);
    foco().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
};

function Lista() {
  const [ls, setLs] = useState([{ nome: "", qtd: "" }]);
  const mudar = (i: number, p: object) => setLs(ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return createElement("div", LINHAS_TECLADO, ls.map((l, i) => createElement("div", { key: i, ...linhaDoTeclado(!!l.nome) },
    createElement("input", { value: l.nome, "data-c": `nome${i}`, onChange: (e: any) => mudar(i, { nome: e.target.value }) }),
    createElement("input", { value: l.qtd, "data-c": `qtd${i}`, onChange: (e: any) => mudar(i, { qtd: e.target.value }) }),
    createElement("button", { type: "button" }, "Excluir"))),
  createElement("button", { type: "button", "data-nova-linha": "", onClick: () => setLs([...ls, { nome: "", qtd: "" }]) }, "Adicionar"));
}

describe("linhas de item", () => {
  const montar = async () => { await act(async () => { root.render(createElement(Lista)); }); $$("[data-c=nome0]")[0].focus(); };
  it("Enter anda na linha; no fim da última, Enter ou Tab cria outra com o foco nela", async () => {
    await montar();
    await escrever("Bomba");
    await tecla("Enter");
    expect(foco().dataset.c).toBe("qtd0");
    await tecla("Enter");
    expect(foco().dataset.c).toBe("nome1");
    await escrever("Filtro"); await tecla("Enter");
    expect(await tecla("Tab")).toBe(true);
    expect(foco().dataset.c).toBe("nome2");
  });
  it("a última em branco não puxa outra: o Tab sai da lista; Shift+Tab e Ctrl+Enter não são daqui", async () => {
    await montar();
    await tecla("Enter");
    expect(await tecla("Tab")).toBe(false);
    expect(await tecla("Enter", { ctrlKey: true })).toBe(false);
    expect(await tecla("Tab", { shiftKey: true })).toBe(false);
    expect($$("[data-linha-item]")).toHaveLength(1);
  });
  it("no fim de uma linha do meio, Enter desce para a de baixo", async () => {
    await montar();
    await escrever("Bomba"); await tecla("Enter"); await tecla("Enter");
    $$("[data-c=qtd0]")[0].focus();
    await tecla("Enter");
    expect(foco().dataset.c).toBe("nome1");
    expect($$("[data-linha-item]")).toHaveLength(2);
  });
  it("no celular nada muda", async () => {
    computador = false;
    await montar();
    await escrever("Bomba");
    expect(await tecla("Enter")).toBe(false);
    expect(foco().dataset.c).toBe("nome0");
  });
});

describe("orçamento, venda e contrato", () => {
  const CATALOGO = [
    { id: "s1", nome: "Instalação de split", valorPadrao: 500 }, { id: "s2", nome: "Limpeza química", valorPadrao: 180 },
  ] as CatalogoItem[];
  let itens: ItemTabela[] = [];
  function Tela() {
    const [l, setL] = useState<ItemTabela[]>([]);
    itens = l;
    return createElement(ItensTabela, { titulo: "Itens", labelAdicionar: "Pesquisar item", catalogo: CATALOGO, itens: l, onChange: setL, totalEditavel: true });
  }
  const busca = () => $$('input[aria-label="Pesquisar item"]')[0];
  beforeEach(async () => { await act(async () => { root.render(createElement(Tela)); }); await act(async () => { busca().focus(); }); });

  it("escolhido com Enter, o foco vai à quantidade; no fim da linha, volta à pesquisa", async () => {
    await escrever("quimica"); await tecla("Enter");
    expect(itens[0].catalogoId).toBe("s2");
    expect(foco().dataset.campo).toBe("quantidade");
    await tecla("Enter");
    expect(foco().dataset.campo).toBe("unitario");
    await tecla("Enter"); await tecla("Tab");
    expect(foco()).toBe(busca());
  });
  it("as setas andam e o Esc fecha só a lista", async () => {
    await tecla("ArrowDown"); await tecla("ArrowDown"); await tecla("Enter");
    expect(itens[0].catalogoId).toBe("s2");
    await act(async () => { busca().focus(); });
    expect($$("[data-opcao-catalogo]")).toHaveLength(2);
    expect(await tecla("Escape")).toBe(true);
    expect($$("[data-opcao-catalogo]")).toHaveLength(0);
    expect(await tecla("Escape")).toBe(false);
  });
  it("sem achar, a seta chega ao Usar sem cadastrar", async () => {
    await escrever("Frete especial"); await tecla("Enter");
    expect(itens).toHaveLength(0);
    await tecla("ArrowDown"); await tecla("Enter");
    expect(itens[0].descricao).toBe("Frete especial");
    expect(foco().dataset.campo).toBe("unitario");
  });
});
