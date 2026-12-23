// @vitest-environment happy-dom
/**
 * "Descartar edições?" no lançamento (print do Conta Azul de 11/12; passagem, "Próximo passo" 3), num DOM de verdade:
 *  - na página da Nova receita/despesa e do Editar, o Esc é o Voltar (router.back), como no Conta Azul;
 *  - com uma janela, um menu ou uma lista aberta, o Esc é deles e não sai da tela;
 *  - o aviso de sair da página (ProtegerSaida) com o texto do lançamento pergunta "Descartar edições?" com
 *    "Descartar edições" e "Voltar à edição" (as palavras do CA); sem `texto`, continua o "Descartar edições?" das outras telas.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { escPodeSair, TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: nav.back }),
  usePathname: () => "/financeiro/contas-pagar/nova", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/ui/proteger-saida");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/financeiro/lancamento/form-lancamento");
}, 120_000);
beforeEach(() => {
  nav.back.mockClear(); nav.push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement) {
  const { Avisos } = await import("@/components/ui/avisos");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, createElement(Avisos), el) })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esc = async () => { await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await esperar(); };

describe("Esc na página do lançamento", () => {
  it("o Esc é o Voltar (router.back)", async () => {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    await montar(createElement(FormLancamento, { tipo: "despesa" }));
    expect($("[data-voltar]")).not.toBeNull();
    await esc();
    expect(nav.back).toHaveBeenCalledTimes(1);
  });

  // 23/12: a pergunta abria e o mesmo toque no Esc já a fechava (parecia que o Esc não fazia nada)
  it("na tela cheia, com alteração, o Esc abre a pergunta e ela fica aberta; o Esc seguinte volta à edição", async () => {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    const { TelaCheia } = await import("@/components/ui/tela-cheia");
    const { ProtegerSaida } = await import("@/components/ui/proteger-saida");
    await montar(createElement(TelaCheia, {
      titulo: "Nova despesa", lista: "/financeiro/contas-pagar",
      children: createElement(ProtegerSaida, { texto: TEXTO_DESCARTAR_EDICOES, children: createElement(FormLancamento, { tipo: "despesa" }) }),
    }));
    const rotulo = [...document.querySelectorAll("label")].find((l) => txt(l).startsWith("Descrição"))!;
    const campo = document.getElementById(rotulo.htmlFor) as HTMLInputElement;
    expect(campo).toBeTruthy();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "Teste");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // No navegador, a pergunta entra na tela entre um ouvinte e outro do mesmo toque e já o recebe (ela ouve no documento):
    // o Esc que abre a pergunta tem que parar na tela cheia
    const chegou = vi.fn();
    document.addEventListener("keydown", chegou, true);
    await esc();
    document.removeEventListener("keydown", chegou, true);
    expect(chegou).not.toHaveBeenCalled();
    expect(txt($("[data-confirmacao]"))).toContain("Descartar edições?");
    await esc();
    expect($("[data-confirmacao]")).toBeNull();
    expect(campo.value).toBe("Teste");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("com um menu, uma lista ou uma janela aberta, o Esc é dela: não sai da tela", async () => {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    await montar(createElement(FormLancamento, { tipo: "receita" }));
    for (const papel of ["menu", "listbox", "dialog"]) {
      const aberto = document.createElement("div");
      aberto.setAttribute("role", papel);
      document.body.appendChild(aberto);
      await esc();
      aberto.remove();
    }
    expect(nav.back).not.toHaveBeenCalled();
  });

  it("escPodeSair: só sem janela, menu, lista ou campo expandido na tela", () => {
    const doc = (sel: string | null) => ({ querySelector: (q: string) => (sel && q.includes(sel) ? ({} as Element) : null) });
    expect(escPodeSair(doc(null))).toBe(true);
    for (const s of ['[role="dialog"]', '[role="alertdialog"]', '[role="menu"]', '[role="listbox"]', '[aria-expanded="true"]']) expect(escPodeSair(doc(s))).toBe(false);
  });
});

describe("a pergunta do Conta Azul ao sair com alteração", () => {
  async function montarProtegido(texto?: typeof TEXTO_DESCARTAR_EDICOES) {
    const { ProtegerSaida } = await import("@/components/ui/proteger-saida");
    await montar(createElement(ProtegerSaida, { texto, children: createElement("input", { "data-campo": "" }) }));
    const campo = $<HTMLInputElement>("[data-campo]")!;
    await act(async () => { campo.value = "Aluguel"; campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
    await esperar();
  }

  it("no lançamento: 'Descartar edições?', com as palavras do CA (Descartar edições / Voltar à edição); voltar fica na tela", async () => {
    await montarProtegido(TEXTO_DESCARTAR_EDICOES);
    const pergunta = $("[data-confirmacao]");
    expect(txt(pergunta)).toContain("Descartar edições?");
    const botoes = [...pergunta!.querySelectorAll("button")].map(txt);
    expect(botoes).toEqual(expect.arrayContaining(["Descartar edições", "Voltar à edição"]));
    expect(txt(pergunta)).toContain("Todas as edições feitas serão perdidas.");
    await act(async () => { [...pergunta!.querySelectorAll("button")].find((b) => txt(b) === "Voltar à edição")!.click(); });
    await esperar();
    expect($("[data-confirmacao]")).toBeNull();
    expect($("[data-campo]")).not.toBeNull();
  });

  it("sem o texto do lançamento, as outras telas perguntam o mesmo: 'Descartar edições?'", async () => {
    await montarProtegido();
    expect(txt($("[data-confirmacao]"))).toContain("Descartar edições?");
  });
});
