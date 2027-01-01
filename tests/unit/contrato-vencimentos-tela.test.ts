/**
 * Os vencimentos que o formulário do contrato mostra e o que a edição não muda (23/12, como no Conta Azul). Regras puras.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { primeiraCobrancaJaVencida, vencimentoFixoAntesDaGeracao, vencimentoParaEditar, vencimentosPrevistos } from "@/lib/contratos/vencimentos-tela";
import { campoTravadoMudou } from "@/lib/contratos/edicao";

const hoje = "2026-12-23";
const base = { inicio: "2026-12-23", fim: "2027-12-22", periodicidade: "MENSAL", diaFaturamento: 23 };

// O servidor roda em UTC e o navegador, no fuso da pessoa: as datas têm de ser as mesmas nos dois
describe.each(["UTC", "America/Sao_Paulo", "America/Manaus"])("vencimentos na tela: a conta da previsão (%s)", (fuso) => {
  const antes = process.env.TZ;
  beforeAll(() => { process.env.TZ = fuso; });
  afterAll(() => { if (antes === undefined) delete process.env.TZ; else process.env.TZ = antes; });
  it("início no dia 31: não pula fevereiro", () => {
    const v = vencimentosPrevistos({ ...base, inicio: "2027-01-31", fim: "2028-01-30", diaFaturamento: 31, diasAposVencimento: 0 }, { hoje, quantidade: 3 });
    expect(v).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("dias depois da geração", () => {
    expect(vencimentosPrevistos({ ...base, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 30 }, { hoje, quantidade: 3 })).toEqual(["2027-01-22", "2027-02-22", "2027-03-25"]);
  });
  it("vencer sempre no dia 31: o último dia nos meses curtos", () => {
    const v = vencimentosPrevistos({ ...base, inicio: "2027-01-05", diaFaturamento: 5, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 31 }, { hoje, quantidade: 3 });
    expect(v).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("bimestral anda de dois em dois meses; `aPartirDe` corta os que já passaram", () => {
    const c = { ...base, inicio: "2026-11-10", periodicidade: "BIMESTRAL", diaFaturamento: 10, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 20 };
    const todos = vencimentosPrevistos(c, { hoje, quantidade: 3 });
    expect(todos).toEqual(["2026-11-20", "2027-01-20", "2027-03-20"]);
    expect(vencimentosPrevistos(c, { hoje, quantidade: 2, aPartirDe: hoje })).toEqual(["2027-01-20", "2027-03-20"]);
  });
  it("sem a data de início: nada", () => {
    expect(vencimentosPrevistos({ ...base, inicio: "" }, { hoje })).toEqual([]);
  });
});

describe("o contrato que veio da planilha, só com o dia do vencimento", () => {
  const vazio = { diaFaturamento: null, tipoVencimento: null, diasAposVencimento: null, diaFixoMes: null, diaVencimento: 5 };
  it("abre como dia fixo do mês, e escolher a geração no dia 1 não muda o vencimento", () => {
    const f = vencimentoParaEditar(vazio);
    expect(f).toEqual({ tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 5, diasAposVencimento: undefined });
    const datas = (diaFaturamento: number | null) => vencimentosPrevistos({ ...base, inicio: "2025-01-01", diaVencimento: 5, ajusteFinsDeSemana: "MANTER", ...f, diaFaturamento }, { hoje: "2027-02-01", quantidade: 2, aPartirDe: "2027-02-01" });
    expect(datas(null)).toEqual(["2027-02-05", "2027-03-05"]);
    expect(datas(1)).toEqual(["2027-02-05", "2027-03-05"]);
  });
  it("quem já escolheu o vencimento abre com o que escolheu; geração no dia 1 sem prazo são 30 dias", () => {
    expect(vencimentoParaEditar({ ...vazio, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 10, diaFaturamento: 1 })).toEqual({ tipoVencimento: "DIAS_APOS_FATURAMENTO", diaFixoMes: undefined, diasAposVencimento: 10 });
    expect(vencimentoParaEditar({ ...vazio, diaFaturamento: 1 })).toEqual({ tipoVencimento: undefined, diaFixoMes: undefined, diasAposVencimento: 30 });
  });
  it("vencer no dia 5 com a geração no dia 25: a cobrança já sai vencida", () => {
    expect(vencimentoFixoAntesDaGeracao("DIA_FIXO_MES", 5, "25")).toBe(true);
    expect(vencimentoFixoAntesDaGeracao("DIA_FIXO_MES", 5, 1)).toBe(false);
    expect(vencimentoFixoAntesDaGeracao("DIAS_APOS_FATURAMENTO", 5, 25)).toBe(false);
  });
});

describe("a proposta avisa quando a 1ª cobrança do contrato já sai vencida, como o contrato direto", () => {
  const vencida = (inicio: string, diaFaturamento: number, diaFixoMes: number, dia = "2027-01-04") =>
    primeiraCobrancaJaVencida({ inicio, periodicidade: "MENSAL", diaFaturamento, tipoVencimento: "DIA_FIXO_MES", diaFixoMes }, { hoje: dia });
  it("vencer sempre no dia 10 e começar no dia 15: avisa; no dia 20, não", () => {
    expect(vencida("2027-01-15", 1, 10)).toBe(true);
    expect(vencida("2027-01-15", 1, 20)).toBe(false);
    expect(vencida("2027-01-15", 1, 15)).toBe(false);
  });
  it("o dia da geração depois do vencimento: avisa; o último dia do mês, não", () => {
    expect(vencida("2027-02-01", 25, 5)).toBe(true);
    expect(vencida("2027-02-01", 25, 31)).toBe(false);
  });
  it("sem a data de início, compara os dois dias", () => {
    expect(vencida("", 25, 5)).toBe(true);
    expect(vencida("", 1, 10)).toBe(false);
  });
});

describe("a edição não muda o cliente nem a data de início", () => {
  const antes = { clienteId: "c1", dataInicio: "2026-01-10" };
  it("igual: passa (a data com hora também)", () => {
    expect(campoTravadoMudou(antes, { clienteId: "c1", dataInicio: "2026-01-10" })).toBeNull();
    expect(campoTravadoMudou(antes, { clienteId: "c1", dataInicio: "2026-01-10T00:00:00.000Z" })).toBeNull();
  });
  it("diferente: o campo e o que fazer", () => {
    expect(campoTravadoMudou(antes, { clienteId: "c2", dataInicio: "2026-01-10" })).toEqual({ campo: "clienteId", erro: "O cliente do contrato não muda. Para outro cliente, clone o contrato e encerre este." });
    expect(campoTravadoMudou(antes, { clienteId: "c1", dataInicio: "2026-01-11" })).toEqual({ campo: "dataInicio", erro: "A data de início não muda. Para outra data, clone o contrato e encerre este." });
  });
});
