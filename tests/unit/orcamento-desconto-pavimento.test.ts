/**
 * Desconto por pavimento: a regra pura (lib/orcamentos/desconto-pavimento), a conta que se grava e o documento. A soma cai
 * nas duas colunas de sempre (serviços e produtos), e tudo fecha ao centavo. Dados fictícios.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { descontosNoDocumento, lerDescontosPorPavimento, partesDosServicos, repartirPorPavimento, type DescontosPorPavimento } from "@/lib/orcamentos/desconto-pavimento";
import { calcularOrcamento, round2, versaoCliente } from "@/lib/orcamentos/calculo";
import { montarValoresOrcamento } from "@/lib/orcamento-helpers";
import { orcamentoSchema } from "@/lib/validations";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const l = (valorUnitario: number, pavimento: string | null, quantidade = 1) => ({ descricao: `Item ${valorUnitario}`, quantidade, valorUnitario, pavimento });
const d = (pavimentos: [string, number, "VALOR" | "PERCENTUAL"][], geral: DescontosPorPavimento["geral"] = { valor: 0, tipo: "VALOR" }): DescontosPorPavimento =>
  ({ pavimentos: pavimentos.map(([pavimento, valor, tipo]) => ({ pavimento, valor, tipo })), geral });

describe("a regra", () => {
  it("cada pavimento desconta os itens dele; o da venda vale sobre o que sobra", () => {
    const r = repartirPorPavimento(d([["Térreo", 10, "PERCENTUAL"], ["1º pavimento", 50, "VALOR"]], { valor: 5, tipo: "PERCENTUAL" }), [l(600, "Térreo"), l(400, "1º pavimento")], [l(1200, "terreo"), l(100, null)]);
    expect(r.partes).toEqual([{ pavimento: "Térreo", valor: 180, servicos: 60, produtos: 120 }, { pavimento: "1º pavimento", valor: 50, servicos: 50, produtos: 0 }]);
    // Sobram 890 de serviço e 1.180 de produto: 5% = 44,50 e 59,00
    expect(r.geral).toEqual({ servicos: 44.5, produtos: 59 });
    expect(r.colunas).toEqual({ descontoServicos: 154.5, tipoDescontoServicos: "VALOR", descontoProdutos: 179, tipoDescontoProdutos: "VALOR" });
  });
  it("não passa do que o pavimento soma, e o que não tem item ou valor não conta", () => {
    const r = repartirPorPavimento(d([["Térreo", 9999, "VALOR"], ["Cobertura", 10, "PERCENTUAL"]]), [l(600, "Térreo")], []);
    expect(r.partes).toEqual([{ pavimento: "Térreo", valor: 600, servicos: 600, produtos: 0 }]);
    expect(r.gravar!.pavimentos.map((p) => p.pavimento)).toEqual(["Térreo"]);
    const sem = repartirPorPavimento(d([["Cobertura", 10, "PERCENTUAL"]], { valor: 10, tipo: "PERCENTUAL" }), [l(600, "Térreo")], []);
    expect(sem.gravar).toBeNull();
    expect(sem.colunas.tipoDescontoServicos).toBe("PERCENTUAL");
  });
  it("lê o que está gravado e descarta o que não serve", () => {
    expect(lerDescontosPorPavimento(null)).toBeNull();
    expect(lerDescontosPorPavimento({ pavimentos: [{ pavimento: " ", valor: 5 }, { pavimento: "Térreo", valor: 0 }] })).toBeNull();
    expect(lerDescontosPorPavimento({ pavimentos: [{ pavimento: "Térreo", valor: "10", tipo: "PERCENTUAL" }, { pavimento: "terreo", valor: 3 }], geral: null }))
      .toEqual({ pavimentos: [{ pavimento: "Térreo", valor: 10, tipo: "PERCENTUAL" }], geral: { valor: 0, tipo: "VALOR" } });
  });
  it("ao centavo, em mil orçamentos sorteados: as partes somam o desconto gravado e o que o cliente vê", () => {
    let semente = 7;
    const sorteio = (n: number) => { semente = (semente * 48271) % 2147483647; return semente % n; };
    for (let k = 0; k < 1000; k++) {
      const itens = (n: number) => Array.from({ length: n }, () => l((1 + sorteio(99999)) / 100, [null, "A", "B", "C"][sorteio(4)], 1 + sorteio(7)));
      const servicos = itens(sorteio(6)), produtos = itens(1 + sorteio(6));
      const tipo = () => (sorteio(2) ? "VALOR" as const : "PERCENTUAL" as const);
      const r = repartirPorPavimento(d([["A", sorteio(3000) / 100, tipo()], ["B", sorteio(9000) / 100, tipo()]], { valor: sorteio(2000) / 100, tipo: tipo() }), servicos, produtos);
      const t = calcularOrcamento({ servicos, produtos, issAliquota: 5, ...r.colunas });
      if (!r.gravar) continue;
      expect(t.descontoTotal).toBe(round2(r.partes.reduce((s, p) => s + p.valor, 0) + r.geral.servicos + r.geral.produtos));
      const c = versaoCliente({ servicos, produtos, issAliquota: 5, ...r.colunas }, partesDosServicos(r, servicos, produtos)), v = descontosNoDocumento(r, c.partesDoDesconto);
      expect(round2(v.porPavimento.reduce((s, p) => s + p.valor, 0) + v.geral)).toBe(round2(c.descontoServicos + c.descontoProdutos));
      expect(round2(c.subtotalServicos - c.descontoServicos + c.arredondamentoServicos)).toBe(t.totalServicos);
      expect(c.totalGeral).toBe(t.totalGeral);
      // O desconto em reais é o digitado, com o imposto no preço dos itens
      const aVista = (nome: string) => round2(c.servicos.reduce((s, x, i) => s + (servicos[i].pavimento === nome ? x.valorTotal : 0), 0) + c.produtos.reduce((s, x, i) => s + (produtos[i].pavimento === nome ? x.valorTotal : 0), 0));
      r.gravar.pavimentos.forEach((p, i) => {
        if (p.tipo === "VALOR") expect(v.porPavimento[i].valor).toBe(r.partes[i].valor);
        // Em %, é a porcentagem do subtotal que o cliente vê: no máximo alguns centavos quando nenhuma linha pode levá-los
        else expect(Math.abs(v.porPavimento[i].valor - (aVista(p.pavimento) * p.valor) / 100)).toBeLessThan(0.08);
      });
      if (r.gravar.geral.tipo === "VALOR") expect(v.geral).toBe(round2(r.geral.servicos + r.geral.produtos));
    }
  });
});

describe("a conta que se grava", () => {
  const dados = (extra: object) => orcamentoSchema.parse({ clienteId: "c1", nome: "X", servicos: [l(600, "Térreo"), l(400, "Cobertura")], produtos: [l(1200, "Térreo")], ...extra });
  it("refaz os dois descontos a partir dos pavimentos e guarda a composição", () => {
    const descontosPavimento = d([["Térreo", 10, "PERCENTUAL"]], { valor: 100, tipo: "VALOR" });
    const { campos } = montarValoresOrcamento(dados({ descontosPavimento, descontoServicos: 1, descontoProdutos: 1 }), 0, null);
    // Térreo: 10% de 1.800 = 180. Venda: 100 sobre 940 e 1.080
    expect(campos).toMatchObject({ desconto: 280, totalGeral: 1920, tipoDescontoServicos: "VALOR", descontosPavimento });
    expect(round2(campos.descontoServicos + campos.descontoProdutos)).toBe(280);
  });
  it("sem desconto por pavimento, a conta de sempre e a coluna vazia", async () => {
    const { Prisma } = await import("@prisma/client");
    const { campos } = montarValoresOrcamento(dados({ descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL" }), 0, null);
    expect(campos).toMatchObject({ descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", totalGeral: 2100 });
    expect(campos.descontosPavimento).toBe(Prisma.DbNull);
  });
});

describe("o documento", () => {
  const doc = async (descontosPavimento: unknown, versao: "cliente" | "interna" = "cliente") => {
    const { OrcamentoDocumento } = await import("@/components/orcamento/orcamento-documento");
    const servicos = [{ ...l(600, "Térreo"), valorTotal: 600, ordem: 0 }, { ...l(400, "Cobertura"), valorTotal: 400, ordem: 2 }], produtos = [{ ...l(1200, "Térreo"), valorTotal: 1200, ordem: 1 }];
    const g = lerDescontosPorPavimento(descontosPavimento), colunas = g ? repartirPorPavimento(g, servicos, produtos).colunas : {};
    const orcamento = { codigo: "ORC-2026-0001", nome: "Climatização", status: "ENVIADO", criadoEm: new Date("2026-12-01T12:00:00Z"), issAliquota: 5, servicos, produtos, descontosPavimento, ...colunas };
    const h = renderToStaticMarkup(createElement(OrcamentoDocumento as any, { orcamento, versao, empresa: { nome: "Clima Fictício", cnpj: "12345678000190" }, cliente: { nome: "Cliente Fictício", cpfCnpj: null } }));
    return { h, t: h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ") };
  };
  it("cada desconto numa linha antes do total, e a soma das faixas menos os descontos é o total", async () => {
    const { h, t } = await doc(d([["Térreo", 10, "PERCENTUAL"]], { valor: 100, tipo: "VALOR" }));
    expect(h.match(/data-desconto-documento/g)).toHaveLength(2);
    // Com o ISS embutido: 1.830,00 no Térreo. 180 + 100 de desconto, mais o ISS dos serviços
    const v = (re: RegExp) => Number(t.match(re)![1].replace(".", "").replace(",", "."));
    const pavimento = v(/Desconto, Térreo −([\d.,]+)/), venda = v(/Desconto da venda −([\d.,]+)/);
    const faixas = [...h.matchAll(/data-subtotal-faixa="true">([\d.,]+)</g)].reduce((s, m) => s + Number(m[1].replace(".", "").replace(",", ".")), 0);
    expect(round2(faixas - pavimento - venda)).toBe(v(/Valor total R\$ ([\d.,]+)/));
  });
  it("no documento do cliente, o desconto em reais é o digitado, e o total é o mesmo da tela", async () => {
    const descontos = d([["Térreo", 150, "VALOR"], ["Cobertura", 40, "VALOR"]], { valor: 100, tipo: "VALOR" });
    const [cliente, interna] = [(await doc(descontos)).t, (await doc(descontos, "interna")).t];
    for (const t of [cliente, interna]) for (const trecho of ["Desconto, Térreo −150,00", "Desconto, Cobertura −40,00", "Desconto da venda −100,00"]) expect(t).toContain(trecho);
    const total = (t: string) => t.match(/Valor total R\$ ([\d.,]+)/)![1];
    expect(total(cliente)).toBe(total(interna));
    expect(cliente).not.toContain("Arredondamento");
  });
  it("na tela do escritório, o valor é o digitado; sem desconto por pavimento, nada muda", async () => {
    expect((await doc(d([["Térreo", 10, "PERCENTUAL"]]), "interna")).t).toContain("Desconto, Térreo −180,00");
    const { h, t } = await doc(null);
    expect(h).not.toContain("data-desconto-documento");
    expect(t).not.toContain("Desconto");
  });
});
