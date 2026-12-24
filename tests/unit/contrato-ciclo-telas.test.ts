/**
 * O ciclo do contrato nas telas (24/12): o que o formulário novo promete é o que o sistema cria, e o contrato que acabou
 * não promete reajuste. Dados fictícios.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProximoReajuste } from "@/components/contratos/historico-contrato";
import { vencimentosPrevistos } from "@/lib/contratos/vencimentos-tela";

const texto = (h: string) => h.replace(/<[^>]+>/g, "").replace(/\u00a0|&nbsp;/g, " ");
const tela = (status: string, decididos: number[] = [], podeDecidir = false) => renderToStaticMarkup(createElement(ProximoReajuste, {
  c: { status, dataInicio: "2025-12-01", valorMensal: 1000, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 10, reajusteMesAniversario: null }, decididos, podeDecidir,
}));

describe("próximo reajuste", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-24T15:00:00.000Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("início há 12 meses e aniversário sem decisão: pendente, também antes de salvar (sem link para sair do formulário)", () => {
    const h = tela("ATIVO");
    expect(texto(h)).toBe("Aniversário de dez/2026: R$ 1.000,00 → R$ 1.100,00. Decidir em Contratos › Reajustes");
    expect(h).not.toContain("<a");
    expect(tela("ATIVO", [], true)).toContain('href="/contratos/reajustes"');
  });
  it("já decidido neste ano: o do ano que vem", () => {
    expect(texto(tela("ATIVO", [2026]))).toBe("Próximo reajuste: dez/2027 · R$ 1.000,00 → R$ 1.100,00");
  });
  it.each(["ENCERRADO", "CANCELADO"])("contrato %s: nenhum reajuste à frente", (s) => {
    expect(tela(s)).toBe("");
    expect(tela(s, [2026])).toBe("");
  });
});

describe("vencimentos do contrato novo com início no passado: só o que vira cobrança", () => {
  const c = { inicio: "2025-12-01", fim: "2027-01-31", periodicidade: "MENSAL", diaFaturamento: 1, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 30 };
  const hoje = "2026-12-24";
  it("os meses já passados não aparecem; o mês atual entra", () => {
    expect(vencimentosPrevistos(c, { hoje, quantidade: 4, doMesAtual: true })).toEqual(["2026-12-31", "2027-01-31"]);
  });
  it("o mês atual entra mesmo com o vencimento já passado (a previsão nasce e fica em aberto)", () => {
    expect(vencimentosPrevistos({ ...c, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 5 }, { hoje, quantidade: 4, doMesAtual: true })).toEqual(["2026-12-05", "2027-01-05"]);
  });
  it("vigência toda no passado: nenhum; início à frente: igual a antes", () => {
    expect(vencimentosPrevistos({ ...c, fim: "2026-11-30" }, { hoje, doMesAtual: true })).toEqual([]);
    const futuro = { ...c, inicio: "2027-02-01", fim: "2028-01-31" };
    expect(vencimentosPrevistos(futuro, { hoje, doMesAtual: true })).toEqual(vencimentosPrevistos(futuro, { hoje }));
  });
});
