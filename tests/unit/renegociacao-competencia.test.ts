import { describe, expect, it } from "vitest";
import { avisoCompetenciaMantida, mudancasDeCompetencia, type CobrancaDaCadeia } from "@/lib/financeiro/renegociacao-competencia";
import { diaEmAberto, entraNoSaldo } from "@/lib/financeiro/extrato";
import { linhasDaReceita } from "@/lib/financeiro/competencia";

const cobranca = (id: string, valor: number, o: Partial<CobrancaDaCadeia> = {}): CobrancaDaCadeia =>
  ({ id, lancamentoId: null, status: "A_RECEBER", valor, valorRecebido: 0, renegociadaEmId: null, competenciaRenegociacao: null, ...o });
const renegociada = (id: string, valor: number, para: string, dia: string | null, o: Partial<CobrancaDaCadeia> = {}) =>
  cobranca(id, valor, { status: "RENEGOCIADO", renegociadaEmId: para, competenciaRenegociacao: dia, ...o });
const mudar = (rs: CobrancaDaCadeia[], novas: Record<string, CobrancaDaCadeia[]>) => Object.fromEntries(mudancasDeCompetencia(rs, new Map(Object.entries(novas))));

describe("competência da conta renegociada", () => {
  it("o saldo vai para a data da renegociação; o recebido fica", () => {
    expect(mudar([renegociada("a", 1000, "n", "2026-12-22", { valorRecebido: 400 })], { n: [cobranca("n", 650)] }))
      .toEqual({ a: { sai: 600, partes: [{ dia: "2026-12-22", valor: 600 }] } });
  });
  it("mês fechado e renegociação de antes da regra (sem data): nada muda", () => {
    expect(mudar([renegociada("a", 1000, "n", null)], { n: [cobranca("n", 1000)] })).toEqual({});
  });
  it("parcela renegociada: só ela sai do lançamento", () => {
    expect(mudar([renegociada("p2", 333.33, "n", "2026-12-22", { lancamentoId: "l" }), renegociada("p3", 333.34, "n", "2026-12-22", { lancamentoId: "l" })], { n: [cobranca("n", 666.67)] }))
      .toEqual({ l: { sai: 666.67, partes: [{ dia: "2026-12-22", valor: 666.67 }] } });
  });
  it("renegociada de novo: segue para a última data, na proporção das parcelas renegociadas, sem perder centavo", () => {
    // 100,00 em 3 parcelas de 40,00 (com juros): a 3ª recebeu 10,00 e o resto foi renegociado em janeiro
    const p3 = renegociada("n3", 40, "m", "2027-01-10", { lancamentoId: "n", valorRecebido: 10 });
    const r = mudar([renegociada("a", 100, "n", "2026-12-22"), p3], { n: [cobranca("n1", 40, { lancamentoId: "n" }), cobranca("n2", 40, { lancamentoId: "n" }), p3], m: [cobranca("m", 30)] });
    // 33,33 + 33,33 + (33,34 × 10 ÷ 40 = 8,34) = 75,00 em 22/12; 25,00 em 10/01
    expect(r).toEqual({ a: { sai: 100, partes: [{ dia: "2026-12-22", valor: 75 }, { dia: "2027-01-10", valor: 25 }] } });
  });
  it("a antiga renegociada de novo depois da regra: vai para a data nova", () => {
    const n = renegociada("n", 100, "m", "2026-12-22");
    expect(mudar([renegociada("a", 100, "n", null), n], { n: [n], m: [cobranca("m", 100)] })).toEqual({ a: { sai: 100, partes: [{ dia: "2026-12-22", valor: 100 }] } });
  });
  it("as linhas somam o valor do lançamento", () => {
    const c = { id: "a", numero: "CR-1", descricao: "Manutenção", valor: 1000, status: "RENEGOCIADO", dataCompetencia: "2026-10-10", criadoEm: "2026-10-10", nome: "Cliente" };
    const ls = linhasDaReceita(c as Parameters<typeof linhasDaReceita>[0], { sai: 600, partes: [{ dia: "2026-12-22", valor: 600 }] });
    expect(ls.map((l) => [l.id, l.dia, l.valor, l.contaId])).toEqual([["cr-a", "2026-10-10", 400, "a"], ["cr-a~RENEGOCIADA~2026-12-22", "2026-12-22", 600, "a"]]);
  });
  it("o aviso da tela é uma linha", () => {
    expect(avisoCompetenciaMantida([])).toBeNull();
    expect(avisoCompetenciaMantida([{ numero: "CR-1", mes: "2026-10" }, { numero: "CR-2", mes: "2026-10" }])).toBe("Mês 10/2026 já fechado: a competência original fica.");
    expect(avisoCompetenciaMantida([{ numero: "CR-1", mes: "2026-11" }, { numero: "CR-2", mes: "2026-10" }])).toBe("Meses já fechados (10/2026, 11/2026): a competência original fica.");
  });
});

describe("projeção pela data de previsão", () => {
  const caso = (vencimento: string, previsao: string | null) => { const l = diaEmAberto(vencimento, previsao, "2026-12-22"); return { ...l, conta: entraNoSaldo({ realizada: false, ...l }) }; };
  it("sem previsão, o vencimento; vencida não entra no saldo", () => {
    expect(caso("2026-12-28", null)).toEqual({ dia: "2026-12-28", situacao: "EM_ABERTO", conta: true });
    expect(caso("2026-12-10", null)).toEqual({ dia: "2026-12-10", situacao: "VENCIDO", conta: false });
  });
  it("com previsão, o dia previsto; a vencida prometida volta à projeção", () => {
    expect(caso("2026-12-28", "2027-01-08")).toEqual({ dia: "2027-01-08", situacao: "EM_ABERTO", vencimento: "2026-12-28", conta: true });
    expect(caso("2026-12-10", "2027-01-05")).toEqual({ dia: "2027-01-05", situacao: "EM_ABERTO", vencimento: "2026-12-10", conta: true });
  });
  it("previsão já passada: vencida se o vencimento passou; senão em aberto, fora do saldo de um dia que já foi", () => {
    expect(caso("2026-12-10", "2026-12-15")).toMatchObject({ dia: "2026-12-15", situacao: "VENCIDO", conta: false });
    expect(caso("2026-12-28", "2026-12-15")).toMatchObject({ dia: "2026-12-15", situacao: "EM_ABERTO", conta: false });
  });
});
