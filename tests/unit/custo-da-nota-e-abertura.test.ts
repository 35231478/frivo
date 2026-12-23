import { describe, expect, it } from "vitest";
import { custosDosItens, type ItemNfe, type NotaNfe } from "@/lib/compras/nfe";
import { abrirContas, saldosNoDia, type Movimento } from "@/lib/financeiro/movimentos";

const item = (numeroItem: number, valorTotal: number, acrescimo = 0) => ({ numeroItem, valorTotal, acrescimo, quantidade: 1, valorUnitario: valorTotal }) as ItemNfe;
const totais = (t: Partial<NotaNfe["totais"]>) => ({ produtos: 0, frete: 0, seguro: 0, outros: 0, ipi: 0, st: 0, desconto: 0, total: 0, ...t }) as NotaNfe["totais"];
const custos = (itens: ItemNfe[], t: Partial<NotaNfe["totais"]>) => [...custosDosItens({ itens, totais: totais(t) }).values()];

describe("custo do item da nota de compra", () => {
  it("sem frete, imposto nem desconto: o valor do produto", () => {
    expect(custos([item(1, 100), item(2, 50)], {})).toEqual([100, 50]);
  });
  it("com o valor aberto por item: cada item leva o dele", () => {
    // Item 1: 100 + 10 de frete + 5 de IPI − 3 de desconto = 112; item 2: 50 + 8 de ICMS-ST = 58
    expect(custos([item(1, 100, 12), item(2, 50, 8)], { frete: 10, ipi: 5, st: 8, desconto: 3 })).toEqual([112, 58]);
  });
  it("só no total: divide pelo valor dos produtos, e o centavo que sobra fica no maior", () => {
    const r = custos([item(1, 100), item(2, 50), item(3, 50)], { frete: 10.01 });
    expect(r).toEqual([105.01, 52.5, 52.5]);
    expect(Math.round(r.reduce((s, v) => s + v, 0) * 100)).toBe(21001);
  });
  it("desconto só no total reduz o custo", () => {
    expect(custos([item(1, 300), item(2, 100)], { desconto: 40 })).toEqual([270, 90]);
  });
});

type M = Pick<Movimento, "tipo" | "valor" | "dia" | "contaBancariaId">;
const mov = (dia: string, tipo: M["tipo"], valor: number, contaBancariaId: string | null): M => ({ dia, tipo, valor, contaBancariaId });

describe("movimento de antes da data do saldo inicial", () => {
  const conta = { id: "c", nome: "Conta", saldoInicial: 1000, saldoInicialEm: "2026-10-01" };
  const movs = [
    mov("2026-08-05", "ENTRADA", 500, "c"), mov("2026-08-20", "SAIDA", 120.5, "c"), mov("2026-10-10", "ENTRADA", 50, "c"),
    mov("2026-08-10", "ENTRADA", 30, null), mov("2026-10-12", "SAIDA", 7, null),
  ];
  it("a conta abre no primeiro movimento e o saldo da data informada em diante não muda", () => {
    const { contas, emBranco } = abrirContas([conta], movs);
    // 1.000,00 − (500,00 − 120,50) = 620,50 em 05/08
    expect(contas[0]).toMatchObject({ saldoInicial: 620.5, saldoInicialEm: "2026-08-05", abertura: true });
    expect(emBranco).toEqual({ dia: "2026-08-10", saldo: -30 });
    const saldo = (dia: string) => { const s = saldosNoDia(contas, movs, dia, emBranco); return [s.porConta.get("c"), s.emBranco]; };
    expect(saldo("2026-08-05")).toEqual([1120.5, 0]);
    expect(saldo("2026-09-30")).toEqual([1000, 0]);
    for (const dia of ["2026-10-01", "2026-10-10", "2026-12-31"]) {
      const antes = saldosNoDia([conta], movs, dia);
      expect(saldo(dia)).toEqual([antes.porConta.get("c"), antes.emBranco]);
    }
  });
  it("sem movimento anterior, a conta volta como veio", () => {
    const { contas, emBranco } = abrirContas([conta], movs.filter((m) => m.dia >= "2026-10-01"));
    expect(contas[0]).toEqual(conta);
    expect(emBranco).toBeNull();
  });
});
