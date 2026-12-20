/**
 * VF-23 (varredura do financeiro): um valor de enum que não existe na URL (link antigo, digitado à mão) derrubava a tela
 * ("Algo deu errado") e o Exportar (500), porque ia cru para o Prisma. Agora o filtro ignora o valor desconhecido.
 */
import { describe, expect, it } from "vitest";
import { FormaPagamento, Prioridade, StatusContaPagar, StatusMedicaoFin, StatusOS, TipoMedicao, TipoOrcamento } from "@prisma/client";
import {
  ENUMS_DA_URL, doEnum, listaDoEnum, numeroDaUrl, whereContasPagar, whereContasReceber, whereContratos, whereMedicoes,
  whereOrcamentos, whereOrdens,
} from "@/lib/listas/filtros";
import { whereOrigemOs } from "@/lib/solicitacoes";

const E = "empresa-1";

describe("VF-23: valores de enum da URL", () => {
  it("cada lista é igual ao enum do schema", () => {
    const ordenar = (v: readonly string[]) => [...v].sort();
    expect(ordenar(ENUMS_DA_URL.statusOs)).toEqual(ordenar(Object.values(StatusOS)));
    expect(ordenar(ENUMS_DA_URL.prioridade)).toEqual(ordenar(Object.values(Prioridade)));
    expect(ordenar(ENUMS_DA_URL.tipoOrcamento)).toEqual(ordenar(Object.values(TipoOrcamento)));
    expect(ordenar(ENUMS_DA_URL.formaPagamento)).toEqual(ordenar(Object.values(FormaPagamento)));
    expect(ordenar(ENUMS_DA_URL.statusContaPagar)).toEqual(ordenar(Object.values(StatusContaPagar)));
    expect(ordenar(ENUMS_DA_URL.tipoMedicao)).toEqual(ordenar(Object.values(TipoMedicao)));
    expect(ordenar(ENUMS_DA_URL.statusMedicao)).toEqual(ordenar(Object.values(StatusMedicaoFin)));
  });

  it("doEnum e listaDoEnum só deixam passar o que existe", () => {
    expect(doEnum("PIX", ENUMS_DA_URL.formaPagamento)).toBe("PIX");
    expect(doEnum("NADA", ENUMS_DA_URL.formaPagamento)).toBeUndefined();
    expect(doEnum(undefined, ENUMS_DA_URL.formaPagamento)).toBeUndefined();
    expect(listaDoEnum("ABERTA,NADA,CONCLUIDA", ENUMS_DA_URL.statusOs)).toEqual(["ABERTA", "CONCLUIDA"]);
    expect(listaDoEnum("", ENUMS_DA_URL.statusOs)).toEqual([]);
  });

  it("Contas a pagar: situação e forma desconhecidas valem como sem filtro", () => {
    const ruim = whereContasPagar(E, { status: "NADA", forma: "NADA" });
    expect(ruim).toEqual(whereContasPagar(E, {}));
    expect(ruim.status).toEqual({ not: "CANCELADO" });
    const bom = whereContasPagar(E, { status: "PAGO_TOTAL", forma: "PIX" });
    expect(bom.status).toBe("PAGO_TOTAL");
    expect(bom.formaPagamento).toBe("PIX");
  });

  it("Contas a receber: forma desconhecida vale como sem filtro", () => {
    expect(whereContasReceber(E, { forma: "NADA" })).toEqual(whereContasReceber(E, {}));
    expect(whereContasReceber(E, { forma: "BOLETO" }).formaPagamento).toBe("BOLETO");
  });

  it("Faturas: situação e tipo desconhecidos valem como sem filtro", () => {
    expect(whereMedicoes(E, { status: "NADA", tipo: "NADA" })).toEqual(whereMedicoes(E, {}));
    const bom = whereMedicoes(E, { status: "PAGO", tipo: "ADICIONAL" });
    expect(bom.status).toBe("PAGO");
    expect(bom.tipo).toBe("ADICIONAL");
  });

  it("Orçamentos: tipo desconhecido vale como sem filtro", () => {
    const agora = new Date("2026-12-20T12:00:00Z");
    expect(whereOrcamentos(E, { tipo: "NADA" }, agora)).toEqual(whereOrcamentos(E, {}, agora));
    expect(whereOrcamentos(E, { tipo: "COMUM" }, agora).tipo).toBe("COMUM");
  });

  it("OS: situação e prioridade desconhecidas saem da lista; origem desconhecida não acha nada", () => {
    const agora = new Date("2026-12-20T12:00:00Z");
    expect(whereOrdens(E, { status: "NADA", prioridade: "NADA" }, agora)).toEqual(whereOrdens(E, {}, agora));
    const misto = whereOrdens(E, { status: "ABERTA,NADA", prioridade: "ALTA,NADA" }, agora);
    expect(misto.status).toEqual({ in: ["ABERTA"] });
    expect(misto.prioridade).toEqual({ in: ["ALTA"] });
    expect(whereOrigemOs("NADA")).toEqual({ in: [] });
    expect(whereOrdens(E, { origem: "NADA" }, agora).origem).toEqual({ in: [] });
  });

  it("valor mínimo e máximo que não é número vale como sem filtro", () => {
    expect(numeroDaUrl("150.5")).toBe(150.5);
    expect(numeroDaUrl("0")).toBe(0);
    for (const ruim of ["abc", "", undefined, "Infinity"]) expect(numeroDaUrl(ruim)).toBeUndefined();
    const agora = new Date("2026-12-20T12:00:00Z");
    expect(whereContasReceber(E, { valorMin: "abc", valorMax: "abc" }, agora)).toEqual(whereContasReceber(E, {}, agora));
    expect(whereContasReceber(E, { valorMin: "10", valorMax: "20" }, agora).valor).toEqual({ gte: 10, lte: 20 });
    expect(whereContratos(E, { valorMin: "abc", valorMax: "abc" }, agora)).toEqual(whereContratos(E, {}, agora));
    expect(whereContratos(E, { valorMin: "100" }, agora).valorMensal).toEqual({ gte: 100 });
    expect(whereContasPagar(E, { valorMin: "abc" })).toEqual(whereContasPagar(E, {}));
  });
});
