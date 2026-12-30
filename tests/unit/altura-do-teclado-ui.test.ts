// @vitest-environment happy-dom
/** Celular (25/12): com o teclado aberto, o rodapé das janelas fica acima dele (components/ui/altura-do-teclado) */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ALTURA_MINIMA_PX, useAlturaDoTeclado } from "@/components/ui/altura-do-teclado";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const raiz = document.documentElement;
let vv: EventTarget & { height: number; offsetTop: number; scale: number };
let sair = async () => {};
const Casca = () => { useAlturaDoTeclado(); return null; };
const montar = async (toque = true) => {
  vi.stubGlobal("matchMedia", () => ({ matches: toque }));
  const r = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => r.render(createElement(Casca)));
  sair = () => act(async () => r.unmount());
};
const teclado = (altura: number, deslocamento = 0) => { vv.height = altura; vv.offsetTop = deslocamento; vv.dispatchEvent(new Event("resize")); };

beforeEach(() => {
  document.body.innerHTML = `<input id="campo"><button id="botao"></button>`;
  vi.stubGlobal("innerHeight", 844);
  vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", vv);
});
afterEach(async () => { await sair(); sair = async () => {}; vi.unstubAllGlobals(); });

describe("a altura que sobra com o teclado aberto", () => {
  it("abre e fecha com o teclado, e segue a página que o iPhone empurra", async () => {
    await montar();
    document.getElementById("campo")!.focus();
    teclado(508, 40);
    expect(raiz.hasAttribute("data-teclado")).toBe(true);
    expect([raiz.style.getPropertyValue("--altura-visivel"), raiz.style.getPropertyValue("--topo-visivel")]).toEqual(["508px", "40px"]);
    teclado(844);
    expect(raiz.hasAttribute("data-teclado")).toBe(false);
    expect(raiz.style.getPropertyValue("--altura-visivel")).toBe("");
  });
  it("sem campo em foco, com mouse ou com o telefone deitado, nada muda", async () => {
    await montar();
    document.getElementById("botao")!.focus();
    teclado(508);
    expect(raiz.hasAttribute("data-teclado")).toBe(false);
    document.getElementById("campo")!.focus();
    teclado(ALTURA_MINIMA_PX - 1);
    expect(raiz.hasAttribute("data-teclado")).toBe(false);
    await sair();
    await montar(false);
    teclado(508);
    expect(raiz.hasAttribute("data-teclado")).toBe(false);
  });
  it("ligada só na casca do escritório, com as janelas, a casca e a barra de baixo na folha de estilo", () => {
    expect(readFileSync("components/layout/mobile-shell.tsx", "utf8")).toContain("useAlturaDoTeclado();");
    const css = readFileSync("app/globals.css", "utf8");
    for (const alvo of ["[data-escritorio] {", "[data-barra-de-baixo] {", ".fixed:is(.inset-0, .inset-y-0) {", "[data-modal] > [data-painel-modal] {"]) expect(css).toContain(`:root:has([data-escritorio])[data-teclado] ${alvo}`);
  });
});
