/** Frente E, itens 7 e 10 — as regras puras das Vendas por cliente e por vendedor (lib/financeiro/vendas-relatorios.ts) */
import { describe, expect, it } from "vitest";
import {
  arquivoVendas, clientesSemComprar, faixaSemComprarDaUrl, hrefVendasClientes, hrefVendasVendedores, tabelaMaioresClientes, tabelaVendedores,
  vendasPorCliente, vendasPorVendedor, visaoClientesDaUrl, type Venda,
} from "@/lib/financeiro/vendas-relatorios";

const v = (clienteId: string, dia: string, valor: number, vendedorId: string | null = null): Venda => ({
  contaId: `${clienteId}-${dia}`, clienteId, cliente: clienteId.toUpperCase(), dia, valor, vendedorId, vendedor: vendedorId ? `Vend ${vendedorId}` : null,
});

describe("Vendas por cliente e por vendedor (regras puras)", () => {
  it("soma em centavos, empata pelo nome e respeita o período", () => {
    const r = vendasPorCliente([v("b", "2026-01-01", 0.1), v("b", "2026-02-01", 0.2), v("a", "2026-03-01", 0.3), v("c", "2025-12-31", 99)], { de: "2026-01-01", ate: "2026-12-31" });
    expect(r.linhas.map((l) => [l.nome, l.valor, l.percentual, l.acumulado])).toEqual([["A", 0.3, 50, 50], ["B", 0.3, 50, 100]]);
    expect(r.total).toEqual({ vendas: 3, valor: 0.6, clientes: 2, ticket: 0.2 });
    expect(vendasPorCliente([], null)).toEqual({ linhas: [], total: { vendas: 0, valor: 0, clientes: 0, ticket: 0 } });
  });

  it("sem comprar: a futura não conta; nunca comprou no fim; a faixa", () => {
    const linhas = clientesSemComprar([v("a", "2026-12-01", 10), v("a", "2027-01-01", 10), v("b", "2026-01-01", 5)], [{ id: "a", nome: "A" }, { id: "b", nome: "B" }, { id: "z", nome: "Z" }], "2026-12-21");
    expect(linhas.map((l) => [l.nome, l.dias, l.vendas])).toEqual([["B", 354, 1], ["A", 20, 1], ["Z", null, 0]]);
    expect(clientesSemComprar([v("a", "2026-12-01", 10)], [{ id: "a", nome: "A" }, { id: "z", nome: "Z" }], "2026-12-21", 30).map((l) => l.nome)).toEqual(["Z"]);
    expect(faixaSemComprarDaUrl("90")).toBe(90);
    expect(faixaSemComprarDaUrl("45")).toBeNull();
    expect(visaoClientesDaUrl("sem-comprar")).toBe("sem-comprar");
    expect(visaoClientesDaUrl("x")).toBe("maiores");
  });

  it("por vendedor: Sem vendedor no fim, clientes distintos", () => {
    const r = vendasPorVendedor([v("a", "2026-01-01", 100), v("b", "2026-01-02", 50, "u1"), v("c", "2026-01-03", 50, "u1"), v("a", "2026-01-04", 10, "u2")], null);
    expect(r.linhas.map((l) => [l.nome, l.vendas, l.clientes, l.valor])).toEqual([["Vend u1", 2, 2, 100], ["Vend u2", 1, 1, 10], ["Sem vendedor", 1, 1, 100]]);
    expect(r.total.clientes).toBe(3);
  });

  it("endereços, arquivos e o Exportar", () => {
    expect(hrefVendasClientes({ visao: "sem-comprar", sem: "90" })).toBe("/financeiro/relatorios/vendas-clientes?visao=sem-comprar&sem=90");
    expect(hrefVendasVendedores({ mes: "2026-03" }, "pdf")).toBe("/api/financeiro/relatorios/vendas-vendedores?formato=pdf&mes=2026-03");
    expect(arquivoVendas("vendas-por-cliente", { de: "2026-01-01", ate: "2026-12-31" })).toBe("vendas-por-cliente-2026");
    expect(arquivoVendas("vendas-por-cliente", { de: "2026-01-01", ate: "2026-03-31" })).toBe("vendas-por-cliente-2026-01-01-a-2026-03-31");
    expect(arquivoVendas("vendas-por-vendedor", null, "2026-05")).toBe("vendas-por-vendedor-2026-05");
    const t = tabelaMaioresClientes(vendasPorCliente([v("a", "2026-01-01", 100)], null), { rotuloPeriodo: "2026", arquivo: "x" });
    expect(t.secoes[0].linhas.at(-1)!.estilo).toBe("total");
    expect(tabelaVendedores(vendasPorVendedor([], null), { rotuloPeriodo: "2026", arquivo: "y" }).secoes[0].linhas).toEqual([]);
  });
});
