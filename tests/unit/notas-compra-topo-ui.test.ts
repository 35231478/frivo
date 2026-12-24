// @vitest-environment happy-dom
/**
 * Notas de compra no cabeçalho padrão das listas: título, total, busca, Filtros (Situação e Data do período) e o
 * primário Importar NF de compra (só para quem gerencia o estoque), que abre a gaveta com o campo do XML. O botão de
 * mesmo nome no Estoque chega com `?importar=1` e a gaveta já abre (ES-07). O atalho "Sem obra" (?semObra=1, aviso
 * das obras) vira etiqueta removível; o período fica na faixa da tabela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/estoque/notas", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

async function montar(props: Record<string, unknown> = {}) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaNotas } = await import("@/components/compras/topo-lista-notas");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "notas-compra", paramBusca: "q", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaNotas, { total: 12, podeImportar: true, doFinanceiro: false, ...props } as any) }));
  });
  await esperar();
}

describe("Notas de compra: o alto da lista", () => {
  it("o título com o total e Importar NF de compra em cima, a pesquisa e Mais filtros no painel da lista; o campo do XML só aparece na gaveta", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Notas de compras");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("12");
    expect(topo.querySelector("[data-busca-lista]")).toBeNull();
    expect($("[data-painel-lista] [data-linha-pesquisa] input")).toBeTruthy();
    expect($("[data-painel-lista] [data-mais-filtros]")).toBeTruthy();
    expect($("[data-upload-xml]")).toBeNull();
    expect(txt(topo.querySelector("[data-importar-xml]"))).toContain("Importar NF de compra");
    await clicar(topo.querySelector("[data-importar-xml]"));
    expect($("[data-gaveta-importar-xml] [data-upload-xml]")).toBeTruthy();
  });

  it("linha 660: quem cuida do fiscal atualiza a lista e reprocessa pela chave aqui; sem a busca ligada, só o Importar", async () => {
    await montar({ podeAtualizar: true, podeReprocessar: true });
    expect(txt($("[data-atualizar-recebidas]"))).toContain("Atualizar lista");
    await clicar($("[data-cabecalho-lista] [aria-label='Mais opções']"));
    await clicar($("[data-reprocessar-chave]"));
    expect($("[role='dialog']")).toBeTruthy();
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await montar();
    expect($("[data-atualizar-recebidas]")).toBeNull();
    expect($("[data-importar-xml]")).toBeTruthy();
    expect($("[data-cabecalho-lista] [aria-label='Mais opções']")).toBeNull();
  });

  it("quem gerencia as Configurações envia o pacote do mês ao contador, também com a busca desligada", async () => {
    await montar({ podeContador: true });
    await clicar($("[data-cabecalho-lista] [aria-label='Mais opções']"));
    expect($("[data-enviar-contador]")!.getAttribute("href")).toContain("secao=contador");
    expect($("[data-reprocessar-chave]")).toBeNull();
  });

  it("cada aba tem as suas situações; a Data do período é só da NF-e", async () => {
    await montar({ tipo: "NFSE" });
    // um filtro só: fica à vista e o botão Mais filtros não existe
    expect($("[data-mais-filtros]")).toBeNull();
    expect(txt($("[data-filtro-unico='situacao']"))).toContain("Importada automaticamente");
    expect($("[data-filtro-unico='data']")).toBeNull();
  });

  it("ES-07: vindo do Estoque (?importar=1), a gaveta já abre; fechar tira o parâmetro e mantém os filtros", async () => {
    nav.qs = "importar=1&status=IMPORTADA";
    await montar();
    expect($("[data-gaveta-importar-xml] [data-upload-xml]")).toBeTruthy();
    expect(txt(document.querySelector("[role='dialog']"))).toContain("Importar NF de compra");
    nav.replace.mockClear();
    await clicar($("[role='dialog'] [aria-label='Fechar']"));
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(ultimaUrl()).not.toContain("importar");
    expect(ultimaUrl()).toContain("status=IMPORTADA");
  });

  it("ES-07: sem ?importar=1 a gaveta começa fechada; sem permissão, o parâmetro não abre nada", async () => {
    await montar();
    expect($("[data-gaveta-importar-xml]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    nav.qs = "importar=1";
    await montar({ podeImportar: false });
    expect($("[data-gaveta-importar-xml]")).toBeNull();
  });

  it("sem permissão de gerenciar o estoque: sem Importar NF de compra", async () => {
    await montar({ podeImportar: false });
    expect($("[data-importar-xml]")).toBeNull();
  });

  it("pelo atalho de Contas a pagar, a gaveta diz o que a importação faz", async () => {
    await montar({ doFinanceiro: true });
    await clicar($("[data-importar-xml]"));
    expect(txt($("[data-gaveta-importar-xml]"))).toContain("vira conta a pagar e entrada no estoque");
  });

  it("Situação, Data do período e o atalho Sem obra viram etiquetas; o X tira só aquele parâmetro", async () => {
    nav.qs = "status=LANCADA&data=entrada&semObra=1";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Lançada", "Período pela entrada (lançamento)", "Sem obra, últimos 30 dias"]);
    await clicar($("[data-tirar-etiqueta='semObra']"));
    expect(ultimaUrl()).not.toContain("semObra");
    expect(ultimaUrl()).toContain("status=LANCADA");
    await clicar($("[data-mais-filtros]"));
    expect($("[data-filtro-opcao='situacao']")).toBeTruthy();
    expect($("[data-filtro-opcao='data']")).toBeTruthy();
  });
});
