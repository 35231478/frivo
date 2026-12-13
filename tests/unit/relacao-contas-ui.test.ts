// @vitest-environment happy-dom
/**
 * Relação de contas a receber/pagar, os chips (prints r01 e r06 do CA), num DOM de verdade:
 *  - na ordem do CA: A pagar ou a receber, Origem do lançamento, Categoria e Centro de custo, cada um com "Todos";
 *  - cada um abre a mesma lista: Selecionar tudo, a contagem, o Pesquisar (menos o dos lados), uma caixa por valor;
 *    Cancelar, Esc e um clique fora fecham sem mudar; Aplicar recarrega com o chip na URL (tudo marcado = sem ele);
 *  - nada marcado não aplica.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/financeiro/relatorios/relacao-contas", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;

beforeAll(async () => { await import("@/components/financeiro/relacao-contas-view"); }, 120_000);
beforeEach(() => { nav.push.mockClear(); nav.refresh.mockClear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const escrever = async (el: HTMLInputElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

const zero = { emAberto: 0, aVencer: 0, vencendoHoje: 0, vencido: 0, baixado: 0, perda: 0 };
const OPCOES = {
  origens: [{ valor: "MANUAL", rotulo: "Lançamento manual" }, { valor: "NF", rotulo: "Nota de compra" }],
  categorias: [{ valor: "c1", rotulo: "Instalação" }, { valor: "c2", rotulo: "Manutenção" }, { valor: "c3", rotulo: "Peças" }, { valor: "sem", rotulo: "(Sem categoria)" }],
  centros: [{ valor: "cc1", rotulo: "Obras" }],
};
const RELACAO = {
  linhas: [{ chave: "2026-12-01", rotulo: "01/12/2026", valores: { ...zero, emAberto: 1000 }, filhos: [] }],
  total: { ...zero, emAberto: 1000 }, parcelas: 1, opcoes: OPCOES,
};
async function tela(params: Record<string, unknown> = {}, relacao: Record<string, unknown> = RELACAO) {
  const { RelacaoContasView } = await import("@/components/financeiro/relacao-contas-view");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const props = { relacao, params: { mes: "2026-12", filtro: "vencimento", lados: ["pagar", "receber"], ...params }, permitidos: ["pagar", "receber"], hoje: "2026-12-12" };
  await act(async () => { root.render(createElement(RelacaoContasView, props as any)); });
  await esperar();
}
const empurrado = () => nav.push.mock.calls.at(-1)?.[0] as string | undefined;
const marcada = (sel: string) => ($(sel) as HTMLInputElement).checked;

describe("os chips do CA", () => {
  it("na ordem do CA, cada um com 'Todos'", async () => {
    await tela();
    expect($$("[data-chips-relacao] [data-chip]").map((c) => [c.getAttribute("data-chip"), txt(c.firstElementChild), txt(c.querySelector("[data-chip-rotulo]"))])).toEqual([
      ["lados", "A pagar ou a receber", "Todos"], ["origens", "Origem do lançamento", "Todos"], ["categorias", "Categoria", "Todos"], ["centros", "Centro de custo", "Todos"],
    ]);
  });

  it("Categoria: a lista com Selecionar tudo, a contagem e o Pesquisar; desmarcar e Aplicar põe o chip na URL", async () => {
    await tela();
    await clicar($("[data-chip=categorias]"));
    const painel = $("[data-painel-chip=categorias]")!;
    expect(painel.getAttribute("role")).toBe("dialog");
    expect(txt(painel.querySelector("[data-chip-contagem]"))).toBe("4 de 4 selecionados");
    expect(marcada("[data-painel-chip=categorias] [data-chip-todos]")).toBe(true);
    expect(painel.querySelector("[data-chip-pesquisar]")).not.toBeNull();
    expect($$("[data-painel-chip=categorias] [data-opcao]").map((i) => txt(i.closest("label")))).toEqual(["Instalação", "Manutenção", "Peças", "(Sem categoria)"]);
    await clicar(painel.querySelector('[data-opcao="c2"]'));
    expect(txt(painel.querySelector("[data-chip-contagem]"))).toBe("3 de 4 selecionados");
    expect(marcada("[data-painel-chip=categorias] [data-chip-todos]")).toBe(false);
    await clicar(painel.querySelector("[data-aplicar-chip]"));
    expect(empurrado()).toBe("/financeiro/relatorios/relacao-contas?categorias=c1%2Cc3%2Csem");
    expect($("[data-painel-chip=categorias]")).toBeNull();
  });

  it("o Pesquisar ignora acento e maiúsculas; o Selecionar tudo vale para as que aparecem", async () => {
    await tela();
    await clicar($("[data-chip=categorias]"));
    const painel = $("[data-painel-chip=categorias]")!;
    const busca = painel.querySelector("[data-chip-pesquisar]") as HTMLInputElement;
    await escrever(busca, "MANUTENCAO");
    expect($$("[data-painel-chip=categorias] [data-opcao]").map((i) => i.getAttribute("data-opcao"))).toEqual(["c2"]);
    // Desmarca só a que aparece
    await clicar(painel.querySelector("[data-chip-todos]"));
    expect(txt(painel.querySelector("[data-chip-contagem]"))).toBe("3 de 4 selecionados");
    await escrever(busca, "zzz");
    expect(txt(painel)).toContain("Nada encontrado.");
    await escrever(busca, "");
    expect($$("[data-painel-chip=categorias] [data-opcao]")).toHaveLength(4);
    expect(marcada("[data-painel-chip=categorias] [data-opcao=c2]")).toBe(false);
  });

  it("nada marcado não aplica; tudo marcado volta a Todos (sem o chip na URL)", async () => {
    await tela({ origens: ["NF"] });
    expect(txt($("[data-chip=origens] [data-chip-rotulo]"))).toBe("Nota de compra");
    await clicar($("[data-chip=origens]"));
    const painel = $("[data-painel-chip=origens]")!;
    // Abre com o que está aplicado
    expect(marcada("[data-painel-chip=origens] [data-opcao=MANUAL]")).toBe(false);
    expect(marcada("[data-painel-chip=origens] [data-opcao=NF]")).toBe(true);
    await clicar(painel.querySelector("[data-opcao=NF]"));
    expect((painel.querySelector("[data-aplicar-chip]") as HTMLButtonElement).disabled).toBe(true);
    await clicar(painel.querySelector("[data-chip-todos]"));
    await clicar(painel.querySelector("[data-aplicar-chip]"));
    expect(empurrado()).toBe("/financeiro/relatorios/relacao-contas");
  });

  it("Cancelar, Esc e um clique fora fecham sem mudar nada", async () => {
    await tela();
    await clicar($("[data-chip=centros]"));
    await clicar($("[data-painel-chip=centros] [data-opcao=cc1]"));
    await clicar($("[data-painel-chip=centros] [data-cancelar-chip]"));
    expect($("[data-painel-chip=centros]")).toBeNull();
    await clicar($("[data-chip=centros]"));
    // Reabre como estava aplicado
    expect(marcada("[data-painel-chip=centros] [data-opcao=cc1]")).toBe(true);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect($("[data-painel-chip=centros]")).toBeNull();
    await clicar($("[data-chip=centros]"));
    await act(async () => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect($("[data-painel-chip=centros]")).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("os chips seguem juntos na URL e no Exportar; o dos lados continua como antes, sem o Pesquisar", async () => {
    await tela({ categorias: ["c3"], centros: ["cc1"] });
    expect(txt($("[data-chip=categorias] [data-chip-rotulo]"))).toBe("Peças");
    await clicar($("[data-chip=lados]"));
    expect($("[data-painel-lados] [data-chip-pesquisar]")).toBeNull();
    await clicar($("[data-painel-lados] [data-lado=receber]"));
    await clicar($("[data-aplicar-lados]"));
    expect(empurrado()).toBe("/financeiro/relatorios/relacao-contas?lados=pagar&categorias=c3&centros=cc1");
    await clicar($("[data-exportar-relacao]"));
    expect($("[data-menu-acoes] [data-item=csv]")!.getAttribute("href")).toContain("&categorias=c3&centros=cc1");
  });

  it("chip sem valor no mês: avisa e não aplica", async () => {
    await tela({}, { linhas: [], total: zero, parcelas: 0, opcoes: { origens: [], categorias: [], centros: [] } });
    await clicar($("[data-chip=categorias]"));
    expect(txt($("[data-chip-vazio]"))).toBe("Nenhum valor neste mês.");
    expect(($("[data-painel-chip=categorias] [data-aplicar-chip]") as HTMLButtonElement).disabled).toBe(true);
  });
});
