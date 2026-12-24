// @vitest-environment happy-dom
/** Listas só com o teclado: ↓ da pesquisa entra na lista, ↑ ↓ andam nas linhas; na conciliação, a parada é o Conciliar. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { focoDaConciliacao } from "@/components/listagem/teclas-da-lista";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement; let root: Root; let computador = true;
const h = createElement as any;
beforeEach(() => {
  computador = true;
  vi.stubGlobal("matchMedia", () => ({ matches: computador, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const $ = (s: string) => document.body.querySelector(s) as HTMLElement;
const tecla = async (key: string, mais: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mais });
  await act(async () => { (document.activeElement ?? document.body).dispatchEvent(e); });
  return e.defaultPrevented;
};
const busca = h(CampoBusca, { valor: "", onChange: () => {}, placeholder: "Pesquisar" });
const mostrar = (...filhos: unknown[]) => act(async () => { root.render(h("div", null, busca, ...filhos)); });

describe("lista com seleção", () => {
  const caixas = ["a", "b"].map((id) => h("input", { key: id, type: "checkbox", id, "data-selecao-linha": id }));
  it("/ e ↓ entram na lista, as setas andam e ↑ na primeira volta à pesquisa", async () => {
    await mostrar(h("input", { type: "checkbox", id: "pagina", "data-selecao-pagina": "" }), ...caixas);
    await tecla("/");
    expect(document.activeElement).toBe($("[data-busca]"));
    expect(await tecla("ArrowDown")).toBe(true);
    expect(document.activeElement!.id).toBe("pagina");
    await tecla("ArrowDown"); await tecla("ArrowDown"); await tecla("ArrowDown");
    expect(document.activeElement!.id).toBe("b");
    await tecla("ArrowUp"); await tecla("ArrowUp"); await tecla("ArrowUp");
    expect(document.activeElement).toBe($("[data-busca]"));
  });
  it("sem linhas para marcar e no celular, a seta é do navegador", async () => {
    await mostrar();
    $("[data-busca]").focus();
    expect(await tecla("ArrowDown")).toBe(false);
    computador = false;
    await mostrar(...caixas);
    expect(await tecla("ArrowDown")).toBe(false);
  });
});

describe("conciliação", () => {
  const conciliar = vi.fn();
  const par = (id: string, falta = false) => h("div", { key: id, "data-par": id },
    h("button", { type: "button", id: `c-${id}`, disabled: falta, onClick: () => conciliar(id), "data-parada-lista": "" }, "Conciliar"),
    h("div", { "data-falta-no-par": "" }, h("input", { id: `cat-${id}` })));
  beforeEach(() => conciliar.mockReset());

  it("a parada é o Conciliar ou, no que falta preencher, a categoria; Ctrl+Enter concilia o par do foco", async () => {
    await mostrar(par("1"), par("2", true));
    $("[data-busca]").focus();
    await tecla("ArrowDown");
    expect(document.activeElement!.id).toBe("c-1");
    await tecla("ArrowDown");
    expect(document.activeElement!.id).toBe("cat-2");
    await tecla("Enter", { ctrlKey: true });
    expect(conciliar).not.toHaveBeenCalled();
    $("#cat-1").focus();
    await tecla("Enter", { ctrlKey: true });
    expect(conciliar.mock.calls).toEqual([["1"]]);
  });
  it("na categoria que falta, a seta passa ao par vizinho; com a lista aberta, a seta é dela", async () => {
    const abrir = vi.fn();
    const comLista = (id: string, aberta = false) => h("div", { key: id, "data-par": id }, h("button", { type: "button", disabled: true, "data-parada-lista": "" }, "Conciliar"),
      h("div", { "data-falta-no-par": "" }, h("button", { type: "button", role: "combobox", id: `lista-${id}`, "aria-expanded": aberta, onKeyDown: (e: any) => { if (e.key === "ArrowDown") abrir(id); } })));
    await mostrar(comLista("1"), comLista("2"), par("3"));
    $("[data-busca]").focus();
    await tecla("ArrowDown"); expect(document.activeElement!.id).toBe("lista-1");
    await tecla("ArrowDown"); expect(document.activeElement!.id).toBe("lista-2");
    await tecla("ArrowDown"); expect(document.activeElement!.id).toBe("c-3");
    await tecla("ArrowUp"); await tecla("ArrowUp"); expect(document.activeElement!.id).toBe("lista-1");
    await tecla("ArrowUp"); expect(document.activeElement).toBe($("[data-busca]"));
    expect(abrir).not.toHaveBeenCalled();
    await mostrar(comLista("1", true), comLista("2"));
    $("#lista-1").focus();
    await tecla("ArrowDown");
    expect(document.activeElement!.id).toBe("lista-1");
    expect(abrir.mock.calls).toEqual([["1"]]);
  });
  it("a tecla presa não concilia de novo", async () => {
    await mostrar(par("1"));
    $("#c-1").focus();
    expect(await tecla("Enter", { repeat: true })).toBe(true);
    expect(await tecla("Enter")).toBe(false);
  });
  it("conciliado, o foco vai ao próximo; na recusa, volta ao mesmo", async () => {
    vi.useFakeTimers();
    await mostrar(par("1"), par("2"), par("3"));
    $("#c-2").focus();
    let seguir = focoDaConciliacao("2");
    $("#c-2").blur();
    seguir(false); vi.advanceTimersByTime(100);
    expect(document.activeElement!.id).toBe("c-2");
    seguir = focoDaConciliacao("2");
    await mostrar(par("1"), par("3"));
    seguir(true); vi.advanceTimersByTime(100);
    expect(document.activeElement!.id).toBe("c-3");
    vi.useRealTimers();
  });
});
