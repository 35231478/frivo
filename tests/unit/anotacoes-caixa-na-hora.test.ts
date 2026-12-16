// @vitest-environment happy-dom
/**
 * Anotação do Edione de 16/12: "quando eu clico em anotações para fazer uma nova anotação, demora muito para
 * aparecer a caixa". Medido no navegador: 35 a 38 s numa OS. A caixa só abria depois do print, e o print esperava
 * 30 s (o padrão da biblioteca) por avatares `loading="lazy"` escondidos que nunca carregam.
 *  - a caixa abre NA HORA; o print sai em paralelo e o estado dele aparece na própria caixa;
 *  - salvar antes de o print ficar pronto espera por ele e manda junto;
 *  - fechar a caixa no meio descarta o print daquela captura;
 *  - a captura tem teto de espera e deixa de fora a imagem que não carregou.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ordens/os1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true),
}));
const PRINT = { conteudo: "data:image/jpeg;base64,AAAA", largura: 720, altura: 450, printFx: 0.5, printFy: 0.5 };
const captura = vi.hoisted(() => ({ soltar: [] as ((v: unknown) => void)[] }));
vi.mock("@/lib/anotacoes/print-cliente", () => ({
  // o print só sai quando o teste mandar: é assim que se vê a caixa aberta ANTES dele
  capturarPrintDaViewport: vi.fn(() => new Promise((r) => { captura.soltar.push(r); })),
}));

let raiz: Root;
let caixa: HTMLDivElement;
let fundo: HTMLElement;
const chamadas: { url: string; init?: RequestInit }[] = [];

beforeEach(() => {
  chamadas.length = 0; captura.soltar.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url: String(url), init });
    const corpo = init?.method === "POST" ? { id: "nova" } : { anotacoes: [] };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  fundo = document.createElement("section");
  fundo.setAttribute("data-secao", "materiais");
  fundo.innerHTML = '<button type="button">Separar</button>';
  document.body.appendChild(fundo);
  (document as any).elementsFromPoint = () => [fundo.querySelector("button")];
});
afterEach(() => { act(() => raiz?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const estadoPrint = () => $("[data-anotacoes-estado-print]")?.textContent ?? "";

async function abrirCaixa() {
  const { AnotacoesFerramenta } = await import("@/components/anotacoes/ferramenta");
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  await act(async () => { raiz.render(createElement(AnotacoesFerramenta)); });
  await esperar();
  await act(async () => { $<HTMLButtonElement>("[data-anotacoes-botao]")!.click(); });
  await esperar();
  await act(async () => { $<HTMLElement>("[data-anotacoes-veu]")!.click(); });
  await esperar();
}
async function digitar(v: string) {
  const el = $<HTMLTextAreaElement>("[data-anotacoes-texto]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function soltarPrint(v: unknown = PRINT) {
  await act(async () => { captura.soltar.at(-1)!(v); });
  await esperar();
}

describe("a caixa de anotação abre na hora", () => {
  it("a caixa já está aberta enquanto o print sai; quando ele fica pronto, a caixa diz", async () => {
    await abrirCaixa();
    expect(captura.soltar).toHaveLength(1);
    expect($("[data-anotacoes-balao]")).toBeTruthy();
    expect($("[data-anotacoes-texto]")).toBeTruthy();
    expect(estadoPrint()).toBe("Guardando o print da tela…");
    await soltarPrint();
    expect(estadoPrint()).toBe("Print do momento guardado");
  });

  it("o print falhou: a caixa segue aberta e avisa que vai sem print", async () => {
    await abrirCaixa();
    await soltarPrint(null);
    expect($("[data-anotacoes-balao]")).toBeTruthy();
    expect(estadoPrint()).toBe("Sem print desta tela");
  });

  it("salvar antes de o print ficar pronto espera por ele e manda junto", async () => {
    await abrirCaixa();
    await digitar("O card ficou desconfigurado");
    await act(async () => { $<HTMLButtonElement>("[data-anotacoes-salvar]")!.click(); });
    await esperar();
    expect(chamadas.some((c) => c.init?.method === "POST")).toBe(false);
    await soltarPrint();
    const post = chamadas.find((c) => c.init?.method === "POST");
    expect(post).toBeTruthy();
    const corpo = JSON.parse(String(post!.init!.body));
    expect(corpo.texto).toBe("O card ficou desconfigurado");
    expect(corpo.print).toMatchObject({ largura: 720, altura: 450 });
  });

  it("fechou a caixa no meio e abriu outra: o print da primeira não entra na segunda", async () => {
    await abrirCaixa();
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await esperar();
    expect($("[data-anotacoes-balao]")).toBeNull();
    await act(async () => { $<HTMLElement>("[data-anotacoes-veu]")!.click(); });
    await esperar();
    expect(captura.soltar).toHaveLength(2);
    // a primeira captura termina depois: não mexe na caixa nova
    await act(async () => { captura.soltar[0](PRINT); });
    await esperar();
    expect(estadoPrint()).toBe("Guardando o print da tela…");
    await soltarPrint(null);
    expect(estadoPrint()).toBe("Sem print desta tela");
  });
});

describe("a captura não espera imagem que nunca carrega", () => {
  it("passa o teto de espera para a biblioteca e deixa de fora a ferramenta e a imagem não carregada", async () => {
    vi.resetModules();
    vi.doUnmock("@/lib/anotacoes/print-cliente");
    const opcoes: any[] = [];
    vi.doMock("modern-screenshot", () => ({ domToJpeg: vi.fn(async (_n: unknown, o: unknown) => { opcoes.push(o); return "data:image/jpeg;base64,AAAA"; }) }));
    const { capturarPrintDaViewport, entraNoPrint, ESPERA_IMAGENS_MS } = await import("@/lib/anotacoes/print-cliente");
    expect(ESPERA_IMAGENS_MS).toBeLessThanOrEqual(3000);
    const p = await capturarPrintDaViewport({ x: 10, y: 10 });
    expect(p).toBeTruthy();
    expect(opcoes[0].timeout).toBe(ESPERA_IMAGENS_MS);
    expect(opcoes[0].filter).toBe(entraNoPrint);

    const balao = document.createElement("div"); balao.setAttribute("data-anotacoes-fora-do-print", "");
    expect(entraNoPrint(balao)).toBe(false);
    const naoCarregou = document.createElement("img"); naoCarregou.loading = "lazy";
    Object.defineProperty(naoCarregou, "complete", { value: false });
    expect(entraNoPrint(naoCarregou)).toBe(false);
    const carregou = document.createElement("img");
    Object.defineProperty(carregou, "complete", { value: true });
    Object.defineProperty(carregou, "naturalWidth", { value: 40 });
    expect(entraNoPrint(carregou)).toBe(true);
    expect(entraNoPrint(document.createElement("section"))).toBe(true);
    expect(entraNoPrint(document.createTextNode("x"))).toBe(true);
    vi.doUnmock("modern-screenshot");
  });
});
