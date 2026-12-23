// @vitest-environment happy-dom
/**
 * Relatórios, item 3 (21/12) — DRE configurável: as regras puras (quem vale: a categoria, o grupo, o código), a DRE com
 * a linha escolhida, o plano da tela e o que muda; e a tela Linhas da DRE num DOM de verdade (o automático, o rascunho
 * que leva as categorias do grupo, o Salvar só com o que mudou, o erro da rota).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarDre, secaoDaCategoria, secaoDoGrupo, type CategoriaDre } from "@/lib/financeiro/dre";
import { alteracoes, linhasDreSchema, OPCOES_LINHA_DRE, planoDasLinhas, rotuloLinha } from "@/lib/financeiro/linhas-dre";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/dre", useSearchParams: () => new URLSearchParams() }));

const PLANO: CategoriaFinanceiraOpcao[] = [
  { id: "g301", nome: "Receitas de serviços", cor: "#000", ativo: true, tipo: "RECEITA", grupo: true, codigo: "3.01" },
  { id: "g402", nome: "Custos dos serviços", cor: "#000", ativo: true, tipo: "DESPESA", grupo: true, codigo: "4.02" },
  { id: "g404", nome: "Despesas administrativas", cor: "#000", ativo: true, tipo: "DESPESA", grupo: true, codigo: "4.04", linhaDre: "CUSTOS" },
  { id: "serv", nome: "Manutenção", cor: "#000", ativo: true, tipo: "RECEITA", grupoId: "g301" },
  { id: "mat", nome: "Materiais aplicados", cor: "#000", ativo: true, tipo: "DESPESA", grupoId: "g402" },
  { id: "aluguel", nome: "Aluguel do galpão", cor: "#000", ativo: true, tipo: "DESPESA", grupoId: "g404" },
  { id: "luz", nome: "Energia", cor: "#000", ativo: false, tipo: "DESPESA", grupoId: "g404", linhaDre: "DESPESAS_OPERACIONAIS" },
  { id: "juros", nome: "Juros do cartão", cor: "#000", ativo: true, tipo: "DESPESA" },
  { id: "avulsa", nome: "Sem tipo", cor: "#000", ativo: true, tipo: null },
];

describe("quem vale na DRE", () => {
  it("a da categoria, senão a do grupo, senão o código do grupo; valor inválido não conta", () => {
    expect(secaoDaCategoria(null, { codigo: "4.02" }, "SAIDA")).toBe("CUSTOS");
    expect(secaoDaCategoria({ linhaDre: null }, { codigo: "4.02", linhaDre: "DESPESAS_OPERACIONAIS" }, "SAIDA")).toBe("DESPESAS_OPERACIONAIS");
    expect(secaoDaCategoria({ linhaDre: "DEDUCOES" }, { codigo: "4.02", linhaDre: "DESPESAS_OPERACIONAIS" }, "SAIDA")).toBe("DEDUCOES");
    expect(secaoDaCategoria({ linhaDre: "LUCRO" }, { codigo: "4.02", linhaDre: "XX" }, "SAIDA")).toBe("CUSTOS");
    expect(secaoDaCategoria(null, null, "ENTRADA")).toBe(secaoDoGrupo(null, "ENTRADA"));
  });

  it("montarDre: o valor muda de linha, o resultado líquido não", () => {
    const cats = (extra: Partial<Record<string, string | null>>): CategoriaDre[] => [
      { id: "g301", nome: "Receitas", grupo: true, codigo: "3.01" },
      { id: "g402", nome: "Custos", grupo: true, codigo: "4.02", linhaDre: extra.g402 ?? null },
      { id: "serv", nome: "Manutenção", grupoId: "g301" },
      { id: "mat", nome: "Materiais", grupoId: "g402", linhaDre: extra.mat ?? null },
      { id: "frete", nome: "Frete", grupoId: "g402" },
    ];
    const movimentos = [
      { tipo: "ENTRADA" as const, dia: "2026-03-10", valor: 10000, categoriaId: "serv" },
      { tipo: "SAIDA" as const, dia: "2026-03-12", valor: 3000, categoriaId: "mat" },
      { tipo: "SAIDA" as const, dia: "2026-03-12", valor: 500, categoriaId: "frete" },
    ];
    const total = (d: ReturnType<typeof montarDre>) =>
      Object.fromEntries(d.linhas.map((l: any) => (l.tipo === "resultado" ? [l.resultado, l.valores[12]] : [l.secao.secao, l.secao.valores[12]])));
    const antes = total(montarDre({ ano: 2026, movimentos, categorias: cats({}) }));
    expect(antes).toMatchObject({ CUSTOS: -3500, DESPESAS_OPERACIONAIS: 0, RESULTADO_LIQUIDO: 6500 });
    const grupo = total(montarDre({ ano: 2026, movimentos, categorias: cats({ g402: "DESPESAS_OPERACIONAIS" }) }));
    expect(grupo).toMatchObject({ CUSTOS: 0, LUCRO_BRUTO: 10000, DESPESAS_OPERACIONAIS: -3500, RESULTADO_LIQUIDO: 6500 });
    const cat = total(montarDre({ ano: 2026, movimentos, categorias: cats({ g402: "DESPESAS_OPERACIONAIS", mat: "CUSTOS" }) }));
    expect(cat).toMatchObject({ CUSTOS: -3000, DESPESAS_OPERACIONAIS: -500, RESULTADO_LIQUIDO: 6500 });
  });
});

describe("o plano da tela", () => {
  it("lados, grupos pelo código, categorias pelo nome, soltas no fim; a automática de cada um", () => {
    const lados = planoDasLinhas(PLANO);
    expect(lados.map((l) => l.tipo)).toEqual(["RECEITA", "DESPESA", "A_CLASSIFICAR"]);
    const desp = lados[1];
    expect(desp.grupos.map((g) => [g.id, g.automatica, g.linhaDre])).toEqual([["g402", "CUSTOS", null], ["g404", "DESPESAS_OPERACIONAIS", "CUSTOS"]]);
    // A categoria segue a linha que vale no grupo (a escolhida, senão a do código)
    expect(desp.grupos[1].categorias.map((c) => [c.id, c.automatica, c.linhaDre, c.ativo])).toEqual([
      ["aluguel", "CUSTOS", null, true], ["luz", "CUSTOS", "DESPESAS_OPERACIONAIS", false],
    ]);
    expect(desp.soltas.map((c) => [c.id, c.automatica])).toEqual([["juros", secaoDoGrupo(null, "SAIDA")]]);
    expect(lados[2].soltas.map((c) => [c.id, c.automatica])).toEqual([["avulsa", null]]);
  });

  it("o rascunho muda a automática das categorias do grupo; só o que mudou vai para a rota", () => {
    const r = new Map([["g404", null], ["mat", "CUSTOS" as const], ["luz", "DESPESAS_OPERACIONAIS" as const], ["fantasma", "CUSTOS" as const]]);
    const desp = planoDasLinhas(PLANO, r)[1];
    expect(desp.grupos[1].categorias[0].automatica).toBe("DESPESAS_OPERACIONAIS");
    expect(alteracoes(PLANO, r)).toEqual([{ id: "g404", linhaDre: null }, { id: "mat", linhaDre: "CUSTOS" }]);
  });

  it("os rótulos sem o sinal; o corpo da rota", () => {
    expect(OPCOES_LINHA_DRE).toHaveLength(9);
    expect(rotuloLinha("CUSTOS")).not.toMatch(/\(|\)/);
    expect(linhasDreSchema.safeParse({ itens: [{ id: "a", linhaDre: "CUSTOS" }, { id: "b", linhaDre: null }] }).success).toBe(true);
    expect(linhasDreSchema.safeParse({ itens: [{ id: "a", linhaDre: "LUCRO" }] }).success).toBe(false);
    expect(linhasDreSchema.safeParse({ itens: [] }).success).toBe(false);
    expect(linhasDreSchema.safeParse({ itens: [{ id: "a", linhaDre: null, empresaId: "x" }] }).success).toBe(false);
  });
});

describe("a tela Linhas da DRE", () => {
  let caixa: HTMLDivElement; let root: Root;
  const fechar = vi.fn();
  beforeEach(() => { nav.refresh.mockClear(); fechar.mockClear(); });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
  const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const mudar = async (el: Element | null, valor: string) => {
    expect(el).toBeTruthy();
    await act(async () => {
      const s = el as HTMLSelectElement;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, valor);
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  async function montar() {
    const { LinhasDreModal } = await import("@/components/financeiro/linhas-dre-modal");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(LinhasDreModal, { aberto: true, onFechar: fechar, categorias: PLANO })); });
  }

  it("cada grupo e categoria com a linha; o automático diz o que vale", async () => {
    await montar();
    expect(txt($("h2, h3"))).toContain("Linhas da DRE");
    expect($('[data-linha-dre="g402"] option')?.textContent).toBe(`Automático: ${rotuloLinha("CUSTOS")}`);
    expect($('[data-linha-dre="aluguel"] option')?.textContent).toBe(`Como o grupo: ${rotuloLinha("CUSTOS")}`);
    expect($('[data-linha-dre="avulsa"] option')?.textContent).toBe("Automático: pelo lançamento (Outras receitas ou despesas)");
    expect($<HTMLSelectElement>('[data-linha-dre="g404"]')?.value).toBe("CUSTOS");
    expect($('[data-item-linha-dre="luz"]')?.textContent).toContain("(inativa)");
    expect(txt($("[data-salvar-linhas]"))).toBe("Salvar");
  });

  it("o grupo de volta ao automático leva as categorias; Salvar manda só o que mudou e recarrega", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ alteradas: 2 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await montar();
    await mudar($('[data-linha-dre="g404"]'), "");
    expect($('[data-item-linha-dre="aluguel"]')?.getAttribute("data-vale")).toBe("DESPESAS_OPERACIONAIS");
    await mudar($('[data-linha-dre="juros"]'), "DESPESAS_FINANCEIRAS");
    expect(txt($("[data-salvar-linhas]"))).toBe("Salvar (2)");
    await act(async () => { $("[data-salvar-linhas]")!.click(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/categorias-financeiras/linhas-dre");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ itens: [{ id: "g404", linhaDre: null }, { id: "juros", linhaDre: "DESPESAS_FINANCEIRAS" }] });
    expect(nav.refresh).toHaveBeenCalled();
    expect(fechar).toHaveBeenCalled();
  });

  it("sem mudança, Salvar só fecha; erro da rota aparece e não fecha", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ erro: "Sem permissão para esta ação. Fale com o administrador." }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    await montar();
    await act(async () => { $("[data-salvar-linhas]")!.click(); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fechar).toHaveBeenCalledTimes(1);
    await mudar($('[data-linha-dre="mat"]'), "DESPESAS_OPERACIONAIS");
    await act(async () => { $("[data-salvar-linhas]")!.click(); });
    expect(txt($("[data-erro-linhas]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(fechar).toHaveBeenCalledTimes(1);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
