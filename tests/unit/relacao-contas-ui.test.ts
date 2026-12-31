// @vitest-environment happy-dom
/**
 * Relação de contas a receber/pagar, os chips (prints r01 e r06 do CA), num DOM de verdade:
 *  - na ordem do CA: A pagar ou a receber, Origem do lançamento, Categoria e Centro de custo, cada um com "Todos";
 *  - cada um abre a mesma lista: Selecionar tudo, a contagem, o Pesquisar (menos o dos lados), uma caixa por valor;
 *    Cancelar, Esc e um clique fora fecham sem mudar; Aplicar recarrega com o chip na URL (tudo marcado = sem ele);
 *  - nada marcado não aplica;
 *  - a engrenagem de cada nível (no título): a ordem (de A a Z ou de Z a A) e a mesma lista com os valores do nível.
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
    expect(txt(painel)).toContain("Nenhum resultado para “zzz”.Limpar pesquisa");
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
    expect(txt($("[data-chip-vazio]"))).toBe("Nenhum valor no período.");
    expect(($("[data-painel-chip=categorias] [data-aplicar-chip]") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("a engrenagem de cada nível", () => {
  const NIVEIS = [
    [{ valor: "2026-12-01", rotulo: "01/12/2026" }, { valor: "2026-12-05", rotulo: "05/12/2026" }],
    [{ valor: "Aluguel", rotulo: "Aluguel" }, { valor: "Combustível", rotulo: "Combustível" }],
    [{ valor: "Posto", rotulo: "Posto" }],
  ];
  const ABERTA = {
    ...RELACAO, niveis: NIVEIS,
    linhas: [{ chave: "2026-12-01", rotulo: "01/12/2026", valores: { ...zero, emAberto: 1000 }, filhos: [
      { chave: "2026-12-01|Aluguel", rotulo: "Aluguel", valores: { ...zero, emAberto: 1000 }, filhos: [
        { chave: "2026-12-01|Aluguel|Posto", rotulo: "Posto", valores: { ...zero, emAberto: 1000 }, filhos: [] },
      ] },
    ] }],
  };

  it("cada título de nível aberto tem a engrenagem; ela abre a ordem e a lista dos valores do nível", async () => {
    await tela({}, ABERTA);
    expect($$("[data-engrenagem-nivel]").map((b) => b.getAttribute("data-engrenagem-nivel"))).toEqual(["0"]);
    await clicar($("[data-abrir-nivel='2026-12-01']"));
    expect($$("[data-engrenagem-nivel]").map((b) => b.getAttribute("data-engrenagem-nivel"))).toEqual(["0", "1"]);
    await clicar($("[data-engrenagem-nivel='1']"));
    const painel = $("[data-painel-chip=nivel-1]")!;
    expect(painel.getAttribute("role")).toBe("dialog");
    expect(txt(painel.querySelector("p"))).toBe("Descrição da parcela");
    expect($$("[data-ordem-nivel='1'] [data-ordem]").map((b) => [txt(b), b.getAttribute("aria-checked")])).toEqual([["De A a Z", "true"], ["De Z a A", "false"]]);
    expect(txt(painel.querySelector("[data-chip-contagem]"))).toBe("2 de 2 selecionados");
    expect(painel.querySelector("[data-chip-pesquisar]")).not.toBeNull();
  });

  it("Z a A e tirar um valor: Aplicar põe os dois na URL (os outros níveis ficam)", async () => {
    await tela({ ordem: ["za", "az", "az"] }, ABERTA);
    await clicar($("[data-abrir-nivel='2026-12-01']"));
    await clicar($("[data-engrenagem-nivel='1']"));
    await clicar($("[data-ordem-nivel='1'] [data-ordem=za]"));
    await clicar($("[data-painel-chip=nivel-1] [data-opcao='Combustível']"));
    await clicar($("[data-painel-chip=nivel-1] [data-aplicar-chip]"));
    expect(empurrado()).toBe("/financeiro/relatorios/relacao-contas?ordem0=za&ordem1=za&ocultar1=Combust%C3%ADvel");
    expect($("[data-painel-chip=nivel-1]")).toBeNull();
  });

  it("abre com o que está aplicado; tudo marcado e de A a Z tiram o nível da URL; a engrenagem ativa fica marcada", async () => {
    await tela({ ordem: ["az", "za", "az"], ocultos: [[], ["Combustível"], []] }, ABERTA);
    await clicar($("[data-abrir-nivel='2026-12-01']"));
    expect($("[data-engrenagem-nivel='1']")!.hasAttribute("data-engrenagem-ativa")).toBe(true);
    expect($("[data-engrenagem-nivel='0']")!.hasAttribute("data-engrenagem-ativa")).toBe(false);
    await clicar($("[data-engrenagem-nivel='1']"));
    expect($("[data-ordem-nivel='1'] [data-ordem=za]")!.getAttribute("aria-checked")).toBe("true");
    expect(marcada("[data-painel-chip=nivel-1] [data-opcao='Combustível']")).toBe(false);
    expect(marcada("[data-painel-chip=nivel-1] [data-opcao='Aluguel']")).toBe(true);
    await clicar($("[data-ordem-nivel='1'] [data-ordem=az]"));
    await clicar($("[data-painel-chip=nivel-1] [data-chip-todos]"));
    await clicar($("[data-painel-chip=nivel-1] [data-aplicar-chip]"));
    expect(empurrado()).toBe("/financeiro/relatorios/relacao-contas");
  });

  it("Cancelar, Esc e rolar a tabela fecham sem mudar; nada marcado não aplica", async () => {
    await tela({}, ABERTA);
    await clicar($("[data-engrenagem-nivel='0']"));
    await clicar($("[data-ordem-nivel='0'] [data-ordem=za]"));
    await clicar($("[data-painel-chip=nivel-0] [data-chip-todos]"));
    expect(($("[data-painel-chip=nivel-0] [data-aplicar-chip]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-painel-chip=nivel-0] [data-cancelar-chip]"));
    expect($("[data-painel-chip=nivel-0]")).toBeNull();
    // Reabre como estava aplicado (a ordem escolhida e não aplicada não fica)
    await clicar($("[data-engrenagem-nivel='0']"));
    expect($("[data-ordem-nivel='0'] [data-ordem=az]")!.getAttribute("aria-checked")).toBe("true");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect($("[data-painel-chip=nivel-0]")).toBeNull();
    await clicar($("[data-engrenagem-nivel='0']"));
    $("[data-engrenagem-nivel='0']")!.getBoundingClientRect = () => ({ top: -80, bottom: -60, left: 0, right: 20 }) as DOMRect;
    await act(async () => { $("[data-tabela-relacao]")!.dispatchEvent(new Event("scroll")); });
    expect($("[data-painel-chip=nivel-0]")).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("nível com filtro ou Z a A mantém o título e a engrenagem mesmo sem linha aberta nele, para desfazer", async () => {
    // Tirar a única descrição do dia aberto some com o dia: o título do nível segue na tela
    await tela({ ocultos: [[], ["Aluguel", "Combustível"], []] }, { ...RELACAO, niveis: NIVEIS, linhas: [] });
    expect($$("[data-engrenagem-nivel]").map((b) => b.getAttribute("data-engrenagem-nivel"))).toEqual(["0", "1"]);
    expect($("[data-engrenagem-nivel='1']")!.hasAttribute("data-engrenagem-ativa")).toBe(true);
    await clicar($("[data-engrenagem-nivel='1']"));
    expect(marcada("[data-painel-chip=nivel-1] [data-opcao='Aluguel']")).toBe(false);
    await clicar($("[data-painel-chip=nivel-1] [data-chip-todos]"));
    await clicar($("[data-painel-chip=nivel-1] [data-aplicar-chip]"));
    expect(empurrado()).toBe("/financeiro/relatorios/relacao-contas");
    await tela({ ordem: ["az", "az", "za"] }, ABERTA);
    expect($$("[data-engrenagem-nivel]").map((b) => b.getAttribute("data-engrenagem-nivel"))).toEqual(["0", "1", "2"]);
  });

  it("o Exportar leva a engrenagem", async () => {
    await tela({ ordem: ["za", "az", "az"], ocultos: [[], [], ["Posto"]] }, ABERTA);
    await clicar($("[data-exportar-relacao]"));
    expect($("[data-menu-acoes] [data-item=xls]")!.getAttribute("href")).toContain("&ordem0=za&ocultar2=Posto");
  });
});
