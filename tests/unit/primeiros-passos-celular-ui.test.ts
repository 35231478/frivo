// @vitest-environment happy-dom
/** Primeiros passos no celular: com quatro feitos, uma linha só, que abre e fecha com um toque; antes disso, a lista inteira. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PrimeirosPassos } from "@/components/dashboard/primeiros-passos";
import { recolheNoCelular, type Passo } from "@/lib/implantacao/primeiros-passos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement, raiz: Root;
const gravar = vi.fn(async () => new Response("{}"));
beforeEach(() => { vi.stubGlobal("fetch", gravar); caixa = document.body.appendChild(document.createElement("div")); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); gravar.mockClear(); vi.unstubAllGlobals(); });

const IDS: Passo["id"][] = ["empresa", "campo", "orcamento", "agendar", "concluir", "receber"];
const mostrar = (feitos: number) => {
  const passos = IDS.map((id, i) => ({ id, titulo: `Passo ${id}`, feito: i < feitos, href: `/${id}`, botao: "Abrir" }));
  act(() => raiz.render(createElement(PrimeirosPassos, { dados: { passos, feitos, total: 6, proximo: passos.find((p) => !p.feito) ?? null } })));
};
const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;

describe("Primeiros passos no celular", () => {
  it("recolhe a partir do quarto passo", () => {
    expect([0, 3, 4, 5].map((feitos) => recolheNoCelular({ feitos }))).toEqual([false, false, true, true]);
  });

  it("com três feitos, a lista inteira e nenhum botão de abrir", () => {
    mostrar(3);
    expect($("ol")!.className).not.toContain("max-sm:hidden");
    expect($("[data-abrir-primeiros-passos]")).toBeNull();
  });

  it("com cinco feitos, uma linha no celular; o toque abre e recolhe; no computador, nada muda", () => {
    mostrar(5);
    const botao = $("[data-abrir-primeiros-passos]")!;
    expect($("ol")!.className).toContain("max-sm:hidden");
    expect(botao.className).toContain("sm:hidden");
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    expect(botao.getAttribute("aria-label")).toBe("Ver os passos");
    expect(caixa.textContent).toContain("5 de 6");
    act(() => botao.click());
    expect($("ol")!.className).not.toContain("max-sm:hidden");
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    act(() => botao.click());
    expect($("ol")!.className).toContain("max-sm:hidden");
    expect(gravar).not.toHaveBeenCalled();
  });

  it("recolhido, o X continua fechando de vez", () => {
    mostrar(5);
    act(() => $("[data-fechar-primeiros-passos]")!.click());
    expect($("[data-primeiros-passos]")).toBeNull();
    expect(gravar).toHaveBeenCalledTimes(1);
  });
});
