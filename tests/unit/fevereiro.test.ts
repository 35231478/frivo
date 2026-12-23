/**
 * FEVEREIRO DE 2027 (28 dias, começa na segunda, termina no domingo): os dias 28, 29, 30 e 31 no vencimento, na
 * recorrência, no reajuste e na fatura, e o feriado que cai no vencimento. 2028 (29 dias) vai junto.
 */
import { describe, expect, it } from "vitest";
import { ajustarDiaNaoUtil, competenciasDoContrato, vencimentoDaCompetencia, type CobrancaContrato } from "@/lib/financeiro/contrato-previsao";
import { ocorrenciasDaRegra, vencimentoDaOcorrenciaN } from "@/lib/financeiro/recorrencia";
import { dividirEmParcelas } from "@/lib/financeiro/parcelas";
import { gerarParcelas } from "@/lib/projetos/recebimento";
import { cicloDaFatura, faturaDoDia } from "@/lib/financeiro/fatura-cartao";
import { sugestaoReajuste, type ContratoReajuste } from "@/lib/contratos/reajuste";
import { mesesDaVigencia, fimSugerido } from "@/lib/contratos/renovacao";
import { ehDiaUtil } from "@/lib/dias-uteis";

const Z = (d: string) => new Date(`${d}T00:00:00Z`);
const chave = (d: Date) => d.toISOString().slice(0, 10);
const contrato = (x: Partial<CobrancaContrato> = {}): CobrancaContrato => ({
  numero: "CT-1", periodicidade: "MENSAL", dataInicio: Z("2026-01-31"), dataFim: null, valorMensal: 1000, diaFaturamento: 1, diaFixoMes: 31,
  diaVencimento: null, tipoVencimento: "DIA_FIXO_MES", diasAposVencimento: null, ajusteFinsDeSemana: "MANTER", ...x,
} as CobrancaContrato);

describe("vencimento do contrato nos dias 28 a 31", () => {
  it.each([[28, "2027-01-28", "2027-03-28"], [29, "2027-01-29", "2027-03-29"], [30, "2027-01-30", "2027-03-30"], [31, "2027-01-31", "2027-03-31"]])(
    "dia %i: cai em 28/02/2027 (29/02 em 2028, se couber) e volta ao dia em março", (dia, jan, mar) => {
      const c = contrato({ diaFixoMes: dia });
      const v = (a: number, m: number) => chave(vencimentoDaCompetencia(c, a, m));
      expect([v(2027, 1), v(2027, 2), v(2027, 3)]).toEqual([jan, "2027-02-28", mar]);
      expect(v(2028, 2)).toBe(dia === 28 ? "2028-02-28" : "2028-02-29");
    });

  it("28/02/2027 é domingo: adiantar leva à sexta, 26/02; postergar, à segunda, 01/03, sem mudar a competência", () => {
    expect(chave(vencimentoDaCompetencia(contrato({ ajusteFinsDeSemana: "ADIANTAR" }), 2027, 2))).toBe("2027-02-26");
    expect(chave(vencimentoDaCompetencia(contrato({ ajusteFinsDeSemana: "POSTERGAR" }), 2027, 2))).toBe("2027-03-01");
  });

  it("feriado nacional no vencimento: 21/04 (quarta), Sexta-feira Santa emendada no fim de semana e 07/09 (terça)", () => {
    const a = (d: string, modo: string) => chave(ajustarDiaNaoUtil(Z(d), modo));
    expect([a("2027-04-21", "ADIANTAR"), a("2027-04-21", "POSTERGAR"), a("2027-04-21", "MANTER")]).toEqual(["2027-04-20", "2027-04-22", "2027-04-21"]);
    expect([a("2027-03-26", "ADIANTAR"), a("2027-03-26", "POSTERGAR")]).toEqual(["2027-03-25", "2027-03-29"]);
    expect([a("2027-09-07", "ADIANTAR"), a("2027-09-07", "POSTERGAR")]).toEqual(["2027-09-06", "2027-09-08"]);
  });

  it("Carnaval (08 e 09/02/2027) não é feriado nacional: o vencimento não muda", () => {
    expect(["2027-02-08", "2027-02-09", "2027-02-10"].map(ehDiaUtil)).toEqual([true, true, true]);
  });

  it("a vigência que passa por fevereiro cobra cada mês uma vez", () => {
    const meses = (i: string, f: string) => competenciasDoContrato(Z(i), Z(f)).map((c) => c.mes);
    expect(meses("2026-12-31", "2027-04-30")).toEqual([12, 1, 2, 3]);
    expect(meses("2027-01-29", "2027-04-28")).toEqual([1, 2, 3]);
    for (const [i, f] of [["2026-12-31", "2027-04-30"], ["2027-01-29", "2027-04-28"], ["2026-03-01", "2027-02-28"], ["2027-02-28", "2028-02-28"], ["2027-03-01", "2028-02-29"]])
      expect(mesesDaVigencia(i, f), `${i} a ${f}`).toBe(competenciasDoContrato(Z(i), Z(f)).length);
    // renovar o contrato que acaba em 28/02 leva a 29/02/2028: mais 12 cobranças, sem dia descoberto
    expect(competenciasDoContrato(Z("2026-03-01"), Z(fimSugerido("2027-02-28"))).length).toBe(24);
  });
});

describe("recorrência e parcelas nos dias 28 a 31", () => {
  const regra = (dia: number, extra = {}) => ({ unidade: "MES", passo: 1, diaVencimento: dia, ajusteDiaNaoUtil: "MANTER", ocorrencias: 4,
    primeiroVencimento: `2027-01-${dia}`, competenciaInicial: `2027-01-${dia}`, ...extra }) as any;
  it.each([28, 29, 30, 31])("conta recorrente do dia %i: 28/02 e depois volta ao dia", (dia) => {
    expect(ocorrenciasDaRegra(regra(dia)).map((o) => o.vencimento)).toEqual([`2027-01-${dia}`, "2027-02-28", `2027-03-${dia}`, `2027-04-${Math.min(dia, 30)}`]);
  });
  it("criada em fevereiro para o dia 31: a 1ª em 28/02, as outras no 31", () => {
    const r = regra(31, { primeiroVencimento: "2027-02-28", competenciaInicial: "2027-02-28" });
    expect([1, 2, 3].map((n) => vencimentoDaOcorrenciaN(r, n))).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  it("parcelas da receita e da obra a partir de 31/01", () => {
    const esperado = ["2027-01-31", "2027-02-28", "2027-03-31"];
    expect(dividirEmParcelas(1000, 3, "2027-01-31").map((p) => p.vencimento)).toEqual(esperado);
    expect(gerarParcelas({ total: 1000, entradaTipo: null, entrada: null, dataEntrada: "2027-01-31", parcelas: 3, primeiroVencimento: "2027-01-31" }).map((p) => p.vencimento)).toEqual(esperado);
  });
});

describe("fatura do cartão em fevereiro", () => {
  it.each([28, 29, 30, 31])("fecha no dia %i: cada dia de janeiro a março cai em uma fatura só, dentro do ciclo dela", (diaFechamento) => {
    const cartao = { diaFechamento, diaVencimento: 10 };
    for (let t = Date.UTC(2027, 0, 1); t <= Date.UTC(2027, 2, 31); t += 86_400_000) {
      const dia = chave(new Date(t));
      const ciclo = cicloDaFatura(faturaDoDia(dia, cartao), cartao);
      expect(ciclo.inicio <= dia && dia <= ciclo.fim, `${dia} em ${ciclo.mes}`).toBe(true);
    }
    expect(cicloDaFatura("2027-03", cartao)).toMatchObject({ fechamento: "2027-02-28", vencimento: "2027-03-10" });
  });
  it("vence no dia 31: em fevereiro, 28/02", () => {
    expect(cicloDaFatura("2027-02", { diaFechamento: 20, diaVencimento: 31 }).vencimento).toBe("2027-02-28");
  });
});

describe("reajuste com aniversário em fevereiro", () => {
  const c = (dataInicio: string): ContratoReajuste => ({ status: "ATIVO", dataInicio: Z(dataInicio), valorMensal: 1000, reajusteAtivo: true,
    reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5, reajusteMesAniversario: null, reajusteNotificar: true, reajusteNotificarDias: 30 });
  it.each(["2026-02-28", "2024-02-29", "2026-02-01"])("início em %s: avisa em janeiro e chega em fevereiro/2027, nem antes nem em março", (inicio) => {
    const em = (mes: number, dia: number) => sugestaoReajuste(c(inicio), [2025, 2026], { ano: 2027, mes, dia });
    // O mês seguinte já aparece em Contratos (#1457): antes de janeiro, nada
    expect(sugestaoReajuste(c(inicio), [2025, 2026], { ano: 2026, mes: 12, dia: 31 })).toBeNull();
    expect(em(1, 1)).toMatchObject({ situacao: "EM_BREVE", aniversario: { ano: 2027, mes: 2 } });
    expect(em(1, 31)).toMatchObject({ situacao: "EM_BREVE", aniversario: { ano: 2027, mes: 2 } });
    for (const dia of [1, 2, 28]) expect(em(2, dia)).toMatchObject({ situacao: "PENDENTE", aniversario: { ano: 2027, mes: 2 }, valorNovo: 1050 });
  });
});
