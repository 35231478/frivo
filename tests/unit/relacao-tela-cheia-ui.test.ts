// @vitest-environment happy-dom
/**
 * Varredura 16/12 (2.5): a Relação de contas em "Tela cheia".
 *  - o menu ⋮/Exportar e a dica entram no elemento em tela cheia (no body, ficavam atrás dele);
 *  - sem tela cheia, continuam no body;
 *  - Esc sai da tela cheia, mas antes fecha o que estiver aberto por cima (menu, lista de chip, dica).
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import { alvoPortal } from "@/lib/ui/portal";
import { Upload } from "lucide-react";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let cheia: HTMLElement | null = null;
const emTelaCheia = (el: HTMLElement | null) => Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => el });
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); emTelaCheia(null); document.body.innerHTML = ""; });

async function montar(dentro: HTMLElement) {
  caixa = document.createElement("div");
  dentro.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement("div", null,
      createElement(MenuAcoes, { rotulo: "Exportar", children: () => createElement(ItemMenu, { id: "csv", icone: Upload, children: "CSV" }) }),
      createElement(Dica, { texto: "Ajuda da relação", rotulo: "Relação" })));
  });
}
const clicar = async (el: Element) => act(async () => { (el as HTMLElement).click(); });

describe("portal na tela cheia", () => {
  it("sem tela cheia, o alvo é o body", () => {
    emTelaCheia(null);
    expect(alvoPortal()).toBe(document.body);
  });

  it("em tela cheia, o menu Exportar abre dentro do quadro", async () => {
    cheia = document.createElement("section");
    document.body.appendChild(cheia);
    await montar(cheia);
    emTelaCheia(cheia);
    await clicar(document.querySelector("[aria-label='Exportar']")!);
    const menu = document.querySelector("[data-menu-acoes]");
    expect(menu).not.toBeNull();
    expect(cheia.contains(menu)).toBe(true);
  });

  it("em tela cheia, a dica aberta fica dentro do quadro", async () => {
    cheia = document.createElement("section");
    document.body.appendChild(cheia);
    await montar(cheia);
    emTelaCheia(cheia);
    await clicar(document.querySelector("[data-dica]")!);
    const balao = document.querySelector("[data-dica-texto]") as HTMLElement;
    expect(balao.hidden).toBe(false);
    expect(cheia.contains(balao)).toBe(true);
  });

  it("fora da tela cheia, o menu continua no body", async () => {
    await montar(document.body);
    await clicar(document.querySelector("[aria-label='Exportar']")!);
    expect(document.querySelector("[data-menu-acoes]")?.parentElement).toBe(document.body);
  });
});

describe("Esc na Relação de contas", () => {
  const fonte = readFileSync("components/financeiro/relacao-contas-view.tsx", "utf8");
  it("sai da tela cheia, sem passar por cima de menu, lista ou dica aberta", () => {
    expect(fonte).toMatch(/e\.key !== "Escape" \|\| e\.defaultPrevented \|\| document\.fullscreenElement !== quadro\.current/);
    expect(fonte).toMatch(/document\.querySelector\("\[data-painel-chip\], \[data-dica-texto\]:not\(\[hidden\]\)"\)/);
    expect(fonte).toMatch(/void document\.exitFullscreen\(\)/);
  });
});
