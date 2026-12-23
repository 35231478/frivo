// @vitest-environment happy-dom
/** A troca de tela presa: a atualização vem depois que os dados ou o código da tela nova chegam (lib/navegacao/soltar-troca) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ehPedacoDeTela, ESPERAS_SOLTAR, vigiarPedacos } from "@/lib/navegacao/soltar-troca";

let chegou: (nomes: string[]) => void;
const desligou = vi.fn();
beforeEach(() => {
  vi.useFakeTimers(); desligou.mockClear();
  vi.stubGlobal("PerformanceObserver", class {
    constructor(f: (l: { getEntries: () => { name: string }[] }) => void) { chegou = (nomes) => f({ getEntries: () => nomes.map((name) => ({ name })) }); }
    observe() {}
    disconnect() { desligou(); }
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("soltar a troca de tela", () => {
  it("só os dados e o código da tela contam: imagem, API e fonte não", () => {
    expect(ehPedacoDeTela("https://x/financeiro/faturas/1?_rsc=abc")).toBe(true);
    expect(ehPedacoDeTela("https://x/financeiro/faturas?mes=2026-12&_rsc=abc")).toBe(true);
    expect(ehPedacoDeTela("https://x/_next/static/chunks/123-a.js")).toBe(true);
    for (const n of ["https://x/api/conversas/novidades?desde=0", "https://x/_next/static/media/f.woff2", "https://x/icons/icon-192.png"]) expect(ehPedacoDeTela(n), n).toBe(false);
  });
  it("cada pedaço que chega marca as esperas, e um pedaço novo recomeça a contagem; o resto não faz nada", () => {
    const soltar = vi.fn(); const parar = vigiarPedacos(soltar);
    chegou(["https://x/api/a"]); vi.advanceTimersByTime(5000); expect(soltar).not.toHaveBeenCalled();
    chegou(["https://x/a?_rsc=1"]); vi.advanceTimersByTime(ESPERAS_SOLTAR[0] - 1); expect(soltar).not.toHaveBeenCalled();
    chegou(["https://x/_next/static/chunks/1.js"]); vi.advanceTimersByTime(ESPERAS_SOLTAR[0]); expect(soltar).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000); expect(soltar).toHaveBeenCalledTimes(ESPERAS_SOLTAR.length);
    chegou(["https://x/a?_rsc=2"]); parar(); vi.advanceTimersByTime(10_000);
    expect(soltar).toHaveBeenCalledTimes(ESPERAS_SOLTAR.length); expect(desligou).toHaveBeenCalledOnce();
  });
  it("navegador sem PerformanceObserver: segue sem", () => {
    vi.stubGlobal("PerformanceObserver", undefined);
    expect(() => vigiarPedacos(() => {})()).not.toThrow();
  });
  it("vale para o sistema todo: está no layout raiz", () => {
    expect(readFileSync("app/layout.tsx", "utf8")).toContain("<SoltarTrocaDeTela />");
  });
});

describe("a página não é refeita ao abrir", () => {
  it("a tela entra num fragmento próprio dentro do div da largura (sem ele, o React refaz a página: erro 418)", () => {
    expect(readFileSync("components/layout/largura-conteudo.tsx", "utf8")).toContain("<Fragment>{children}</Fragment>");
  });
});
