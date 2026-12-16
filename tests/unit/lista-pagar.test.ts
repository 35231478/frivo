/**
 * A lista de Contas a pagar, P6 (lib/financeiro/lista-pagar.ts): a coluna Pagamento, o "A pagar", a origem da URL, a
 * ordem e a preferência de colunas de antes do P6.
 */
import { describe, expect, it } from "vitest";
import {
  condOrigemPagar, dataDaColunaPagamento, lerOrdemPagar, migrarPreferenciaPagar, ordemNoBancoPagar, ordenarNaRegraPagar,
  origemPagarDaUrl, origemPedeVeiculo, valorAPagar,
} from "@/lib/financeiro/lista-pagar";

describe("coluna Pagamento", () => {
  it("paga: a data do pagamento; aberta: a previsão ou o vencimento, em cinza; cancelada: nada", () => {
    expect(dataDaColunaPagamento({ status: "PAGO_TOTAL", dataVencimento: "2026-11-01T00:00:00.000Z", dataPagamento: "2026-11-03T00:00:00.000Z" }))
      .toEqual({ data: "2026-11-03T00:00:00.000Z", prevista: false });
    expect(dataDaColunaPagamento({ status: "PENDENTE", dataVencimento: "2026-11-01T00:00:00.000Z", previsaoPagamento: "2026-11-05T00:00:00.000Z" }))
      .toEqual({ data: "2026-11-05T00:00:00.000Z", prevista: true });
    expect(dataDaColunaPagamento({ status: "PAGO_PARCIAL", dataVencimento: new Date("2026-11-01T00:00:00.000Z") }))
      .toEqual({ data: "2026-11-01T00:00:00.000Z", prevista: true });
    expect(dataDaColunaPagamento({ status: "CANCELADO", dataVencimento: "2026-11-01T00:00:00.000Z" })).toEqual({ data: null, prevista: false });
  });
});

describe("A pagar", () => {
  it("o saldo; 0 na paga; — (null) na cancelada", () => {
    expect(valorAPagar({ status: "PAGO_PARCIAL", saldoRestante: "40.5" })).toBe(40.5);
    expect(valorAPagar({ status: "PAGO_TOTAL", saldoRestante: 10 })).toBe(0);
    expect(valorAPagar({ status: "CANCELADO", saldoRestante: 100 })).toBeNull();
  });
});

describe("origem", () => {
  it("o valor de antes (RECORRENTE) vira repetição; desconhecida não filtra", () => {
    expect(origemPagarDaUrl("RECORRENTE")).toBe("REPETICAO");
    expect(origemPagarDaUrl("XYZ")).toBeNull();
    expect(condOrigemPagar("XYZ")).toBeNull();
    expect(condOrigemPagar("RECORRENTE")).toEqual({ recorrenciaId: { not: null } });
  });
  it("veículo pelos ids (sem FK); o manual tira os ids de veículo", () => {
    expect(condOrigemPagar("VEICULO", ["a", "b"])).toEqual({ id: { in: ["a", "b"] } });
    expect(JSON.stringify(condOrigemPagar("MANUAL", ["a"]))).toContain('"notIn":["a"]');
    expect(JSON.stringify(condOrigemPagar("MANUAL", []))).not.toContain("notIn");
    expect(origemPedeVeiculo("MANUAL")).toBe(true);
    expect(origemPedeVeiculo("NF")).toBe(false);
  });
});

describe("ordem", () => {
  it("lê a URL; sem ela (ou inválida), vencimento crescente", () => {
    expect(lerOrdemPagar({})).toEqual({ chave: "vencimento", dir: "asc" });
    expect(lerOrdemPagar({ ordem: "xx", dir: "desc" })).toEqual({ chave: "vencimento", dir: "desc" });
    expect(lerOrdemPagar({ ordem: "aPagar", dir: "desc" })).toEqual({ chave: "aPagar", dir: "desc" });
  });
  it("no banco: as vazias no fim e o desempate de sempre", () => {
    expect(ordemNoBancoPagar({ chave: "previsao", dir: "desc" })[0]).toEqual({ previsaoPagamento: { sort: "desc", nulls: "last" } });
    expect(ordemNoBancoPagar({ chave: "total", dir: "asc" }).slice(1)).toEqual([{ dataVencimento: "asc" }, { criadoEm: "desc" }, { id: "asc" }]);
  });
  it("na regra: situação (vencida há mais tempo primeiro) e as vazias no fim nos dois sentidos", () => {
    const agora = new Date("2026-11-15T15:00:00.000Z");
    const l = (id: string, status: string, venc: string | null, extra: object = {}) => ({ id, status, saldoRestante: 100, dataVencimento: venc, formaPagamento: null, ...extra });
    const linhas = [
      l("pago", "PAGO_TOTAL", "2026-11-01T00:00:00.000Z", { dataPagamento: "2026-11-02T00:00:00.000Z" }),
      l("venc1", "PENDENTE", "2026-11-10T00:00:00.000Z"),
      l("venc2", "PENDENTE", "2026-10-01T00:00:00.000Z"),
      l("hoje", "PENDENTE", "2026-11-15T00:00:00.000Z"),
      l("cancel", "CANCELADO", "2026-11-20T00:00:00.000Z"),
    ];
    expect(ordenarNaRegraPagar(linhas, { chave: "situacao", dir: "asc" }, agora).map((c) => c.id)).toEqual(["venc2", "venc1", "hoje", "pago", "cancel"]);
    expect(ordenarNaRegraPagar(linhas, { chave: "aPagar", dir: "desc" }, agora).map((c) => c.id).at(-1)).toBe("cancel");
    expect(ordenarNaRegraPagar(linhas, { chave: "aPagar", dir: "asc" }, agora).map((c) => c.id).at(-1)).toBe("cancel");
    expect(ordenarNaRegraPagar(linhas, { chave: "pagamento", dir: "asc" }, agora).map((c) => c.id)).toEqual(["venc2", "pago", "venc1", "hoje", "cancel"]);
  });
});

describe("preferência de antes do P6", () => {
  it("larguras (Valor vira Total) e as escondidas de agora, sem esconder o que ele deixou ligado", () => {
    expect(migrarPreferenciaPagar({ larguras: { valor: 130, fornecedor: 200 }, ocultas: ["situacao", "centro"] })).toEqual({
      larguras: { total: 130 },
      ocultas: expect.arrayContaining(["competencia", "forma", "conta", "obra", "previsao", "situacao", "centro"]),
    });
    const m = migrarPreferenciaPagar({ larguras: {}, ocultas: ["centro"] })!;
    expect(m.ocultas).not.toContain("numero");
    expect(m.ocultas).not.toContain("categoria");
  });
  it("sem nada para trazer, null", () => {
    expect(migrarPreferenciaPagar({ larguras: { fornecedor: 200 } })).toBeNull();
  });
});
