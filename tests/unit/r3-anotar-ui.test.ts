// @vitest-environment happy-dom
/**
 * Teste de campo 05/12, R3 (2) na tela: o "Anotar" sobe quando há barra de ações fixa embaixo dele e volta quando
 * ela some; a gaveta marca o rodapé e reserva o espaço no fim; a página reserva o espaço no fim. Só no desktop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/equipamentos/novo",
  useSearchParams: () => new URLSearchParams(),
}));

let raiz: Root | null = null;
let caixa: HTMLDivElement;
beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { value: 1366, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ anotacoes: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
async function montar(el: ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  await act(async () => { raiz!.render(el); });
  await esperar();
}
/** Uma barra de ações presa (como a do formulário de equipamento) no canto de baixo */
function barra(top: number, bottom: number) {
  const el = document.createElement("div");
  el.setAttribute("data-barra-acoes", "");
  el.getBoundingClientRect = () => ({ top, bottom, left: 280, right: 1342, width: 1062, height: bottom - top, x: 280, y: top, toJSON: () => ({}) });
  document.body.appendChild(el);
  return el;
}

describe("botão Anotar e a barra de ações", () => {
  it("sobe acima da barra presa e volta aos 80 px quando ela some; a reserva do fim acompanha", async () => {
    const { AnotacoesFerramenta } = await import("@/components/anotacoes/ferramenta");
    const b = barra(768 - 82, 768 - 16);
    await montar(createElement(AnotacoesFerramenta, { usuarioId: "uDono" }));
    const botao = $<HTMLElement>("[data-anotacoes-botao]")!;
    expect(botao.style.bottom).toBe("90px");
    expect(botao.hasAttribute("data-acima-da-barra")).toBe(true);
    expect(document.documentElement.style.getPropertyValue("--folga-anotacoes")).toBe("134px");
    // continua só no desktop (no celular de 390 px o botão não aparece)
    expect(botao.className).toMatch(/hidden lg:inline-flex/);
    b.remove();
    await esperar();
    expect(botao.style.bottom).toBe("");
    expect(botao.className).toMatch(/right-4/);
    expect(document.documentElement.style.getPropertyValue("--folga-anotacoes")).toBe("124px");
  });

  it("arrastado pela pessoa: não sobe sozinho e não reserva nada", async () => {
    window.localStorage.setItem("frivo:anotacoes-botao:uDono", JSON.stringify({ x: 300, y: 200 }));
    barra(768 - 82, 768 - 16);
    const { AnotacoesFerramenta } = await import("@/components/anotacoes/ferramenta");
    await montar(createElement(AnotacoesFerramenta, { usuarioId: "uDono" }));
    const botao = $<HTMLElement>("[data-anotacoes-botao]")!;
    expect(botao.style.top).toBe("200px");
    expect(botao.style.bottom).toBe("");
    expect(document.documentElement.style.getPropertyValue("--folga-anotacoes")).toBe("");
  });

  it("sai da tela: a reserva some (quem não é o dono nunca a tem)", async () => {
    const { AnotacoesFerramenta } = await import("@/components/anotacoes/ferramenta");
    await montar(createElement(AnotacoesFerramenta, { usuarioId: "uDono" }));
    expect(document.documentElement.style.getPropertyValue("--folga-anotacoes")).not.toBe("");
    act(() => raiz!.unmount()); raiz = null;
    expect(document.documentElement.style.getPropertyValue("--folga-anotacoes")).toBe("");
  });
});

describe("gaveta e página reservam o espaço", () => {
  it("o rodapé da gaveta é marcado e o conteúdo reserva o fim no desktop", async () => {
    const { Drawer } = await import("@/components/ui/drawer");
    await montar(createElement(Drawer, { aberto: true, onFechar: () => {}, titulo: "Editar fornecedor", rodape: createElement("button", null, "Salvar"), children: createElement("p", null, "campos") }));
    const rodape = $("[data-rodape-acoes]");
    expect(rodape?.textContent).toBe("Salvar");
    const conteudo = $("[role=dialog] .overflow-y-auto")!;
    expect(conteudo.className).toContain("var(--folga-anotacoes");
  });

  it("o fim da página do painel reserva o espaço (e as barras presas dos formulários estão marcadas)", () => {
    const raizProj = path.resolve(__dirname, "../..");
    const layout = fs.readFileSync(path.join(raizProj, "app/(dashboard)/layout.tsx"), "utf8");
    expect(layout).toMatch(/lg:pb-\[max\(1\.5rem,var\(--folga-anotacoes,0px\)\)\]/);
    for (const f of ["components/forms/equipamento-form.tsx", "components/forms/veiculo-form.tsx"]) {
      expect(fs.readFileSync(path.join(raizProj, f), "utf8")).toMatch(/sticky bottom-20 lg:bottom-4 z-20" data-barra-acoes/);
    }
  });
});
