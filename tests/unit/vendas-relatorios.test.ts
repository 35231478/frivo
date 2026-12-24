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
    expect(r.total).toMatchObject({ vendas: 3, valor: 0.6, clientes: 2, ticket: 0.2 });
    expect(vendasPorCliente([], null)).toEqual({ linhas: [], total: { vendas: 0, valor: 0, clientes: 0, ticket: 0, recebido: 0, aberto: 0, vencido: 0 } });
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

describe("Relação de vendas e itens vendidos (regras puras, vendas-detalhe.ts)", () => {
  it("repartir: centavos exatos, a sobra para os maiores restos; sem peso, em partes iguais", async () => {
    const { repartir } = await import("@/lib/financeiro/vendas-detalhe");
    expect(repartir(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(repartir(150000, [120000, 40000])).toEqual([112500, 37500]);
    expect(repartir(1001, [0, 0])).toEqual([501, 500]);
    expect(repartir(500, [])).toEqual([]);
    expect(repartir(1000, [3, 3, 3]).reduce((s, x) => s + x, 0)).toBe(1000);
  });

  it("situação: vencida antes de em aberto, a perda, recebida; a relação filtra e soma por mês", async () => {
    const { relacaoVendas, situacaoDaVenda, mesesEntre } = await import("@/lib/financeiro/vendas-detalhe");
    expect(situacaoDaVenda({ recebido: 10, aberto: 5, vencido: 1, perda: 0 })).toBe("vencida");
    expect(situacaoDaVenda({ recebido: 10, aberto: 5, vencido: 0, perda: 0 })).toBe("aberto");
    expect(situacaoDaVenda({ recebido: 0, aberto: 0, vencido: 0, perda: 3 })).toBe("perda");
    expect(situacaoDaVenda({ recebido: 0, aberto: 0, vencido: 0, perda: 0 })).toBe("recebida");
    expect(mesesEntre("2025-11-15", "2026-02-01")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    const vs: Venda[] = [
      { ...v("a", "2026-01-05", 100, "x"), situacao: { recebido: 100, aberto: 0, vencido: 0, perda: 0 } },
      { ...v("b", "2026-01-20", 50), situacao: { recebido: 0, aberto: 50, vencido: 50, perda: 0 } },
      { ...v("a", "2026-03-01", 30, "x"), situacao: { recebido: 0, aberto: 30, vencido: 0, perda: 0 } },
    ];
    const r = relacaoVendas(vs, { de: "2026-01-01", ate: "2026-03-31" });
    expect(r.meses.map((m) => [m.mes, m.vendas, m.valor])).toEqual([["2026-01", 2, 150], ["2026-02", 0, 0], ["2026-03", 1, 30]]);
    expect(r.total).toEqual({ vendas: 3, bruto: 180, desconto: 0, valor: 180, recebido: 100, aberto: 80, vencido: 50 });
    const x = relacaoVendas(vs, { de: "2026-01-01", ate: "2026-03-31" }, { vendedor: "x", situacao: "aberto" });
    expect(x.linhas.map((l) => [l.dia, l.situacao])).toEqual([["2026-03-01", "aberto"]]);
    expect(x.porSituacao).toEqual({ recebida: { vendas: 1, valor: 100 }, aberto: { vendas: 1, valor: 30 }, vencida: { vendas: 0, valor: 0 }, perda: { vendas: 0, valor: 0 } });
    expect(relacaoVendas(vs, { de: "2026-01-01", ate: "2026-03-31" }, { vendedor: "sem" }).total.valor).toBe(50);
  });

  it("itens: a venda repartida pelos itens (valor e situação), por tipo, e as vendas sem itens à parte", async () => {
    const { itensVendidos } = await import("@/lib/financeiro/vendas-detalhe");
    const vs: Venda[] = [
      { ...v("a", "2026-01-05", 100), contaId: "k1", situacao: { recebido: 100, aberto: 0, vencido: 0, perda: 0 } },
      { ...v("b", "2026-02-05", 10), contaId: "k2", situacao: { recebido: 0, aberto: 10, vencido: 10, perda: 0 } },
      { ...v("b", "2026-02-06", 7), contaId: "k3" },
    ];
    const itens = new Map([
      ["k1", [{ tipo: "servico" as const, chave: "s1", nome: "Serviço", quantidade: 1, valorTotal: 1 }, { tipo: "servico" as const, chave: "s1", nome: "Serviço", quantidade: 1, valorTotal: 1 }, { tipo: "produto" as const, chave: "p1", nome: "Peça", quantidade: 3, valorTotal: 1 }]],
      ["k2", [{ tipo: "servico" as const, chave: "s1", nome: "Serviço", quantidade: 2, valorTotal: 50 }]],
    ]);
    const s = itensVendidos(vs, itens, "servico", { de: "2026-01-01", ate: "2026-12-31" });
    expect(s.linhas).toEqual([{ chave: "s1", nome: "Serviço", quantidade: 4, vendas: 2, clientes: 2, valor: 76.67, percentual: 100, recebido: 66.67, aberto: 10, vencido: 10 }]);
    expect([s.outroTipo, s.semItens, s.vendido]).toEqual([33.33, { vendas: 1, valor: 7 }, 117]);
    expect(Math.round((s.total.valor + s.outroTipo + s.semItens.valor) * 100)).toBe(11700);
  });

  it("itens: o serviço de um orçamento cobrado em três contas soma 1, e não 0,99", async () => {
    const { itensVendidos } = await import("@/lib/financeiro/vendas-detalhe");
    const contas = ["k1", "k2", "k3"], servico = { tipo: "servico" as const, chave: "s1", nome: "Instalação", valorTotal: 300 };
    const vs: Venda[] = contas.map((contaId, i) => ({ ...v("a", `2026-0${i + 1}-05`, 100), contaId }));
    const ano = { de: "2026-01-01", ate: "2026-12-31" };
    const r = itensVendidos(vs, new Map(contas.map((c) => [c, [{ ...servico, quantidade: 0.333333 }]])), "servico", ano);
    expect([r.linhas[0].quantidade, r.total.quantidade, r.total.valor]).toEqual([1, 1, 300]);
    // O material com três casas também não perde o resto
    const kg = itensVendidos(vs, new Map(contas.map((c) => [c, [{ ...servico, quantidade: 0.125 }]])), "servico", ano);
    expect(kg.total.quantidade).toBe(0.375);
  });
});
