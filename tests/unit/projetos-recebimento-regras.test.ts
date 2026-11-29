/**
 * Projetos / obras (O-4, PR A) — as regras puras do plano de recebimento e da forma de faturamento
 * (lib/projetos/recebimento.ts). Contas feitas à mão nos comentários. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  aReceberPelasMedicoes, avisoDoPlano, documentosDaCobranca, fracaoMateriais, gerarParcelas, planoMede, planoSchema, somarMeses, TIPOS_DO_PLANO,
} from "@/lib/projetos/recebimento";

const sp = (s: string | null) => (s ?? "").replace(/ /g, " ");
const SERVICO = { faturamento: "SERVICO" as const, divisaoTipo: null, divisaoMateriais: null };
const pct = (p: number) => ({ faturamento: "SEPARADO" as const, divisaoTipo: "PERCENTUAL" as const, divisaoMateriais: p });
const valor = (v: number) => ({ faturamento: "SEPARADO" as const, divisaoTipo: "VALOR" as const, divisaoMateriais: v });
const soma = (l: { valor: number }[]) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100;

describe("o plano", () => {
  it("as linhas que cada plano aceita; só Por medição e Misto medem", () => {
    expect(TIPOS_DO_PLANO).toEqual({ MEDICAO: [], ENTRADA_PARCELAS: ["ENTRADA", "PARCELA"], ENTREGA: ["ENTREGA"], MISTO: ["ENTRADA"] });
    expect(["MEDICAO", "ENTRADA_PARCELAS", "ENTREGA", "MISTO", null].map(planoMede)).toEqual([true, false, false, true, false]);
  });
  it("erro no campo: plano, tipo que o plano não aceita, vencimento, valor, divisão", () => {
    const r = planoSchema.safeParse({ plano: "MISTO", faturamento: "SEPARADO", divisaoTipo: "PERCENTUAL", divisaoMateriais: "100", linhas: [
      { tipo: "PARCELA", vencimento: "2027-01-10", valor: "1.000,00" }, { tipo: "ENTRADA", vencimento: "", valor: "0" },
    ] });
    expect(Object.fromEntries(r.error!.issues.map((i) => [i.path.join("."), i.message]))).toEqual({
      "linhas.0.tipo": "Misto (entrada + medições) não tem parcela.", "linhas.1.vencimento": "Informe o vencimento.", "linhas.1.valor": "Informe um valor maior que zero.",
      divisaoMateriais: "O percentual precisa ficar abaixo de 100%.",
    });
    expect(planoSchema.safeParse({ plano: "", linhas: [] }).error!.issues[0]).toMatchObject({ path: ["plano"], message: "Escolha o plano de recebimento." });
    expect(planoSchema.safeParse({ plano: "ENTREGA", linhas: [] }).error!.issues[0].message).toBe("Inclua ao menos uma linha.");
    expect(planoSchema.safeParse({ plano: "MEDICAO", faturamento: "SEPARADO", linhas: [] }).error!.issues.map((i) => i.path.join("."))).toEqual(["divisaoTipo", "divisaoMateriais"]);
    // O valor pt-BR vira número com 2 casas
    expect(planoSchema.parse({ plano: "ENTREGA", linhas: [{ tipo: "ENTREGA", vencimento: "2027-03-30", valor: "486.500,00" }] }).linhas[0].valor).toBe(486500);
  });
  it("o aviso do total contra o valor fechado (só avisa); Misto: o que fica para as medições", () => {
    expect(avisoDoPlano("ENTRADA_PARCELAS", 486500, 486500)).toBeNull();
    expect(sp(avisoDoPlano("ENTRADA_PARCELAS", 480000, 486500))).toBe("O plano soma R$ 480.000,00: R$ 6.500,00 abaixo do valor fechado.");
    expect(sp(avisoDoPlano("ENTREGA", 490000, 486500))).toBe("O plano soma R$ 490.000,00: R$ 3.500,00 acima do valor fechado.");
    expect(sp(avisoDoPlano("MISTO", 500000, 486500))).toBe("A entrada (R$ 500.000,00) passa do valor fechado (R$ 486.500,00).");
    expect(avisoDoPlano("MISTO", 145950, 486500)).toBeNull();
    expect(avisoDoPlano("ENTRADA_PARCELAS", 1, null)).toBeNull();
    // 486.500,00 − 145.950,00 (30% de entrada) = 340.550,00 pelas medições
    expect(aReceberPelasMedicoes(486500, 145950)).toBe(340550);
    expect(aReceberPelasMedicoes(null, 1)).toBeNull();
  });
});

describe("a forma de faturamento: os dois documentos somam exatamente a cobrança", () => {
  it("tudo como serviço: um documento só", () => {
    expect(documentosDaCobranca(1000.005, SERVICO, 486500)).toEqual([{ documento: null, valor: 1000.01 }]);
  });
  it("percentual: materiais arredondado ao centavo; o centavo que sobra fica no serviço", () => {
    // 1.000,01 × 33,33% = 333,303333 → 333,30; serviço = 1.000,01 − 333,30 = 666,71
    expect(documentosDaCobranca(1000.01, pct(33.33), null)).toEqual([{ documento: "MATERIAIS", valor: 333.3 }, { documento: "SERVICO", valor: 666.71 }]);
    // 145.950,00 × 62% = 90.489,00; serviço 55.461,00
    expect(documentosDaCobranca(145950, pct(62), 486500)).toEqual([{ documento: "MATERIAIS", valor: 90489 }, { documento: "SERVICO", valor: 55461 }]);
    for (const v of [0.01, 0.03, 99.99, 1234.57, 486500]) for (const p of [0.5, 33.33, 50, 66.67, 99.5]) expect(soma(documentosDaCobranca(v, pct(p), null)), `${v} ${p}`).toBe(v);
  });
  it("valor: a fração é o valor de materiais ÷ o valor fechado da obra", () => {
    // 301.630,00 ÷ 486.500,00 = 62%; numa parcela de 97.300,00: materiais 60.326,00 e serviço 36.974,00
    expect(fracaoMateriais(valor(301630), 486500)).toBeCloseTo(0.62, 10);
    expect(documentosDaCobranca(97300, valor(301630), 486500)).toEqual([{ documento: "MATERIAIS", valor: 60326 }, { documento: "SERVICO", valor: 36974 }]);
    // Sem valor fechado não há como dividir por valor: tudo vai para o serviço
    expect(documentosDaCobranca(100, valor(50), null)).toEqual([{ documento: "SERVICO", valor: 100 }]);
  });
  it("a parte zerada não vira documento", () => {
    expect(documentosDaCobranca(0.01, pct(10), null)).toEqual([{ documento: "SERVICO", valor: 0.01 }]);
  });
});

describe("gerar a entrada e as parcelas", () => {
  it("30% de entrada e 3 parcelas mensais: o centavo que sobra fica na última; a soma é o total", () => {
    // 100.000,00 × 30% = 30.000,00; resto 70.000,00 ÷ 3 = 23.333,33 (+ 0,01 na última = 23.333,34)
    const l = gerarParcelas({ total: 100000, entradaTipo: "PERCENTUAL", entrada: 30, dataEntrada: "2026-12-05", parcelas: 3, primeiroVencimento: "2027-01-31" });
    expect(l).toEqual([
      { tipo: "ENTRADA", vencimento: "2026-12-05", valor: 30000 },
      { tipo: "PARCELA", vencimento: "2027-01-31", valor: 23333.33 },
      { tipo: "PARCELA", vencimento: "2027-02-28", valor: 23333.33 }, // 31/01 + 1 mês = 28/02
      { tipo: "PARCELA", vencimento: "2027-03-31", valor: 23333.34 },
    ]);
    expect(soma(l)).toBe(100000);
  });
  it("entrada em valor, sem entrada, sem parcelas; a soma sempre fecha", () => {
    expect(gerarParcelas({ total: 486500, entradaTipo: "VALOR", entrada: 100000, dataEntrada: "2026-12-01", parcelas: 7, primeiroVencimento: "2027-01-10" }).map((x) => x.valor))
      .toEqual([100000, 55214.28, 55214.28, 55214.28, 55214.28, 55214.28, 55214.28, 55214.32]); // 386.500 ÷ 7 = 55.214,2857
    expect(gerarParcelas({ total: 1000, entradaTipo: null, entrada: null, dataEntrada: "2026-12-01", parcelas: 3, primeiroVencimento: "2026-12-10" }).map((x) => x.valor)).toEqual([333.33, 333.33, 333.34]);
    expect(gerarParcelas({ total: 1000, entradaTipo: "PERCENTUAL", entrada: 20, dataEntrada: "2026-12-01", parcelas: 0, primeiroVencimento: "2026-12-10" })).toEqual([{ tipo: "ENTRADA", vencimento: "2026-12-01", valor: 200 }]);
    for (const total of [0.05, 99.99, 12345.67, 486500]) for (const n of [1, 3, 7, 12]) {
      expect(soma(gerarParcelas({ total, entradaTipo: "PERCENTUAL", entrada: 15, dataEntrada: "2026-12-01", parcelas: n, primeiroVencimento: "2027-01-15" })), `${total} ${n}`).toBe(total);
    }
  });
  it("somar meses: o dia que não existe vira o último do mês; vira o ano", () => {
    expect([somarMeses("2027-01-31", 1), somarMeses("2028-01-31", 1), somarMeses("2026-11-15", 2), somarMeses("2026-08-31", 1)]).toEqual(["2027-02-28", "2028-02-29", "2027-01-15", "2026-09-30"]);
  });
});
