// @vitest-environment happy-dom
/**
 * Varredura do app (g3-01, g3-02, g3-03) — a folha com o que foi digitado e não salvo pergunta antes de fechar pelo X,
 * pelo toque fora e pelo Esc, com a MESMA pergunta do voltar do aparelho ("Descartar edições?"). O voltar do aparelho
 * continua perguntando uma vez só (não duas). Sem nada digitado, fecha direto. Histórico do navegador simulado como no
 * celular (o voltar do aparelho = history.back(), o popstate chega depois). Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, createElement, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** O histórico do navegador, de mentira: pushState/back como no celular (o popstate chega depois) */
class Historico {
  entradas: { state: any; url: string }[] = [{ state: null, url: "/tecnico" }];
  i = 0;
  get state() { return this.entradas[this.i].state; }
  get length() { return this.entradas.length; }
  get url() { return this.entradas[this.i].url; }
  pushState(state: any, _t: string, url?: string) { this.entradas = this.entradas.slice(0, this.i + 1); this.entradas.push({ state, url: url ?? this.url }); this.i++; }
  replaceState(state: any, _t: string, url?: string) { this.entradas[this.i] = { state, url: url ?? this.url }; }
  back() {
    setTimeout(() => {
      if (this.i === 0) return;
      this.i--;
      window.dispatchEvent(new PopStateEvent("popstate", { state: this.state }));
    }, 0);
  }
}
let h: Historico;
let root: Root | null = null; let caixa: HTMLDivElement;
let camadas: typeof import("@/components/ui/camadas");
let Modal: any;
let rascunho: typeof import("@/components/tecnico/fechar-com-rascunho");

beforeAll(async () => {
  await import("@/components/ui/avisos");
  camadas = await import("@/components/ui/camadas");
  ({ Modal } = await import("@/components/ui/modal"));
  rascunho = await import("@/components/tecnico/fechar-com-rascunho");
}, 120_000);
beforeEach(() => {
  h = new Historico();
  Object.defineProperty(window, "history", { configurable: true, value: h });
  camadas._zerarVoltar();
  camadas.ligarVoltar(true); // o app do técnico
  Object.defineProperty(window, "location", { configurable: true, get: () => new URL(`http://localhost${h.url}`) });
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; camadas._zerarVoltar(); });

const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const voltar = async () => { await act(async () => { h.back(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
async function montar(el: ReactElement) {
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement("div", null, createElement(Avisos), el)); });
  await esperar();
}

/** Uma folha com um campo (o rascunho é o campo diferente do que era) e um "Salvar" que fecha sem perguntar */
function Folha({ onFechar }: { onFechar: () => void }) {
  const [v, setV] = useState("LG");
  const { fechar, marcarToque } = rascunho.useFecharComRascunho(v !== "LG", onFechar);
  return createElement(rascunho.ToqueNaCamada, { onToque: marcarToque },
    createElement(Modal, { aberto: true, folha: true, titulo: "Corrigir", onFechar: fechar },
      createElement("input", { "data-campo": "", value: v, onChange: (e: any) => setV(e.target.value) }),
      createElement("button", { "data-salvar": "", onClick: onFechar }, "Salvar")));
}
let fechou = 0;
function Tela() {
  const [aberta, setAberta] = useState(false);
  return createElement("div", null,
    createElement("button", { "data-abrir": "", onClick: () => setAberta(true) }, "abrir"),
    aberta && createElement(Folha, { onFechar: () => { fechou++; setAberta(false); } }));
}
const xDaFolha = () => $('[data-modal] button[aria-label="Fechar"]');
const fundoDaFolha = () => $("[data-modal] > div.absolute");
const perguntas = () => $$("[data-confirmacao]").length;

describe("folha com rascunho: o X, o toque fora e o Esc perguntam como o voltar do aparelho", () => {
  beforeEach(() => { fechou = 0; });

  it("sem nada digitado: o X fecha direto, sem pergunta", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir]"));
    await clicar(xDaFolha());
    expect(perguntas()).toBe(0);
    expect($("[data-modal]")).toBeNull();
    expect([fechou, h.i]).toEqual([1, 0]);
  });

  it("digitado: o X pergunta 'Descartar edições?'; 'Voltar à edição' fica com o digitado; 'Descartar edições' fecha", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir]"));
    await digitar($<HTMLInputElement>("[data-campo]"), "LG Electronics");
    await clicar(xDaFolha());
    expect(texto($("[data-confirmacao]"))).toContain("Descartar edições?");
    expect(texto($("[data-confirmar-sim]"))).toBe("Descartar edições");
    expect(texto($("[data-confirmar-nao]"))).toBe("Voltar à edição");
    await clicar($("[data-confirmar-nao]"));
    expect($("[data-confirmacao]")).toBeNull();
    expect($<HTMLInputElement>("[data-campo]")!.value).toBe("LG Electronics");
    expect(fechou).toBe(0);
    await clicar(xDaFolha());
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect($("[data-modal]")).toBeNull();
    expect([fechou, h.i]).toEqual([1, 0]);
  });

  it("digitado: o toque fora e o Esc também perguntam", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir]"));
    await digitar($<HTMLInputElement>("[data-campo]"), "LG Electronics");
    await clicar(fundoDaFolha());
    expect(texto($("[data-confirmacao]"))).toContain("Descartar edições?");
    await clicar($("[data-confirmar-nao]"));
    expect($("[data-modal]")).toBeTruthy();
    // o Esc nasce no campo (o foco está nele)
    await act(async () => { $("[data-campo]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await esperar();
    expect(texto($("[data-confirmacao]"))).toContain("Descartar edições?");
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect($("[data-modal]")).toBeNull();
    expect([fechou, h.i]).toEqual([1, 0]);
  });

  it("digitado: o voltar do aparelho pergunta UMA vez só e 'Descartar edições' fecha", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir]"));
    await digitar($<HTMLInputElement>("[data-campo]"), "LG Electronics");
    await voltar();
    expect(perguntas()).toBe(1);
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect(perguntas()).toBe(0);
    expect($("[data-modal]")).toBeNull();
    expect([fechou, h.i]).toEqual([1, 0]);
  });

  it("o salvar fecha sem perguntar", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir]"));
    await digitar($<HTMLInputElement>("[data-campo]"), "LG Electronics");
    await clicar($("[data-salvar]"));
    expect(perguntas()).toBe(0);
    expect($("[data-modal]")).toBeNull();
    expect(fechou).toBe(1);
  });
});

describe("podeDescartar (o 'Outro dado' do Corrigir)", () => {
  it("sem rascunho: segue sem perguntar; com rascunho: pergunta e segue só com 'Descartar edições'", async () => {
    const respostas: boolean[] = [];
    function Botao() {
      const [sujo, setSujo] = useState(false);
      const { podeDescartar } = rascunho.useFecharComRascunho(sujo, () => {});
      return createElement("div", null,
        createElement("button", { "data-sujar": "", onClick: () => setSujo(true) }, "sujar"),
        createElement("button", { "data-ir": "", onClick: async () => { respostas.push(await podeDescartar()); } }, "ir"));
    }
    await montar(createElement(Botao));
    await clicar($("[data-ir]"));
    expect(respostas).toEqual([true]);
    expect(perguntas()).toBe(0);
    await clicar($("[data-sujar]"));
    await clicar($("[data-ir]"));
    expect(texto($("[data-confirmacao]"))).toContain("Descartar edições?");
    await clicar($("[data-confirmar-nao]"));
    await clicar($("[data-ir]"));
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect(respostas).toEqual([true, false, true]);
  });
});
