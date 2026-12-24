// @vitest-environment happy-dom
/**
 * O cabeçalho padrão das listas do Operacional (components/listagem/cabecalho-lista e filtros-lista): uma linha só,
 * Novo dividido, Mais opções, filtros aplicados como etiquetas removíveis, contadores só com contagem e a lista que se
 * atualiza sozinha (sem botão Atualizar).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn(), params: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/lista",
  useSearchParams: () => new URLSearchParams(nav.params),
}));

let raiz: Root | undefined;
let caixa: HTMLDivElement | undefined;
afterEach(async () => {
  const r = raiz;
  raiz = undefined;
  if (r) await act(async () => r.unmount());
  caixa?.remove();
  vi.useRealTimers();
  nav.refresh.mockClear();
  nav.params = "";
});
async function montar(el: ReactElement) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  await act(async () => raiz!.render(el));
  return caixa;
}
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => el!.click()); };

describe("FiltrosAplicados", () => {
  const filtros = () => [
    { id: "cliente", label: "Cliente", params: ["cliente"], etiqueta: () => "Cliente: Hospital Fictício", render: () => null },
    { id: "cadastro", label: "Cadastro", params: ["semExterna", "etiqueta"], render: () => null },
    { id: "setor", label: "Setor", params: ["setor"], render: () => null },
  ];

  it("sem filtro aplicado a linha não existe", async () => {
    const { FiltrosAplicados } = await import("@/components/listagem/filtros-lista");
    const navegar = vi.fn();
    const c = await montar(createElement(FiltrosAplicados, { filtros: filtros(), navegar }));
    expect(c.querySelector("[data-filtros-aplicados]")).toBeNull();
  });

  it("uma etiqueta por filtro aplicado; o X tira só aquele; Limpar filtros tira todos", async () => {
    nav.params = "cliente=c1&etiqueta=1";
    const { FiltrosAplicados } = await import("@/components/listagem/filtros-lista");
    const navegar = vi.fn();
    await montar(createElement(FiltrosAplicados, { filtros: filtros(), navegar }));
    const textos = [...document.querySelectorAll("[data-etiqueta-filtro]")].map((e) => e.textContent);
    expect(textos).toEqual(["Cliente: Hospital Fictício", "Cadastro"]);
    await clicar($('[data-tirar-etiqueta="cadastro"]'));
    expect(navegar).toHaveBeenLastCalledWith({ semExterna: null, etiqueta: null });
    await clicar($("[data-limpar-filtros]"));
    expect(navegar).toHaveBeenLastCalledWith({ cliente: null, semExterna: null, etiqueta: null, setor: null });
  });
});

describe("ContadoresLista", () => {
  it("só os que têm contagem; o principal sempre; o ligado também (para desligar)", async () => {
    const { ContadoresLista } = await import("@/components/listagem/filtros-lista");
    const onClick = vi.fn();
    await montar(createElement(ContadoresLista, { contadores: [
      { id: "ativos", rotulo: "Ativos", valor: 0, ativo: false, principal: true, onClick },
      { id: "parados", rotulo: "Parados", valor: 2, ativo: false, onClick },
      { id: "vencidas", rotulo: "Garantia vencida", valor: 0, ativo: false, onClick },
      { id: "semqr", rotulo: "Sem QR", valor: 0, ativo: true, onClick },
    ] }));
    expect([...document.querySelectorAll("[data-contador]")].map((e) => e.getAttribute("data-contador"))).toEqual(["ativos", "parados", "semqr"]);
    await clicar($('[data-contador="parados"]'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("CabecalhoLista", () => {
  it("título, total, busca, Filtros, Mais opções e Novo numa linha; sem botão Atualizar", async () => {
    const { CabecalhoLista, MaisAcoes, BotaoNovo } = await import("@/components/listagem/cabecalho-lista");
    const importar = vi.fn();
    const { FileUp, Sheet, Camera } = await import("lucide-react");
    await montar(createElement(CabecalhoLista, {
      titulo: "Equipamentos", total: 1234,
      busca: createElement("input", { "data-busca": "" }),
      maisAcoes: createElement(MaisAcoes, { acoes: [
        { id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: importar },
        { id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "/api/exportar", download: true },
      ] }),
      novo: createElement(BotaoNovo, { rotulo: "Novo equipamento", href: "/novo", dados: { "data-novo": "" },
        opcoes: [{ id: "foto", rotulo: "Por foto da etiqueta", icone: Camera, href: "/novo/foto" }] }),
    }));
    const cab = $("[data-cabecalho-lista]")!;
    expect(cab.querySelector("h1")!.textContent).toBe("Equipamentos");
    expect($("[data-total-lista]")!.textContent).toBe("1.234");
    expect(cab.querySelector("[data-busca-lista] [data-busca]")).toBeTruthy();
    expect(cab.querySelector("[data-atualizar-lista]")).toBeNull();
    expect($("[data-novo]")!.getAttribute("href")).toBe("/novo");
    // Mais opções: abre o menu; cada item faz a sua parte e fecha o menu
    await clicar($("[data-mais-acoes]"));
    expect($('[data-item="exportar"]')!.getAttribute("download")).not.toBeNull();
    await clicar($('[data-item="importar"]'));
    expect(importar).toHaveBeenCalledTimes(1);
    expect($("[data-menu-acoes]")).toBeNull();
    // Novo dividido: a seta mostra os outros jeitos
    await clicar($("[data-novo-opcoes]"));
    expect($('[data-item="foto"]')!.getAttribute("href")).toBe("/novo/foto");
  });

  it("Mais opções sem ação não aparece", async () => {
    const { MaisAcoes } = await import("@/components/listagem/cabecalho-lista");
    const c = await montar(createElement(MaisAcoes, { acoes: [] }));
    expect(c.querySelector("[data-mais-acoes]")).toBeNull();
  });

  it("a lista se atualiza sozinha a cada minuto com a aba à vista", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null))); // com internet (a queda: tela-o-dia-todo-ui)
    const { CabecalhoLista, ATUALIZAR_LISTA_MS } = await import("@/components/listagem/cabecalho-lista");
    await montar(createElement(CabecalhoLista, { titulo: "Lista" }));
    expect(nav.refresh).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(ATUALIZAR_LISTA_MS); });
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});
