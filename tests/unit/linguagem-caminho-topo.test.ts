/**
 * Guarda da linguagem: o caminho no topo usa o nome da tela, nunca o pedaço da URL
 * ("Notas-fiscais", "Competencia" apareciam assim no financeiro).
 */
import { describe, it, expect } from "vitest";
import { gerarBreadcrumb } from "@/components/layout/header";

const rotulos = (p: string) => gerarBreadcrumb(p).map((i) => i.label);

describe("caminho no topo do financeiro", () => {
  it("notas fiscais, notas recebidas e competência com o nome do menu", () => {
    expect(rotulos("/financeiro/notas-fiscais")).toEqual(["Financeiro", "Notas fiscais"]);
    expect(rotulos("/financeiro/notas-recebidas")).toEqual(["Financeiro", "Notas de compras"]);
    expect(rotulos("/financeiro/competencia")).toEqual(["Financeiro", "Visão de competência"]);
  });

  it("nenhuma página do financeiro mostra hífen no caminho", () => {
    for (const p of ["/financeiro/notas-fiscais", "/financeiro/notas-recebidas", "/financeiro/competencia", "/financeiro/contas-receber", "/financeiro/fluxo-caixa"]) {
      for (const r of rotulos(p)) expect(r, p).not.toMatch(/-/);
    }
  });
});
