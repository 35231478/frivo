// @vitest-environment happy-dom
/** Tablet (24/12): a lista que abre embaixo de um campo ou botão aparece inteira (components/ui/caber-na-tela) */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useCaberNaTela } from "@/components/ui/caber-na-tela";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement, raiz: Root;
const caixas: Record<string, { left: number; top: number; width: number; height: number }> = {};
function Lista({ encolhe }: { encolhe?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  useCaberNaTela(ref, true, encolhe);
  return createElement("div", { "data-n": "rola", style: { overflowY: "auto" } }, createElement("div", { "data-n": "campo" }, createElement("ul", { ref, "data-n": "lista" })));
}
beforeEach(() => {
  vi.stubGlobal("innerWidth", 768); vi.stubGlobal("innerHeight", 1024); vi.stubGlobal("visualViewport", undefined);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const c = caixas[this.dataset.n ?? ""] ?? { left: 0, top: 0, width: 0, height: this.hasAttribute("data-barra-de-baixo") ? 60 : 0 };
    return { ...c, right: c.left + c.width, bottom: c.top + c.height, x: c.left, y: c.top, toJSON() {} } as DOMRect;
  });
  document.body.innerHTML = "<nav data-barra-de-baixo></nav><div id='r'></div>";
  caixa = document.getElementById("r") as HTMLDivElement; raiz = createRoot(caixa);
  Object.assign(caixas, { rola: { left: 0, top: 60, width: 768, height: 964 }, campo: { left: 20, top: 700, width: 200, height: 44 } });
});
afterEach(() => { act(() => raiz.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const montar = (encolhe?: boolean) => { act(() => { raiz.render(createElement(Lista, { encolhe })); }); return caixa.querySelector<HTMLElement>("[data-n=lista]")!; };
const rolou = () => caixa.querySelector<HTMLElement>("[data-n=rola]")!.scrollTop;

describe("a lista que abre cabe na tela", () => {
  it("menu que saía pela esquerda anda para dentro", () => {
    caixas.lista = { left: -86, top: 286, width: 256, height: 186 };
    const l = montar(true);
    expect(l.style.getPropertyValue("translate")).toMatch(/^94px/);
    expect(l.style.maxHeight).toBe("");
  });
  it("menu comprido para acima da barra de baixo e rola por dentro", () => {
    caixas.lista = { left: 135, top: 447, width: 256, height: 670 };
    expect(montar(true).style.maxHeight).toBe("509px"); // 1024 - 60 da barra - 8 de folga - 447
  });
  it("lista de um campo: rola só o que falta, sem tirar o campo da vista", () => {
    caixas.lista = { left: 20, top: 748, width: 200, height: 300 };
    montar();
    expect(rolou()).toBe(748 + 300 - (1024 - 60 - 8));
  });
  it("com o teclado aberto, conta com o que sobrou da tela; o campo não passa do alto", () => {
    vi.stubGlobal("visualViewport", { offsetTop: 0, height: 500, addEventListener() {}, removeEventListener() {} });
    caixas.lista = { left: 20, top: 748, width: 200, height: 900 };
    montar();
    expect(rolou()).toBe(700 - 60 - 8);
  });
  it("cabendo, nada se mexe", () => {
    caixas.lista = { left: 20, top: 200, width: 200, height: 300 };
    const l = montar();
    expect(rolou()).toBe(0);
    expect(l.getAttribute("style") ?? "").toBe("");
  });
  it("no iPad, o toque no vazio chega à página (e fecha o que está aberto); com mouse, o cursor não muda", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/@media \(hover: none\) and \(pointer: coarse\) \{\s+:where\(\[data-escritorio\], \[data-escritorio\] ~ \*\) \{ cursor: pointer;/);
  });
  it("as listas comuns usam a mesma conta", () => {
    for (const f of ["components/listagem/mais-filtros.tsx", "components/ui/busca-select.tsx", "components/ui/select-cadastro-rapido.tsx", "components/cadastros/campo-cadastro.tsx", "components/ui/combobox-codigo.tsx", "components/financeiro/seletor-contas.tsx"])
      expect(readFileSync(f, "utf8"), f).toMatch(/useCaberNaTela\(\w+, aberto/);
  });
});
