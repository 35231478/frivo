import { describe, expect, it } from "vitest";
import { calcularCusto, calcularMargem, limitesDoMes, mesDeBrasilia, mesValido, ultimosMeses, type Preco } from "@/lib/custos/calculo";
import { ITENS, PRECOS, partesDosTokens, precosEmVigor } from "@/lib/custos/itens";
import { PRECOS_MODELO_IA } from "@/lib/ia/precos";
import { lerConfigDigitada, lerPreco, numeroDoTexto } from "@/lib/custos/servidor";
import { CUSTO_EDITAL, CUSTO_USO_IA, LIMITE_IA_TESTE_RECOMENDADO, PERFIS, custoDoLimite, custoDoTeste, simular } from "@/lib/custos/simulacao";

const usd = (valor: number | null, porUnidades = 1): Preco => ({ valor, moeda: "USD", porUnidades });
const brl = (valor: number | null, porUnidades = 1): Preco => ({ valor, moeda: "BRL", porUnidades });

describe("custos: a conta de uma empresa", () => {
  const precos = precosEmVigor([]);

  it("a IA sai dos tokens pelo preço do modelo e fica em dólar sem a cotação", () => {
    const r = calcularCusto([{ item: "ia", quantidade: 10, partes: partesDosTokens({ entrada: 1_000_000, saida: 100_000, cacheLeitura: 2_000_000, cacheEscrita: 200_000 }) }], precos, null);
    // 4 + 2 + 0,4 + 1 = 7,4 dólares
    expect(r.linhas[0]).toMatchObject({ item: "ia", reais: null, dolares: 7.4, falta: "cotacao" });
    expect(r).toMatchObject({ totalReais: 0, totalDolares: 7.4, parcial: true });
  });

  it("com a cotação, a IA entra no total em reais", () => {
    const r = calcularCusto([{ item: "ia", quantidade: 1, partes: partesDosTokens({ entrada: 1_000_000, saida: 0, cacheLeitura: 0, cacheEscrita: 0 }) }], precos, 5.5);
    expect(r.linhas[0]).toMatchObject({ reais: 22, dolares: 4 });
    expect(r).toMatchObject({ totalReais: 22, parcial: false });
  });

  it("item usado com preço a definir não vira zero: o total fica parcial", () => {
    const r = calcularCusto([
      { item: "notas", quantidade: 30, partes: [{ preco: "nota-enviada", quantidade: 30 }] },
      { item: "x", quantidade: 1, partes: [{ preco: "pago", quantidade: 2 }] },
    ], { "nota-enviada": brl(null), pago: brl(1.5) }, null);
    expect(r.linhas[0]).toMatchObject({ item: "notas", quantidade: 30, reais: null, falta: "preco" });
    expect(r).toMatchObject({ totalReais: 3, parcial: true });
  });

  it("item sem uso e sem preço não deixa o total parcial", () => {
    const r = calcularCusto([{ item: "notas", quantidade: 0, partes: [{ preco: "nota-enviada", quantidade: 0 }] }], { "nota-enviada": brl(null) }, 5);
    expect(r.parcial).toBe(false);
    expect(r.linhas[0]).toMatchObject({ reais: 0 });
  });

  it("serviço na conta da empresa e serviço grátis ficam fora da soma, sem deixar parcial", () => {
    const r = calcularCusto([
      { item: "whatsapp", quantidade: 500, fora: "empresa", partes: [] },
      { item: "transcricao", quantidade: null, fora: "gratis", partes: [] },
    ], precos, 5);
    expect(r.linhas.map((l) => l.fora)).toEqual(["empresa", "gratis"]);
    expect(r).toMatchObject({ totalReais: 0, parcial: false });
  });

  it("o preço por unidade respeita a unidade (GB, plano do banco dividido)", () => {
    const r = calcularCusto([
      { item: "armazenamento", quantidade: 2.5, partes: [{ preco: "gb", quantidade: 2.5 }] },
      { item: "banco", quantidade: 0.25, partes: [{ preco: "banco", quantidade: 0.25 }] },
    ], { gb: brl(0.2), banco: usd(100) }, 5);
    expect(r.linhas.map((l) => l.reais)).toEqual([0.5, 125]);
    expect(r.totalReais).toBe(125.5);
  });

  it("os valores de partida: só os tokens do modelo, com fonte; o resto a definir", () => {
    const comValor = PRECOS.filter((p) => p.padrao !== null);
    expect(comValor.map((p) => p.chave)).toEqual(["ia-entrada", "ia-saida", "ia-cache-leitura", "ia-cache-escrita"]);
    expect(comValor.every((p) => p.fontePadrao && p.moeda === "USD")).toBe(true);
    expect(precos["ia-saida"]).toEqual({ valor: PRECOS_MODELO_IA.saida, moeda: "USD", porUnidades: 1_000_000 });
    expect(PRECOS.filter((p) => p.padrao === null).every((p) => p.fontePadrao === null)).toBe(true);
  });

  it("o preço salvo pelo dono vale no lugar do de partida, inclusive vazio (a definir)", () => {
    const p = precosEmVigor([{ item: "ia-entrada", valor: null, moeda: "USD" }, { item: "nota-enviada", valor: 0.39, moeda: "BRL" }]);
    expect(p["ia-entrada"].valor).toBeNull();
    expect(p["nota-enviada"]).toEqual({ valor: 0.39, moeda: "BRL", porUnidades: 1 });
  });

  it("a lista de itens cobre o que foi pedido e explica o que fica fora", () => {
    expect(ITENS.map((i) => i.chave)).toEqual(["ia", "leitura", "transcricao", "edital", "armazenamento", "email-frivo", "email-empresa", "whatsapp", "notas", "notas-recebidas", "consultas", "banco"]);
    expect(ITENS.filter((i) => i.fora).every((i) => i.motivo && i.motivo.length < 110)).toBe(true);
  });
});

describe("custos: margem e aviso", () => {
  it("pagante: margem sobre a receita e aviso acima da parte escolhida", () => {
    expect(calcularMargem(697, 100, 697, 0.1)).toMatchObject({ margem: 597, aviso: true });
    expect(calcularMargem(697, 60, 697, 0.1)).toMatchObject({ margem: 637, aviso: false });
    expect(calcularMargem(697, 69.7, 697, 0.1).aviso).toBe(false);
  });

  it("no teste: sem receita, o aviso compara com o valor do plano", () => {
    const m = calcularMargem(0, 80, 697, 0.1);
    expect(m).toMatchObject({ receita: 0, margem: -80, margemPct: null, aviso: true });
    expect(m.partePct).toBeCloseTo(80 / 697);
  });

  it("isenta (sem base) ou aviso a definir: nunca avisa", () => {
    expect(calcularMargem(0, 500, null, 0.1).aviso).toBe(false);
    expect(calcularMargem(397, 500, 397, null).aviso).toBe(false);
  });

  it("preço a definir: a margem é parcial (um teto), nunca como se o item custasse zero", () => {
    expect(calcularMargem(697, 12.5, 697, 0.1, true)).toMatchObject({ margem: 684.5, parcial: true, aviso: false });
    expect(calcularMargem(697, 12.5, 697, 0.1).parcial).toBe(false);
    // O piso do custo já passa do aviso: avisa mesmo parcial
    expect(calcularMargem(697, 80, 697, 0.1, true)).toMatchObject({ parcial: true, aviso: true });
  });
});

describe("custos: meses de Brasília", () => {
  it("o mês vai da meia-noite de Brasília do dia 1 à do mês seguinte", () => {
    expect(limitesDoMes("2026-12")).toEqual({ de: new Date("2026-12-01T03:00:00Z"), ate: new Date("2027-01-01T03:00:00Z") });
    expect(limitesDoMes("2027-02").ate).toEqual(new Date("2027-03-01T03:00:00Z"));
  });

  it("o mês atual em Brasília e os seis últimos, virando o ano", () => {
    expect(mesDeBrasilia(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12");
    expect(ultimosMeses(new Date("2027-02-10T12:00:00Z"), 4)).toEqual(["2027-02", "2027-01", "2026-12", "2026-11"]);
    expect([mesValido("2026-12"), mesValido("2026-13"), mesValido("x"), mesValido(null)]).toEqual([true, false, false, false]);
  });
});

describe("custos: o que o dono digita", () => {
  it("número com vírgula, ponto de milhar ou vazio", () => {
    expect([numeroDoTexto("0,2"), numeroDoTexto("1.234,56"), numeroDoTexto("5.5"), numeroDoTexto(""), numeroDoTexto(null)]).toEqual([0.2, 1234.56, 5.5, null, null]);
    expect(numeroDoTexto("abc")).toBeNaN();
  });

  it("preço preenchido pede a fonte; vazio vale como a definir", () => {
    expect(lerPreco({ valor: "0,39", moeda: "BRL", fonte: "" })).toEqual({ ok: false, erros: { fonte: "Informe de onde veio o preço." } });
    expect(lerPreco({ valor: "", moeda: "USD", fonte: "" })).toEqual({ ok: true, valor: null, moeda: "USD", fonte: null });
    expect(lerPreco({ valor: "0,39", moeda: "BRL", fonte: "Contrato PlugNotas, dez/2026" })).toMatchObject({ ok: true, valor: 0.39 });
    expect(lerPreco({ valor: "-1", moeda: "XYZ" })).toMatchObject({ ok: false, erros: { valor: expect.any(String), moeda: expect.any(String) } });
  });

  it("cotação e aviso em %: guarda a parte (0 a 1)", () => {
    expect(lerConfigDigitada({ cotacaoDolar: "5,42", limitePct: "15" })).toEqual({ ok: true, cotacaoDolar: 5.42, limiteParte: 0.15 });
    expect(lerConfigDigitada({ cotacaoDolar: "", limitePct: "" })).toEqual({ ok: true, cotacaoDolar: null, limiteParte: null });
    expect(lerConfigDigitada({ cotacaoDolar: "0", limitePct: "150" })).toMatchObject({ ok: false, erros: { cotacaoDolar: expect.any(String), limitePct: expect.any(String) } });
  });
});

describe("custos: simulação de empresa pequena, média e grande", () => {
  const [pequena, media, grande] = PERFIS.map((p) => simular(p));

  it("a pequena (Essencial) não tem IA: o custo é armazenamento, notas e banco, a definir", () => {
    expect(pequena).toMatchObject({ usosIa: 0, iaUsd: { medio: 0, maximo: 0 }, notas: 60 });
    expect(pequena.gbMes).toBeCloseTo(0.21, 2);
  });

  it("média e grande (Completo): o resumo automático da OS é a maior parte do uso da IA", () => {
    expect(media).toMatchObject({ usosIa: 750, usosAutomaticos: 350, iaUsd: { medio: 9.675, maximo: 24.3 } });
    expect(grande).toMatchObject({ usosIa: 1650, usosAutomaticos: 700, iaUsd: { medio: 21.285, maximo: 53.46 } });
    // Mesmo no pior caso e com dólar a R$ 6, a IA da grande fica abaixo de 50% da mensalidade
    expect(grande.iaParte.max).toBeLessThan(0.5);
    expect(media.iaReais).toEqual({ min: 48.38, max: 145.8 });
  });

  it("a leitura de edital é item próprio: a grande com 4 editais por mês", () => {
    // Pelo preço do modelo (US$ 4 entrada, 20 saída por milhão): 80 páginas × 2.250 = 180 mil tokens + 6 mil de
    // resposta = US$ 0,84; o pior caso, 300 páginas × 3.000 = 900 mil + 20 mil = US$ 4,00
    expect(CUSTO_EDITAL).toEqual({ medio: 0.84, maximo: 4 });
    expect(pequena).toMatchObject({ editais: 0, editalUsd: { medio: 0, maximo: 0 } });
    expect(media).toMatchObject({ editais: 1, editalReais: { min: 4.2, max: 24 }, modeloReais: { min: 52.58, max: 169.8 } });
    expect(grande).toMatchObject({ editais: 4, editalUsd: { medio: 3.36, maximo: 16 }, editalReais: { min: 16.8, max: 96 } });
    // O edital não entra nos usos da Frivo IA nem no limite do teste
    expect(grande.usosIa).toBe(1650);
    // Frivo IA + editais da grande: R$ 123,23 a R$ 416,76 por mês, de 17,7% a 59,8% da mensalidade
    expect(grande.modeloReais).toEqual({ min: 123.23, max: 416.76 });
    expect(grande.modeloParte.min).toBeCloseTo(0.1768, 4);
    expect(grande.modeloParte.max).toBeCloseTo(0.5979, 4);
    // Um edital no pior caso custa o mesmo que 123 perguntas no pior caso
    expect(Math.round(CUSTO_EDITAL.maximo / CUSTO_USO_IA.maximo)).toBe(123);
  });

  it("o limite recomendado no teste custa pouco e cabe o chat de um mês da média", () => {
    const l = custoDoLimite(LIMITE_IA_TESTE_RECOMENDADO);
    expect(l).toMatchObject({ limite: 400, usdMedio: 5.16, usdPior: 12.96, medio: 25.8, pior: 77.76 });
    expect(l.parteMedia).toBeLessThan(0.04);
    expect(l.partePior).toBeLessThan(0.12);
    expect(LIMITE_IA_TESTE_RECOMENDADO).toBeGreaterThanOrEqual(PERFIS[1].perguntas + PERFIS[1].orcamentos);
    expect(CUSTO_USO_IA.maximo).toBeLessThanOrEqual(0.06);
    // O teste inteiro de uma empresa média: os 400 pedidos e os 350 resumos automáticos, que não contam no limite
    const t = custoDoTeste(LIMITE_IA_TESTE_RECOMENDADO, PERFIS[1].os);
    expect(t).toMatchObject({ usos: 750, medio: 48.38, pior: 145.8 });
    expect(t.partePior).toBeLessThan(0.21);
  });
});
