import { describe, expect, it } from "vitest";
import { comparar, lerItem, lerValor, nomeDoMes, porMes, repetidas, resumo } from "@/lib/conferencia-mudanca/regras";

describe("conferência da mudança: regras", () => {
  it("diferença em centavos, sem erro de soma: falta, sobra e confere", () => {
    expect(comparar(0.3, 0.1 + 0.2)).toEqual({ diferenca: 0, situacao: "confere" });
    expect(comparar(72056.19, 70000)).toEqual({ diferenca: -2056.19, situacao: "falta" });
    expect(comparar(62, 63)).toEqual({ diferenca: 1, situacao: "sobra" });
    expect(comparar(null, 10)).toEqual({ diferenca: null, situacao: "informar" });
    expect(comparar(10, null).situacao).toBe("informar");
    expect(comparar(0, 0).situacao).toBe("confere");
  });
  it("só aceita os itens da tela; o mês só nos que abrem por mês", () => {
    expect(lerItem("clientes")).toEqual({ item: "clientes", tipo: "quantidade", dinheiro: false });
    expect(lerItem("receberAberto:2027-02")).toMatchObject({ tipo: "valor", dinheiro: true });
    expect(lerItem("pagarAberto:sem")).toMatchObject({ dinheiro: true });
    expect(lerItem("saldo:cl_9x-1")).toMatchObject({ contaId: "cl_9x-1", dinheiro: true });
    for (const v of ["", "outro", "toString", "clientes:2027-02", "receberVencido:2027-02", "receberAberto:2027-13", "receberAberto:2027-02:x", "saldo", "saldo:", "saldo:a b", 3, null, "x".repeat(90)]) expect(lerItem(v), String(v)).toBeNull();
  });
  it("quantidade é inteira e não negativa; dinheiro pode ser negativo, com dois decimais", () => {
    expect(lerValor(62, "quantidade")).toBe(62);
    for (const v of [-1, 1.5, NaN, "3", Infinity]) expect(lerValor(v, "quantidade")).toBeNull();
    expect(lerValor(-120.456, "valor")).toBe(-120.46);
    expect(lerValor(1e13, "valor")).toBeNull();
  });
  it("soma por mês de vencimento, do mais antigo ao mais novo, e o sem vencimento no fim", () => {
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    expect(porMes([
      { vencimento: null, falta: 5 }, { vencimento: d("2027-02-28"), falta: 0.1 }, { vencimento: d("2027-02-01"), falta: 0.2 }, { vencimento: d("2026-12-31"), falta: 10 },
    ])).toEqual([{ mes: "2026-12", quantidade: 1, valor: 10 }, { mes: "2027-02", quantidade: 2, valor: 0.3 }, { mes: "sem", quantidade: 1, valor: 5 }]);
    expect([nomeDoMes("2027-02"), nomeDoMes("sem")]).toEqual(["fevereiro de 2027", "Sem vencimento"]);
  });
  it("repetida: mesma pessoa, valor e vencimento, a partir da segunda; parcelas não contam", () => {
    const c = (id: string, pessoa: string, falta: number, vencimento: string | null) => ({ id, pessoa, falta, vencimento, numero: id, nome: pessoa, descricao: "" });
    const r = repetidas([c("1", "a", 10, "2027-02-10"), c("2", "a", 10, "2027-03-10"), c("3", "a", 10, "2027-02-10"), c("4", "b", 10, "2027-02-10"), c("5", "a", 10, "2027-02-10")]);
    expect(r.map((x) => x.id)).toEqual(["3", "5"]);
    expect(r[0]).not.toHaveProperty("pessoa");
  });
  it("o resumo conta falta e sobra juntas", () => {
    expect(resumo([{ situacao: "confere" }, { situacao: "falta" }, { situacao: "sobra" }, { situacao: "informar" }])).toEqual({ conferem: 1, comDiferenca: 2, aInformar: 1, total: 4 });
  });
});
