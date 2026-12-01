// @vitest-environment happy-dom
/**
 * Anotação do dono (30/11): tabela larga (Configurações › Serviços, na gaveta) — a barra de rolagem horizontal só
 * aparecia no fim da lista e a 1ª coluna sumia ao rolar. A correção é no componente único (TabelaPro):
 *  - as contas puras (lib/listagem/rolagem-horizontal): quanto a barra sobe, quais colunas ficam presas e onde;
 *  - a tabela montada: a barra nativa escondida, a flutuante só quando transborda, presa a 1ª coluna (com a caixa de
 *    seleção antes), as duas rolagens andando juntas.
 * A posição de verdade (num Chromium, na página e na gaveta com `overflow-hidden` e `transform` em volta) foi conferida
 * à mão com o Playwright — ver docs/anotacoes-30-11.md.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ALTURA_BARRA, colunasPresas, deslocamentoBarra, fundoVisivel } from "@/lib/listagem/rolagem-horizontal";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("deslocamentoBarra", () => {
  it("o pé da tabela à vista: a barra fica no lugar dela", () => {
    expect(deslocamentoBarra({ barraFundo: 600, visivelFundo: 700, tabelaTopo: 100 })).toBe(0);
    expect(deslocamentoBarra({ barraFundo: 700, visivelFundo: 700, tabelaTopo: 100 })).toBe(0);
  });
  it("o pé da tabela abaixo do que se vê: sobe exatamente até o pé visível", () => {
    // tabela de 100 a 2000 px; a tela termina em 700 → sobe 1300 e o pé da barra fica em 700
    expect(deslocamentoBarra({ barraFundo: 2000, visivelFundo: 700, tabelaTopo: 100 })).toBe(1300);
  });
  it("nunca sobe acima do cabeçalho: a tabela que sai de vista leva a barra junto", () => {
    // a tabela começa em 690 (quase fora): no máximo até o topo + duas alturas
    const sobe = deslocamentoBarra({ barraFundo: 2000, visivelFundo: 700, tabelaTopo: 690 });
    expect(2000 - ALTURA_BARRA - sobe).toBe(690 + ALTURA_BARRA * 2);
    // tabela inteira abaixo da tela: não sobe para fora dela
    expect(deslocamentoBarra({ barraFundo: 1200, visivelFundo: 700, tabelaTopo: 1180 })).toBe(0);
  });
});

describe("colunasPresas", () => {
  const L: Record<string, number | undefined> = { sel: 36, codigo: 80, nome: undefined, valor: 120 };
  const larg = (c: { id: string }) => L[c.id];
  it("prende a caixa de seleção e a 1ª coluna de dados, com o left acumulado", () => {
    const p = colunasPresas([{ id: "sel", fixa: true }, { id: "codigo" }, { id: "nome" }, { id: "valor" }], larg, 800);
    expect([...p!.entries()]).toEqual([["sel", 0], ["codigo", 36]]);
  });
  it("sem caixa de seleção: só a 1ª; a elástica presa conta o mínimo reservado (160)", () => {
    expect([...colunasPresas([{ id: "nome" }, { id: "valor" }], larg, 800)!.entries()]).toEqual([["nome", 0]]);
    // 160 > 60% de 250 → numa área estreita não prende
    expect(colunasPresas([{ id: "nome" }, { id: "valor" }], larg, 250)).toBeNull();
  });
  it("sem coluna de dados antes da grudada à direita: nada a prender", () => {
    expect(colunasPresas([{ id: "sel", fixa: true }, { id: "acoes", fixa: true, grudada: true }], larg, 800)).toBeNull();
    expect(colunasPresas([], larg, 800)).toBeNull();
  });
});

describe("fundoVisivel", () => {
  it("o menor entre a janela e cada ancestral que recorta (a <main>, o corpo da gaveta, o cartão)", () => {
    const main = document.createElement("main"); main.style.overflowY = "auto";
    const cartao = document.createElement("div"); cartao.style.overflow = "hidden";
    const el = document.createElement("div");
    cartao.appendChild(el); main.appendChild(cartao); document.body.appendChild(main);
    main.getBoundingClientRect = () => ({ bottom: 650 } as DOMRect);
    cartao.getBoundingClientRect = () => ({ bottom: 900 } as DOMRect);
    expect(fundoVisivel(el)).toBe(650);
    main.remove();
  });
});

describe("TabelaPro montada", () => {
  let root: Root; let caixa: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200 })));
  });
  afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const COLUNAS = [
    { id: "sel", titulo: "Selecionar", fixa: true, largura: 36 },
    { id: "nome", titulo: "Nome", obrigatoria: true },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, titulo: `C${i}`, largura: 140 })),
    { id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: 96, semTitulo: true },
  ];
  const LINHAS = [1, 2].map((i) => ({ id: `r${i}`, celulas: { nome: `Serviço ${i}` } }));

  async function montar(larguraArea: number) {
    // happy-dom não faz layout: a área e o conteúdo vêm das medidas (a tabela tem 36 + 160 + 8×140 + 96 = 1412 px)
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-rolagem-tabela") ? larguraArea : 0;
    });
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-rolagem-tabela") ? 1412 : 0;
    });
    const { TabelaPro } = await import("@/components/listagem/tabela-pro");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(TabelaPro, { tela: "rolagem", colunas: COLUNAS, linhas: LINHAS } as any)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }

  it("transborda: a barra nativa some, a flutuante aparece com a largura do conteúdo, a 1ª coluna e a caixa ficam presas", async () => {
    await montar(600);
    const rolagem = document.querySelector<HTMLElement>("[data-rolagem-tabela]")!;
    expect(rolagem.className).toContain("[scrollbar-width:none]");
    const barra = document.querySelector<HTMLElement>("[data-barra-rolagem]");
    expect(barra).not.toBeNull();
    expect(barra!.classList.contains("hidden")).toBe(false);
    expect((barra!.firstElementChild as HTMLElement).style.width).toBe("1412px");
    const presas = [...document.querySelectorAll("thead th[data-presa]")].map((t) => t.getAttribute("data-coluna"));
    expect(presas).toEqual(["sel", "nome"]);
    const nome = document.querySelector<HTMLElement>('tr[data-linha="r1"] td[data-celula="nome"]')!;
    expect(nome.hasAttribute("data-presa")).toBe(true);
    expect(nome.style.left).toBe("36px");
    expect(nome.className).toContain("sticky");
    // a sombra só na última presa
    expect(nome.className).toContain("shadow-[6px_0_6px_-6px");
    expect(document.querySelector<HTMLElement>('tr[data-linha="r1"] td[data-celula="sel"]')!.className).not.toContain("shadow-[6px");
    // a grudada da direita continua como era
    expect(document.querySelector('tr[data-linha="r1"] td[data-celula="acoes"]')!.hasAttribute("data-grudada")).toBe(true);
  });

  it("as duas rolagens andam juntas", async () => {
    await montar(600);
    const rolagem = document.querySelector<HTMLElement>("[data-rolagem-tabela]")!;
    const barra = document.querySelector<HTMLElement>("[data-barra-rolagem]")!;
    await act(async () => { barra.scrollLeft = 300; barra.dispatchEvent(new Event("scroll")); });
    expect(rolagem.scrollLeft).toBe(300);
    await act(async () => { rolagem.scrollLeft = 120; rolagem.dispatchEvent(new Event("scroll")); });
    expect(barra.scrollLeft).toBe(120);
  });

  it("cabe na área: sem barra flutuante e nada preso (a tabela fica como sempre foi)", async () => {
    await montar(2000);
    expect(document.querySelector("[data-barra-rolagem]")).toBeNull();
    expect(document.querySelectorAll("[data-presa]")).toHaveLength(0);
  });
});
