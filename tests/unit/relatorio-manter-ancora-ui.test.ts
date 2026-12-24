// @vitest-environment happy-dom
/**
 * Relatório único (c): o link antigo da atividade chega ao relatório da OS com #atividade-<id>. A página muda de altura
 * enquanto as fotos chegam; a seção volta ao topo a cada mudança, até o primeiro toque da pessoa (ou o prazo).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let caixa: HTMLDivElement;
let root: Root;
let mudouAltura: () => void;
let desligado: boolean;

beforeEach(() => {
  desligado = false;
  vi.stubGlobal("ResizeObserver", class { constructor(cb: () => void) { mudouAltura = cb; } observe() {} disconnect() { desligado = true; } });
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); window.location.hash = ""; });

async function montar(hash: string, ms = 6000, noToque = false) {
  const secao = document.createElement("div");
  secao.id = "atividade-a2";
  const rolar = vi.fn();
  secao.scrollIntoView = rolar;
  document.body.appendChild(secao);
  window.location.hash = hash;
  const { ManterAncora } = await import("@/components/relatorio/manter-ancora");
  await act(async () => root.render(createElement(ManterAncora, { ms, noToque })));
  return { rolar, secao };
}

describe("ManterAncora", () => {
  it("leva a seção ao topo e volta a cada mudança de altura, até a pessoa tocar", async () => {
    const { rolar, secao } = await montar("#atividade-a2");
    expect(rolar).toHaveBeenCalledTimes(1);
    expect(rolar).toHaveBeenCalledWith({ block: "start" });
    mudouAltura();
    expect(rolar).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("touchstart"));
    mudouAltura();
    expect(rolar).toHaveBeenCalledTimes(2);
    secao.remove();
  });

  it("sem âncora (ou com a de outra seção) não mexe na rolagem; o prazo desliga o observador", async () => {
    const { rolar, secao } = await montar("#outra-coisa");
    expect(rolar).not.toHaveBeenCalled();
    secao.remove();
    vi.useFakeTimers();
    const dois = await montar("#atividade-a2", 100);
    await act(async () => { vi.advanceTimersByTime(150); });
    mudouAltura();
    expect(dois.rolar).toHaveBeenCalledTimes(1);
    expect(desligado).toBe(true);
    vi.useRealTimers();
    dois.secao.remove();
  });

  it("na lista de equipamentos: só no toque (o endereço muda), e o toque seguinte solta o anterior", async () => {
    const ir = (hash: string) => act(async () => { window.location.hash = hash; await new Promise((r) => setTimeout(r, 20)); });
    const { rolar, secao } = await montar("", 6000, true);
    expect(rolar).not.toHaveBeenCalled();
    await ir("#atividade-a2");
    const n = rolar.mock.calls.length;
    expect(n).toBeGreaterThan(0);
    mudouAltura();
    expect(rolar).toHaveBeenCalledTimes(n + 1);
    await ir("#outra-coisa");
    expect(desligado).toBe(true);
    mudouAltura();
    expect(rolar).toHaveBeenCalledTimes(n + 1);
    secao.remove();
  });
});
