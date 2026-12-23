// @vitest-environment happy-dom
/**
 * Menu lateral aprovado pelo Edione em 16/12/2026 (docs/menu-lateral-16-12.md), PR 2: o Financeiro.
 * Cada item abre uma página que existe; Custo de pessoal abre pela página Relatórios.
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ usePathname: () => "/financeiro", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

import { VISTAS } from "@/components/layout/sidebar";

type Entrada = (typeof VISTAS)["financeiro"][number]["entries"][number];
const itensDe = (e: Entrada) => ("tipo" in e ? e.itens : [e]);
const grupos = (vista: "operacional" | "financeiro") =>
  VISTAS[vista].flatMap((s) => s.entries).map((e) => ("tipo" in e ? [e.label, e.itens.map((i) => i.label)] : [null, [e.label]]));
const temPagina = (href: string) => existsSync(join(process.cwd(), "app/(dashboard)", href.split(/[?#]/)[0], "page.tsx"));

describe("menu lateral de 16/12: Financeiro", () => {
  it("a ordem do Conta Azul, Faturamento e Cadastros; Custo de pessoal em Relatórios; Pedidos de compra só no Estoque", async () => {
    expect(grupos("financeiro")).toEqual([
      [null, ["Painel"]], [null, ["Contas a receber"]], [null, ["Inadimplentes"]], [null, ["Contas a pagar"]], // Inadimplentes: item do menu, como no Conta Azul (23/12)
      [null, ["Extrato de movimentações"]], [null, ["Fluxo de caixa"]], [null, ["Visão de competência"]], [null, ["Contas financeiras"]],
      // Notas recebidas: a busca automática das NFS-e (21/12). Notas de compra (acesso e contador, PR 3): só para quem
      // tem o fiscal e não tem o Estoque (o contador); a mesma tela de Estoque › Notas de compra
      // Importações (21/12): a fila única dos documentos de despesa, logo depois das notas recebidas
      [null, ["Notas fiscais"]], [null, ["Notas recebidas"]], [null, ["Importações"]], [null, ["Notas de compra"]], [null, ["Relatórios"]], [null, ["Fechamento do mês"]], [null, ["Histórico"]],
      ["Faturamento", ["Faturamento de contratos"]],
      ["Cadastros", ["Categorias", "Centros de custo", "Fornecedores", "Dados fiscais (NFS-e)"]],
    ]);
    const fin = VISTAS.financeiro.flatMap((s) => s.entries.flatMap((e) => itensDe(e).map((i) => i.href)));
    // Despesas de campo é aba de Contas a pagar (junção de 16/12), não item próprio
    const pagar = VISTAS.financeiro.flatMap((s) => s.entries.flatMap((e) => itensDe(e))).find((i) => i.href === "/financeiro/contas-pagar");
    expect(pagar?.abas?.map((a) => a.href)).toEqual(["/financeiro/despesas-campo"]);
    expect(fin).not.toContain("/financeiro/despesas-campo");
    expect(fin).not.toContain("/compras/pedidos");
    expect(fin).not.toContain("/financeiro/custo-pessoal");
    const { catalogoRelatorios } = await import("@/lib/financeiro/relatorios");
    const r = catalogoRelatorios(2026).flatMap((g) => g.relatorios).find((x) => x.id === "custo-pessoal");
    expect(r).toMatchObject({ href: "/financeiro/custo-pessoal", modo: "pagina" });
  });

  it("cada item do menu (Operacional e Financeiro) abre uma página que existe", () => {
    for (const vista of ["operacional", "financeiro"] as const) {
      for (const s of VISTAS[vista]) for (const e of s.entries) for (const i of itensDe(e as Entrada)) expect(temPagina(i.href), i.href).toBe(true);
    }
  });
});
