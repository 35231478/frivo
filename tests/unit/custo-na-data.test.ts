/** O custo do material que saiu (lib/estoque/custo-na-data): o custo médio da hora da saída, igual em todo relatório */
import { describe, expect, it } from "vitest";
import { custearRazao, custoNaData, type LancamentoDoCusto } from "@/lib/estoque/custo-na-data";

let n = 0, saldo = 0;
const lanc = (dia: number, tipo: LancamentoDoCusto["tipo"], quantidade: number, o: Partial<LancamentoDoCusto> = {}): LancamentoDoCusto => {
  saldo += quantidade; n += 1;
  return { id: `m${String(n).padStart(3, "0")}`, produtoId: "p", tipo, origem: tipo === "ENTRADA" ? "COMPRA" : "OS", data: new Date(Date.UTC(2026, 2, dia, 12)), criadoEm: new Date(Date.UTC(2026, 2, dia, 12, n)), quantidade, saldoApos: saldo, custoUnitario: null, refId: null, ...o };
};
const razao = (f: () => LancamentoDoCusto[]) => { n = 0; saldo = 0; return f(); };

describe("custo do material na hora da saída", () => {
  it("a compra seguinte não muda o que já saiu, e o estorno volta pelo custo com que saiu", () => {
    // 10 a 10,00; saem 2 (20,00); entram 8 a 20,00 → (8×10 + 8×20) ÷ 16 = 15,00; saem 2 (30,00); a primeira saída volta (20,00)
    const movs = razao(() => [
      lanc(1, "ENTRADA", 10, { custoUnitario: 10 }), lanc(2, "SAIDA", -2, { refId: "os1" }), lanc(3, "ENTRADA", 8, { custoUnitario: 20 }),
      lanc(4, "SAIDA", -2, { refId: "os2" }), lanc(5, "SAIDA", 2, { refId: "os1" }),
    ]);
    const c = custearRazao(movs);
    expect(movs.map((m) => c.get(m.id))).toEqual([
      { unitario: 10, valor: 100 }, { unitario: 10, valor: 20 }, { unitario: 20, valor: 160 }, { unitario: 15, valor: 30 }, { unitario: 10, valor: 20 },
    ]);
  });

  it("consumo de material separado: a separação volta pelo que saiu e o uso vale o custo da hora", () => {
    const movs = razao(() => [
      lanc(1, "ENTRADA", 4, { custoUnitario: 10 }), lanc(2, "RESERVA", -1, { refId: "os1" }), lanc(3, "SAIDA", -1, { refId: "os1" }),
      lanc(4, "AJUSTE", 0, { origem: "AJUSTE", custoUnitario: 12 }), lanc(5, "RESERVA", 1, { refId: "os1" }), lanc(5, "SAIDA", -1, { refId: "os1" }),
    ]);
    const c = custearRazao(movs);
    expect(movs.map((m) => c.get(m.id)!.valor)).toEqual([40, 10, 10, 0, 10, 12]);
  });

  it("a compra desfeita não mexe no custo, o que saiu antes da primeira compra vale o primeiro custo, e sem compra não há custo", () => {
    const movs = razao(() => [
      lanc(1, "SAIDA", -1, { refId: "os0" }), lanc(2, "ENTRADA", 3, { custoUnitario: 150 }),
      lanc(3, "ENTRADA", 4, { custoUnitario: 180, refId: "rec" }), lanc(3, "SAIDA", -4, { origem: "COMPRA", custoUnitario: 180, refId: "rec" }), lanc(4, "SAIDA", -1, { refId: "os1" }),
    ]);
    const c = custearRazao(movs);
    expect([c.get("m001")!.unitario, c.get("m005")!.unitario]).toEqual([150, 150]);
    expect(custoNaData(movs)("p", { data: new Date(Date.UTC(2026, 2, 3, 23)) })).toBe(150);
    expect(custoNaData(movs)("outro", { data: new Date() })).toBeNull();
  });
});
