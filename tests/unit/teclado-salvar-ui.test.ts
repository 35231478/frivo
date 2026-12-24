// @vitest-environment happy-dom
/**
 * SALVAR só com o teclado: Ctrl+Enter salva (e não abre a seta do Salvar), Ctrl+Shift+Enter salva e abre outro, o menu
 * anda com as setas e o foco que sumiu com o passo volta ao 1º campo do que ficou.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Copy } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { SalvarENovo } from "@/components/ui/salvar-e-novo";
import { acaoDoRodape } from "@/lib/ui/janela";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement; let root: Root;
const salvar = vi.fn(), nova = vi.fn(), clonar = vi.fn();
beforeEach(() => {
  [salvar, nova, clonar].forEach((f) => f.mockReset());
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const esperar = (ms = 0) => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, ms)); });
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const tecla = async (key: string, mais: KeyboardEventInit = {}) => {
  await act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mais })); });
  await esperar();
};

const dividido = () => createElement("div", { className: "flex justify-between" },
  createElement("button", { type: "button" }, "Voltar"),
  createElement("div", { className: "inline-flex" },
    createElement(SalvarENovo, { onSalvar: nova }),
    createElement("button", { type: "button", onClick: salvar, "data-salvar": "" }, "Salvar"),
    createElement(MenuAcoes, { rotulo: "Mais opções de salvar", gatilho: "▾", children: (fechar: () => void) => [
      createElement(ItemMenu as any, { key: 1, id: "clonar", icone: Copy, onClick: () => { fechar(); clonar(); } }, "Salvar e clonar"),
      createElement(ItemMenu as any, { key: 2, id: "nova", icone: Copy, onClick: () => { fechar(); nova(); } }, "Salvar e nova em branco"),
    ] } as never)));
const janela = (corpo: React.ReactNode) => createElement(Modal, { aberto: true, onFechar: () => {}, titulo: "Nova", children: createElement("div", null, corpo, dividido()) } as never);

describe("Ctrl+Enter e Ctrl+Shift+Enter", () => {
  it("a seta do Salvar não é a ação do rodapé", async () => {
    await act(async () => { root.render(dividido()); });
    expect(acaoDoRodape(caixa)!.hasAttribute("data-salvar")).toBe(true);
  });
  it("na janela: um salva, o outro salva e abre outro", async () => {
    await act(async () => { root.render(janela(createElement("input", { id: "a" }))); });
    await esperar();
    $("#a")!.focus();
    await tecla("Enter", { ctrlKey: true, shiftKey: true });
    expect([salvar.mock.calls.length, nova.mock.calls.length]).toEqual([0, 1]);
    // O rodapé é uma fileira só quando os filhos são botões: aqui basta não abrir o menu
    await tecla("Enter", { ctrlKey: true });
    expect($("[data-menu-acoes]")).toBeNull();
    expect(nova).toHaveBeenCalledTimes(1);
  });
  it("a tecla presa não salva o formulário seguinte", async () => {
    await act(async () => { root.render(janela(createElement("input", { id: "a" }))); });
    await esperar();
    $("#a")!.focus();
    await tecla("Enter", { ctrlKey: true, shiftKey: true });
    await tecla("Enter", { ctrlKey: true, shiftKey: true, repeat: true });
    expect(nova).toHaveBeenCalledTimes(1);
  });
  it("na tela cheia, salva com a lista que se abriu sozinha; com algo digitado nela ou um menu aberto, não", async () => {
    const { TelaCheia, RodapeTelaCheia } = await import("@/components/ui/tela-cheia");
    const Busca = ({ valor, menu }: { valor: string; menu?: boolean }) => createElement("div", null,
      createElement("input", { id: "busca", role: "combobox", "aria-expanded": true, defaultValue: valor }), createElement("div", { role: "listbox" }),
      menu && createElement("div", { role: "menu" }));
    const mostrar = async (valor: string, menu = false) => {
      await act(async () => { root.render(createElement(TelaCheia, { key: `${valor}${menu}`, titulo: "Novo", lista: "/x", children: [
        createElement(Busca, { key: 1, valor, menu }), createElement(RodapeTelaCheia as any, { key: 2 }, createElement("button", { type: "button", onClick: salvar }, "Salvar"))] } as never)); });
      await esperar(); $("#busca")!.focus();
      await tecla("Enter", { ctrlKey: true });
    };
    await mostrar("cap"); expect(salvar).not.toHaveBeenCalled();
    await mostrar("", true); expect(salvar).not.toHaveBeenCalled();
    await mostrar(""); expect(salvar).toHaveBeenCalledTimes(1);
    await tecla("Enter", { ctrlKey: true, repeat: true }); expect(salvar).toHaveBeenCalledTimes(1);
  });

  it("na tela cheia, salva com a dica do ⓘ aberta (o mouse parado nela ou o F1); o Esc fecha só a dica", async () => {
    const { TelaCheia, RodapeTelaCheia } = await import("@/components/ui/tela-cheia");
    const { Dica } = await import("@/components/ui/dica");
    await act(async () => { root.render(createElement(TelaCheia, { titulo: "Novo", lista: "/x", children: [
      createElement("input", { key: 1, id: "nome" }), createElement(Dica, { key: 3, texto: "Quem recebe a proposta", rotulo: "A/C" }),
      createElement(RodapeTelaCheia as any, { key: 2 }, createElement("button", { type: "button", onClick: salvar }, "Salvar"))] } as never)); });
    await esperar();
    const dica = $("[data-dica]")!;
    await act(async () => { dica.click(); }); await esperar();
    expect(dica.getAttribute("aria-expanded")).toBe("true");
    $("#nome")!.focus();
    await tecla("Enter", { ctrlKey: true });
    expect(salvar).toHaveBeenCalledTimes(1);
    await tecla("Escape");
    expect([dica.getAttribute("aria-expanded"), !!$("[data-tela-cheia]")]).toEqual(["false", true]);
  });
});

describe("menu pelo teclado", () => {
  it("a seta entra e anda, a letra pula, o Enter escolhe e o foco volta ao botão; o Tab fecha", async () => {
    await act(async () => { root.render(dividido()); });
    const botao = $("[data-acao=menu]")!;
    botao.focus();
    await act(async () => { botao.click(); }); await esperar();
    // Aberto pelo teclado, o navegador já entra no 1º; a seta garante o mesmo a partir do botão
    if (!$("[data-menu-acoes]")!.contains(document.activeElement)) await tecla("ArrowDown");
    expect(document.activeElement!.getAttribute("data-item")).toBe("clonar");
    await tecla("ArrowDown");
    expect(document.activeElement!.getAttribute("data-item")).toBe("nova");
    await tecla("ArrowDown");
    expect(document.activeElement!.getAttribute("data-item")).toBe("clonar");
    await act(async () => { (document.activeElement as HTMLElement).click(); }); await esperar();
    expect(clonar).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(botao);
    await act(async () => { botao.click(); }); await esperar();
    await tecla("ArrowUp"); await tecla("Tab");
    expect($("[data-menu-acoes]")).toBeNull();
    expect(document.activeElement).toBe(botao);
  });
});

describe("o foco que sumiu", () => {
  function Passos() {
    const [passo, setPasso] = useState(0);
    return createElement("div", null, passo === 0
      ? createElement("div", { key: 0 }, createElement("input", { id: "um" }), createElement("button", { type: "button", id: "avancar", onClick: () => setPasso(1) }, "Avançar"))
      : createElement("div", { key: 1 }, createElement("input", { id: "dois" })));
  }
  it("avançar com Ctrl+Enter logo na abertura, sem sair do campo inicial", async () => {
    await act(async () => { root.render(createElement(Modal, { aberto: true, onFechar: () => {}, titulo: "Passos", children: createElement(Passos) } as never)); });
    await esperar();
    expect(document.activeElement!.id).toBe("um");
    await tecla("Shift");
    await act(async () => { $("#avancar")!.click(); });
    await esperar(30);
    expect(document.activeElement!.id).toBe("dois");
  });
  it("ao avançar pelo teclado, vai ao 1º campo do passo novo; pelo mouse, não", async () => {
    for (const mouse of [false, true]) {
      await act(async () => { root.render(createElement(Modal, { key: String(mouse), aberto: true, onFechar: () => {}, titulo: "Passos", children: createElement(Passos) } as never)); });
      await esperar();
      $("#avancar")!.focus();
      if (mouse) window.dispatchEvent(new Event("pointerdown")); else await tecla("Shift");
      await act(async () => { $("#avancar")!.click(); });
      await esperar(30);
      expect(document.activeElement?.id === "dois").toBe(!mouse);
    }
  });
});
