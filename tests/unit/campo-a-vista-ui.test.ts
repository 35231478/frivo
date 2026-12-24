// @vitest-environment happy-dom
/** Tablet (24/12): o campo tocado não fica atrás do teclado nem do rodapé preso da janela (components/ui/campo-a-vista) */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deixarCampoAVista } from "@/components/ui/campo-a-vista";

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
const teclado = (altura: number) => vi.stubGlobal("visualViewport", { offsetTop: 0, height: altura });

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
});
