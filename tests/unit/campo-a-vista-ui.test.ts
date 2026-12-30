// @vitest-environment happy-dom
/** Tablet (24/12): o campo tocado não fica atrás do teclado nem do rodapé preso da janela (components/ui/campo-a-vista) */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { deixarCampoAVista, useCampoAVista } from "@/components/ui/campo-a-vista";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const montar = async (e: React.ReactElement) => { const d = document.body.appendChild(document.createElement("div")), r = createRoot(d); await act(async () => r.render(e)); return { sair: () => act(async () => r.unmount()) }; };

let topoDoCampo = 600, rolaAte = 900;
const rola = () => document.getElementById("rola")!;
beforeEach(() => {
  rolaAte = 900;
  document.body.innerHTML = `<div id="rola" style="overflow-y:auto"><input id="campo"><input id="marca" type="checkbox"><div id="rodape" style="position:sticky"><button id="salvar"></button></div></div>`;
  Object.defineProperties(rola(), { scrollHeight: { value: 2000 }, clientHeight: { value: 800 } });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const [top, height] = this.id === "rola" ? [100, rolaAte - 100] : this.id === "rodape" ? [440, 60] : [topoDoCampo - rola().scrollTop, 40];
    return { top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON() {} } as DOMRect;
  });
  document.elementFromPoint = () => null;
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const teclado = (altura: number) => vi.stubGlobal("visualViewport", { offsetTop: 0, height: altura, addEventListener() {}, removeEventListener() {} });

describe("o campo em foco à vista", () => {
  it("sobe acima do teclado", () => {
    topoDoCampo = 600; teclado(500);
    deixarCampoAVista(document.getElementById("campo"));
    expect(rola().scrollTop).toBe(600 + 40 + 12 - 500);
  });
  it("e acima do rodapé preso, que fica por cima do último campo", () => {
    topoDoCampo = 600; teclado(500);
    document.elementFromPoint = () => document.getElementById("salvar");
    deixarCampoAVista(document.getElementById("campo"));
    expect(topoDoCampo - rola().scrollTop + 40).toBe(440 - 12);
  });
  it("com o teclado aberto, a pesquisa com a lista aberta sobe para o topo; fechada, fica onde está", () => {
    const campo = document.getElementById("campo")!;
    topoDoCampo = 300; teclado(500); document.documentElement.dataset.teclado = "";
    campo.setAttribute("role", "combobox"); campo.setAttribute("aria-expanded", "false");
    deixarCampoAVista(campo);
    expect(rola().scrollTop).toBe(0);
    campo.setAttribute("aria-expanded", "true");
    deixarCampoAVista(campo);
    expect(topoDoCampo - rola().scrollTop).toBe(100 + 12);
    rola().scrollTop = 400; // o seletor rolou até o fim da lista, e o campo passou do topo
    deixarCampoAVista(campo);
    delete document.documentElement.dataset.teclado;
    expect(topoDoCampo - rola().scrollTop).toBe(100 + 12);
  });
  it("o que já está à vista e a caixa de marcar não mexem na tela", () => {
    topoDoCampo = 200; teclado(500);
    deixarCampoAVista(document.getElementById("campo"));
    topoDoCampo = 700;
    deixarCampoAVista(document.getElementById("marca"));
    expect(rola().scrollTop).toBe(0);
  });
  it("vale em todas as telas do escritório, só no toque", () => {
    expect(readFileSync("components/layout/mobile-shell.tsx", "utf8")).toContain("useCampoAVista();");
    expect(readFileSync("components/ui/campo-a-vista.ts", "utf8")).toContain('matchMedia?.("(pointer: coarse)").matches');
  });
  it("a tela cheia abre no topo: o foco inicial não rola; o toque da pessoa no mesmo campo rola", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    topoDoCampo = 600; teclado(500);
    const { sair } = await montar(createElement(() => { useCampoAVista(); return null; }));
    const campo = document.getElementById("campo") as HTMLInputElement;
    // A tela cheia foca a própria tela e logo depois o primeiro campo, com a marca
    document.getElementById("rola")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    campo.setAttribute("data-foco-inicial", ""); campo.focus(); campo.removeAttribute("data-foco-inicial");
    vi.advanceTimersByTime(500);
    expect(rola().scrollTop).toBe(0);
    campo.blur(); campo.focus();
    vi.advanceTimersByTime(500);
    expect(rola().scrollTop).toBe(600 + 40 + 12 - 500);
    await sair(); vi.useRealTimers();
  });
});
