// @vitest-environment happy-dom
/**
 * Menu de ações (⋮, "Mais opções"): o Esc fecha o menu com o foco em qualquer lugar, não só dentro dele.
 *  - aberto pelo clique (o foco fica no ⋮, fora do menu), o Esc fecha o menu e devolve o foco ao ⋮;
 *  - dentro de uma gaveta, o Esc fecha SÓ o menu; o Esc seguinte fecha a gaveta;
 *  - quem escuta o Esc na janela (o painel da OS) recebe o evento já tratado e não fecha;
 *  - com a dica (ⓘ) aberta por cima, o 1º Esc é da dica; o menu fecha no seguinte;
 *  - fechado, o menu não come o Esc de ninguém.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Pencil } from "lucide-react";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Drawer } from "@/components/ui/drawer";
import { Dica } from "@/components/ui/dica";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }), usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams("") }));

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function montar(el: React.ReactElement) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
async function clicar(el: Element | null) { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
/** O Esc como o navegador manda: no elemento com o foco (ou no body), subindo até a janela */
async function esc(alvo: Element = document.activeElement ?? document.body) {
  let ev!: KeyboardEvent;
  await act(async () => { ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); alvo.dispatchEvent(ev); });
  await esperar();
  return ev;
}
const menu = (extra?: React.ReactNode) => createElement(MenuAcoes, {
  rotulo: "Mais opções",
  children: () => [createElement(ItemMenu as any, { key: "e", icone: Pencil, id: "editar", onClick: () => {} }, "Editar"), extra],
});

describe("Menu de ações: Esc", () => {
  it("fecha com o foco fora do menu (no ⋮ e no body) e devolve o foco ao ⋮", async () => {
    await montar(menu());
    const gatilho = $('[data-acao="menu"]')!;
    gatilho.focus();
    await clicar(gatilho);
    expect($("[data-menu-acoes]")).not.toBeNull();
    gatilho.focus(); // aberto pelo teclado, o foco entra no 1º item; aqui, ele volta ao ⋮
    expect($("[data-menu-acoes]")!.contains(document.activeElement)).toBe(false);
    const ev = await esc(gatilho);
    expect($("[data-menu-acoes]")).toBeNull();
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(gatilho);
    expect(gatilho.getAttribute("aria-expanded")).toBe("false");

    // de novo, agora com o foco no body
    await clicar(gatilho);
    (document.activeElement as HTMLElement | null)?.blur();
    await esc(document.body);
    expect($("[data-menu-acoes]")).toBeNull();
  });

  it("também fecha com o foco dentro do menu (o caso de antes continua valendo)", async () => {
    await montar(menu());
    await clicar($('[data-acao="menu"]'));
    const item = $('[data-item="editar"]')!;
    item.focus();
    await esc(item);
    expect($("[data-menu-acoes]")).toBeNull();
  });

  it("dentro de uma gaveta: o Esc fecha só o menu; o seguinte fecha a gaveta", async () => {
    const fechouGaveta = vi.fn();
    function Tela() {
      const [aberto, setAberto] = useState(true);
      return createElement(Drawer as any, { aberto, titulo: "Gaveta", onFechar: () => { fechouGaveta(); setAberto(false); } }, menu());
    }
    await montar(createElement(Tela));
    await clicar($('[data-acao="menu"]'));
    expect($("[data-menu-acoes]")).not.toBeNull();
    await esc();
    expect($("[data-menu-acoes]")).toBeNull();
    expect(fechouGaveta).not.toHaveBeenCalled();
    await esc();
    expect(fechouGaveta).toHaveBeenCalledTimes(1);
  });

  it("quem escuta o Esc na janela (o painel da OS) não recebe o Esc do menu", async () => {
    const painel = vi.fn();
    const ouvir = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) painel(); };
    window.addEventListener("keydown", ouvir);
    try {
      await montar(menu());
      await clicar($('[data-acao="menu"]'));
      await esc();
      expect($("[data-menu-acoes]")).toBeNull();
      expect(painel).not.toHaveBeenCalled();
      // fechado, o menu não come o Esc: agora é do painel
      await esc();
      expect(painel).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener("keydown", ouvir);
    }
  });

  it("com a dica (ⓘ) aberta por cima, o 1º Esc fecha a dica e o 2º, o menu", async () => {
    await montar(menu(createElement(Dica, { key: "d", texto: "Só quem pode editar", rotulo: "Editar" })));
    await clicar($('[data-acao="menu"]'));
    await clicar($("[data-menu-acoes] [data-dica]"));
    expect($("[data-dica-texto]:not([hidden])")).not.toBeNull();
    await esc();
    expect($("[data-dica-texto]:not([hidden])")).toBeNull();
    expect($("[data-menu-acoes]")).not.toBeNull();
    await esc();
    expect($("[data-menu-acoes]")).toBeNull();
  });
});

describe("Menu de ações: link", () => {
  it("fecha quando o link troca de tela sem recarregar (Duplicar OS); o de nova aba e o download não mudam", async () => {
    const link = (trata: boolean) => createElement("a", { key: "l", href: "#x", "data-link": "", onClick: (e: React.MouseEvent) => { if (trata) e.preventDefault(); } }, "Duplicar OS");
    await montar(menu(link(true)));
    await clicar($('[data-acao="menu"]'));
    await clicar($("[data-link]"));
    expect($("[data-menu-acoes]")).toBeNull();
    act(() => root?.unmount()); document.body.innerHTML = "";
    await montar(menu(link(false)));
    await clicar($('[data-acao="menu"]'));
    await clicar($("[data-link]"));
    expect($("[data-menu-acoes]")).not.toBeNull();
  });
});

describe("Menu de ações: rolagem", () => {
  const avisar = async (alvo: EventTarget, tipo = "scroll") => { await act(async () => { alvo.dispatchEvent(new Event(tipo)); }); await esperar(); };
  /** A rolagem de verdade: o botão muda de lugar na tela e o navegador avisa */
  const rolar = async (alvo: EventTarget, sel = '[data-acao="menu"]') => {
    const b = $(sel)!, em = b.getBoundingClientRect();
    b.getBoundingClientRect = () => ({ ...em, top: em.top - 40, bottom: em.bottom - 40, left: em.left, right: em.right }) as DOMRect;
    await avisar(alvo);
  };

  it("a rolagem do campo de busca e a do próprio menu não fecham; a da área em volta do botão e a da página fecham", async () => {
    const area = () => createElement("div", { "data-area": "" }, createElement("input", { "data-busca": "" }), menu());
    await montar(area());
    await clicar($('[data-acao="menu"]'));
    await rolar($("[data-busca]")!);
    await rolar($("[data-menu-acoes]")!);
    expect($("[data-menu-acoes]")).not.toBeNull();
    await rolar($("[data-area]")!);
    expect($("[data-menu-acoes]")).toBeNull();
    await clicar($('[data-acao="menu"]'));
    await rolar(document);
    expect($("[data-menu-acoes]")).toBeNull();
  });

  it("o aviso de uma rolagem que já acabou e o da barra de endereço do celular não fecham: o botão está no lugar", async () => {
    await montar(createElement("div", { "data-area": "" }, menu()));
    await clicar($('[data-acao="menu"]'));
    await avisar($("[data-area]")!);
    await avisar(document);
    await avisar(window, "resize");
    expect($("[data-menu-acoes]")).not.toBeNull();
    const largura = window.innerWidth;
    try {
      Object.defineProperty(window, "innerWidth", { value: largura - 200, configurable: true, writable: true });
      await avisar(window, "resize");
      expect($("[data-menu-acoes]")).toBeNull();
    } finally { Object.defineProperty(window, "innerWidth", { value: largura, configurable: true, writable: true }); }
  });

  it("a dica (ⓘ) segue a mesma regra", async () => {
    await montar(createElement("div", { "data-area": "" }, createElement("input", { "data-busca": "" }), createElement(Dica, { texto: "Texto da dica", rotulo: "Campo" })));
    await clicar($("[data-dica]"));
    await avisar($("[data-busca]")!);
    expect($("[data-dica-texto]:not([hidden])")).not.toBeNull();
    await avisar($("[data-area]")!);
    expect($("[data-dica-texto]:not([hidden])")).not.toBeNull();
    await rolar($("[data-area]")!, "[data-dica]");
    expect($("[data-dica-texto]:not([hidden])")).toBeNull();
  });
});
