// @vitest-environment happy-dom
/**
 * VO-05 (cobertura do operacional): Estoque e Veículos tinham "Importar planilha" no Mais ações, mas não "Exportar
 * para o Excel", embora a planilha de cada um já saísse do servidor (/api/importacao/{estoque,veiculos}/exportar).
 * O item agora aparece para quem a rota deixa baixar (a mesma tabela PERMISSOES_EXPORTACAO).
 * (Veículos montado de verdade: tests/unit/padronizacao-leva4b-ui.test.ts.)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/entidades";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/estoque", useSearchParams: () => new URLSearchParams(),
}));

const fonte = (rel: string) => readFileSync(path.resolve(__dirname, "../..", rel), "utf8");
let root: Root, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const itens = () => [...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((b) => b.getAttribute("data-item"));

async function abrirEstoque(props: { podeLancar: boolean; podeExportar?: boolean }) {
  const { TopoListaEstoque } = await import("@/components/estoque/estoque-barra");
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "estoque", paramBusca: "busca", qAtual: "", children: createElement(TopoListaEstoque, { total: 3, situacoes: [], usos: [], veCusto: false, ...props }) }));
  });
  await esperar();
  const mais = $("[data-mais-acoes]");
  if (mais) { await act(async () => { mais.click(); }); await esperar(); }
}
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); });

describe("VO-05: Exportar para o Excel em Estoque e Veículos", () => {
  it("Estoque: quem lança vê Importar, Exportar e Importar NF de compra; o link é o da planilha dos saldos", async () => {
    await abrirEstoque({ podeLancar: true, podeExportar: true });
    expect(itens()).toEqual(["exportar-pdf", "exportar-xlsx", "exportar-csv", "exportar", "importar", "notas"]);
    // O relatório da lista, nos três formatos; a planilha de importação continua com o endereço de sempre
    expect($('[data-menu-acoes] [data-item="exportar-csv"]')!.getAttribute("href")).toBe("/api/relatorios/tabela/posicao-estoque?formato=csv");
    expect($('[data-menu-acoes] [data-item="notas"]')!.getAttribute("href")).toBe("/estoque/notas?importar=1");
    expect($('[data-menu-acoes] [data-item="exportar"]')!.getAttribute("href")).toBe("/api/importacao/estoque/exportar");
  });

  it("Estoque: quem só vê tem Exportar e Notas fiscais de compra; sem a permissão, nada de Exportar", async () => {
    await abrirEstoque({ podeLancar: false, podeExportar: true });
    expect(itens()).toEqual(["exportar-pdf", "exportar-xlsx", "exportar-csv", "exportar", "notas"]);
    act(() => root.unmount()); caixa.remove();
    await abrirEstoque({ podeLancar: false });
    expect(itens()).toEqual(["notas"]);
  });

  it("a tela decide pela mesma tabela de permissões da rota da planilha", () => {
    expect(PERMISSOES_EXPORTACAO.estoque).toEqual([["estoque", "visualizar"]]);
    expect(PERMISSOES_EXPORTACAO.veiculos).toEqual([["veiculos", "visualizar"]]);
    expect(fonte("app/(dashboard)/estoque/page.tsx")).toContain("podeExportar={temRequisito(PERMISSOES_EXPORTACAO.estoque, u.permissoes, u.role)}");
    expect(fonte("app/(dashboard)/veiculos/veiculos-lista-client.tsx")).toContain("const reqExportar = PERMISSOES_EXPORTACAO.veiculos;");
    expect(fonte("app/(dashboard)/veiculos/veiculos-lista-client.tsx")).toContain("const podeExportar = !reqExportar || reqExportar.some(([m, a]) => pode(m, a));");
  });
});
