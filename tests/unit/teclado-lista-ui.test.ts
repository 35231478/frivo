// @vitest-environment happy-dom
/**
 * DIGITAÇÃO SÓ COM O TECLADO nas listas de escolha (components/ui/proximo-campo): a letra abre e pesquisa, a seta chega
 * ao "+ Novo", o Enter escolhe e segue para o próximo campo, o Tab fecha a lista e o Ctrl+Enter não é da lista.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BuscaSelect } from "@/components/ui/busca-select";
import { ComboboxCodigo } from "@/components/ui/combobox-codigo";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { campoDepoisDe } from "@/components/ui/proximo-campo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let caixa: HTMLDivElement; let root: Root; let computador = true;
beforeEach(() => {
  computador = true;
  vi.stubGlobal("matchMedia", () => ({ matches: computador, addEventListener() {}, removeEventListener() {} }));
  // happy-dom não desenha: todo campo aparece
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [
    { valor: "c1", nome: "Clínica Vitta", nomeFantasia: null, cpfCnpj: null, tipo: "Cliente", falta: false },
    { valor: "c2", nome: "Hotel Ipê", nomeFantasia: null, cpfCnpj: null, tipo: "Cliente", falta: false },
  ] })));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const tecla = async (key: string, mais: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mais });
  await act(async () => { document.activeElement!.dispatchEvent(e); });
  await esperar();
  return e;
};
const OPCOES = [{ value: "a", label: "Álcool" }, { value: "b", label: "Bomba" }, { value: "c", label: "Combustível" }];

async function montar(campo: (v: string, setV: (v: string) => void) => React.ReactNode) {
  function Tela() {
    const [v, setV] = useState("");
    return createElement("form", null, campo(v, setV), createElement("input", { id: "depois" }));
  }
  await act(async () => { root.render(createElement(Tela)); });
  await esperar();
}

describe("lista com pesquisa", () => {
  const acao = vi.fn();
  const montada = () => montar((v, setV) => createElement(BuscaSelect, { value: v, onChange: setV, options: OPCOES, acao: { rotulo: "Novo item", onClick: acao } }));
  beforeEach(() => acao.mockReset());

  it("a letra abre já pesquisando, sem acento; Enter escolhe e o foco vai ao próximo campo", async () => {
    await montada();
    $("[data-busca-select]")!.focus();
    await tecla("a");
    expect($<HTMLInputElement>("[data-campo-busca]")!.value).toBe("a");
    expect($("[data-opcao-ativa=true]")!.textContent).toBe("Álcool");
    await tecla("Enter");
    expect($("[data-valor-escolhido]")!.textContent).toBe("Álcool");
    expect(document.activeElement!.id).toBe("depois");
  });
  it("no celular, o foco fica no campo escolhido", async () => {
    computador = false;
    await montada();
    $("[data-busca-select]")!.focus();
    await tecla("b"); await tecla("Enter");
    expect(document.activeElement).toBe($("[data-busca-select]"));
  });
  it("a seta chega ao + Novo; o Enter abre com o que foi pesquisado sem achar", async () => {
    await montada();
    $("[data-busca-select]")!.focus();
    await tecla("z");
    await tecla("Enter");
    expect(acao).toHaveBeenCalledWith("z");
    await tecla("ArrowDown");
    for (let i = 0; i < 5; i++) await tecla("ArrowDown");
    expect($("[data-acao-busca]")!.getAttribute("data-opcao-ativa")).toBe("true");
    await tecla("Enter");
    expect(acao).toHaveBeenLastCalledWith("");
    expect(document.activeElement, "a janela devolve o foco ao campo").toBe($("[data-busca-select]"));
  });
  it("fechada, o Ctrl+Enter é da tela (salvar), não abre a lista", async () => {
    await montada();
    $("[data-busca-select]")!.focus();
    const e = await tecla("Enter", { ctrlKey: true });
    expect($("[data-lista-busca]")).toBeNull();
    expect(e.defaultPrevented).toBe(false);
  });
  it("Tab fecha a lista e parte do próprio campo; Delete limpa", async () => {
    await montada();
    $("[data-busca-select]")!.focus();
    await tecla("b"); await tecla("Tab");
    expect($("[data-lista-busca]")).toBeNull();
    expect(document.activeElement).toBe($("[data-busca-select]"));
    await tecla("b"); await tecla("Enter");
    $("[data-busca-select]")!.focus();
    await tecla("Delete");
    expect($("[data-valor-escolhido]")).toBeNull();
  });
});

describe("cliente e código", () => {
  it("cliente: Tab fecha a lista (ela cobria os campos de baixo), Enter segue, a letra troca o escolhido", async () => {
    await montar((v, setV) => createElement(ClienteCombobox, { value: v, onChange: setV }));
    await act(async () => { $("[role=combobox]")!.focus(); });
    expect($("[role=listbox]")).toBeTruthy();
    await tecla("Tab");
    expect($("[role=listbox]")).toBeNull();
    await tecla("ArrowDown"); await tecla("Enter");
    expect(document.activeElement!.id).toBe("depois");
    const escolhido = $("[data-campo-cadastro] button[aria-haspopup=listbox]")!;
    expect(escolhido.textContent).toContain("Clínica Vitta");
    escolhido.focus();
    await tecla("h");
    expect($("[role=option]")!.textContent).toContain("Hotel Ipê");
    await tecla("Escape");
    expect($("[role=listbox]")).toBeNull();
    expect($("[data-campo-cadastro] button[aria-haspopup=listbox]")!.textContent).toContain("Clínica Vitta");
  });
  it("Enter antes de a lista chegar: escolhe quando ela chega, mesmo com o foco já adiante", async () => {
    let chegar!: () => void;
    const espera = new Promise<void>((r) => { chegar = r; });
    vi.stubGlobal("fetch", vi.fn(async () => { await espera; return { ok: true, json: async () => [{ valor: "c2", nome: "Hotel Ipê", nomeFantasia: null, cpfCnpj: null, tipo: "Cliente", falta: false }] }; }));
    await montar((v, setV) => createElement("div", null, createElement(ClienteCombobox, { value: v, onChange: setV } as never), createElement("output", null, v)));
    $("[role=combobox]")!.focus();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(document.activeElement, "ipe");
      document.activeElement!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tecla("Enter"); await tecla("Tab");
    $("#depois")!.focus();
    expect($("output")!.textContent).toBe("");
    chegar(); await esperar();
    expect($("output")!.textContent).toBe("c2");
    expect(document.activeElement!.id).toBe("depois");
  });
  it("código: Enter preenche e segue", async () => {
    await montar((v, setV) => createElement(ComboboxCodigo, { value: v, onChange: setV, opcoes: [{ codigo: "07.02", descricao: "Obras" }] }));
    $("[role=combobox]")!.focus();
    await esperar();
    await tecla("ArrowDown"); await tecla("ArrowDown"); await tecla("Enter");
    expect($<HTMLInputElement>("[role=combobox]")!.value).toBe("07.02");
    expect(document.activeElement!.id).toBe("depois");
  });
});

describe("o próximo campo", () => {
  it("na ordem da tela, sem a ajuda, sem o desligado e sem sair da janela", () => {
    document.body.innerHTML = `<div role="dialog"><div id="c"><input></div><button data-dica tabindex="-1">i</button><input disabled><button>Salvar</button><select id="s"></select></div><input id="fora">`;
    expect(campoDepoisDe(document.getElementById("c")!)!.id).toBe("s");
    expect(campoDepoisDe(document.getElementById("s")!)).toBeNull();
  });
});
