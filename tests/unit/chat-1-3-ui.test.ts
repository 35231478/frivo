// @vitest-environment happy-dom
/**
 * CHAT-1.3 — a seção "Conversas" de Equipes › App do colaborador: o nome e a imagem da conversa.
 *  - o preview mostra o que o técnico vê: a imagem enviada, senão a logo (padrão), senão o ícone;
 *  - escolher imagem (recortada e reduzida no navegador), voltar ao padrão; o nome até 30 caracteres;
 *  - salvar pelo MESMO botão da página: a configuração do app e, só se mudou, o nome/a imagem (a imagem só quando mudou);
 *  - a imagem que não dá: o motivo à vista, nada salvo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const preparar = vi.hoisted(() => ({ resultado: { ok: true, imagem: "data:image/png;base64,Tk9WQQ==" } as any }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/chat/imagem-conversa-cliente", async (orig) => ({ ...(await orig<object>()), prepararImagemConversa: vi.fn(async () => preparar.resultado) }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

let root: Root | undefined;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  chamadas = [];
  preparar.resultado = { ok: true, imagem: "data:image/png;base64,Tk9WQQ==" };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo: init?.method ?? "GET", corpo });
    if (url === "/api/configuracoes/conversa") return new Response(JSON.stringify({ nome: corpo.nome.trim(), imagem: corpo.imagem === undefined ? "data:image/png;base64,Tk9WQQ==" : corpo.imagem, padrao: null }), { status: 200 });
    return new Response("{}", { status: 200 });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function montar(conversaInicial: { nome: string; imagem: string | null; padrao: string | null }) {
  const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO, conversaInicial })); });
}
async function digitar(el: HTMLInputElement, valor: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function escolherArquivo() {
  const input = $("[data-arquivo-conversa]") as HTMLInputElement;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "logo.png", { type: "image/png" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const salvar = async () => act(async () => { $("[data-salvar]")!.click(); await new Promise((r) => setTimeout(r, 0)); });

describe("Configurações › Conversas", () => {
  it("o preview: a logo (padrão), sem \"Voltar ao padrão\"; o nome vazio diz que vale \"Escritório\"", async () => {
    await montar({ nome: "", imagem: null, padrao: "/api/publico/conversa-imagem/e1?v=1" });
    expect($("[data-preview-conversa] img")!.getAttribute("src")).toBe("/api/publico/conversa-imagem/e1?v=1");
    expect($("[data-imagem-padrao]")).toBeNull();
    expect(($("[data-nome-conversa]") as HTMLInputElement).placeholder).toBe("Escritório");
    expect(txt($("[data-secao-conversa]"))).toContain('Vazio: "Escritório".');
    expect(txt(document.body)).not.toMatch(/\bvocê\b/i);
  });

  it("sem logo: o ícone de sempre", async () => {
    await montar({ nome: "", imagem: null, padrao: null });
    expect($("[data-preview-conversa]")!.getAttribute("data-preview-conversa")).toBe("icone");
  });

  it("nome e imagem: o mesmo botão salva a configuração do app e, depois, a conversa (nome e a imagem nova)", async () => {
    await montar({ nome: "", imagem: null, padrao: null });
    await digitar($("[data-nome-conversa]") as HTMLInputElement, "Central Clima Total");
    await escolherArquivo();
    expect($("[data-preview-conversa] img")!.getAttribute("src")).toBe("data:image/png;base64,Tk9WQQ==");
    expect($("[data-imagem-padrao]")).not.toBeNull();
    await salvar();
    expect(chamadas.map((c) => `${c.metodo} ${c.url}`)).toEqual(["PUT /api/configuracoes", "PUT /api/configuracoes/conversa"]);
    expect(chamadas[1].corpo).toEqual({ nome: "Central Clima Total", imagem: "data:image/png;base64,Tk9WQQ==" });
    // nada mudou depois de salvar: só a configuração do app
    chamadas = [];
    await salvar();
    expect(chamadas.map((c) => c.url)).toEqual(["/api/configuracoes"]);
  });

  it("voltar ao padrão: manda imagem null; mudar só o nome não manda a imagem", async () => {
    await montar({ nome: "Central", imagem: "data:image/png;base64,QU5USUdB", padrao: null });
    await act(async () => { $("[data-imagem-padrao]")!.click(); });
    expect($("[data-preview-conversa]")!.getAttribute("data-preview-conversa")).toBe("icone");
    await salvar();
    expect(chamadas[1].corpo).toEqual({ nome: "Central", imagem: null });
    chamadas = [];
    await digitar($("[data-nome-conversa]") as HTMLInputElement, "Central Clima");
    await salvar();
    expect(chamadas[1].corpo).toEqual({ nome: "Central Clima" });
  });

  it("o nome não passa de 30 caracteres; a imagem que não dá mostra o motivo e não muda nada", async () => {
    await montar({ nome: "", imagem: null, padrao: null });
    await digitar($("[data-nome-conversa]") as HTMLInputElement, "x".repeat(40));
    expect(($("[data-nome-conversa]") as HTMLInputElement).value).toHaveLength(30);
    preparar.resultado = { ok: false, erro: "Não foi possível abrir esta imagem. Envie JPG, PNG ou WEBP." };
    await escolherArquivo();
    expect(txt($("[data-erro-app]"))).toBe("Não foi possível abrir esta imagem. Envie JPG, PNG ou WEBP.");
    expect($("[data-preview-conversa]")!.getAttribute("data-preview-conversa")).toBe("icone");
  });
});
