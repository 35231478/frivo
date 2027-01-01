/**
 * ENTRADA NO ORÇAMENTO (01/01) — regras puras: valor ou porcentagem, o saldo dividido, centavos que fecham, o total que
 * muda, as retenções na cobrança, as datas que passaram e o texto do cliente. Sem a marca, o plano antigo não muda.
 */
import { describe, expect, it } from "vitest";
import { somaParcelas, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import { entradaDoPlano, entradaNaCobranca, motivoDaEntrada, planoComEntrada, planoComOutraEntrada, planoDaCopia, planoNoDia, textoDaEntrada } from "@/lib/orcamentos/entrada";
import { lerPlano, motivoPlanoDaVenda, parcelasDoFormulario, planoComEntradaDoOrcamento, planoNaConta, planoNoTotal } from "@/lib/orcamentos/venda";
import { formaPagamentoDoDocumento, rotuloCondicaoPagamento } from "@/lib/orcamentos/condicao-pagamento";
import { copiaDoOrcamento } from "@/lib/orcamentos/copia";
import { orcamentoSchema } from "@/lib/validations";

const trinta = (total: number, parcelas = 3) =>
  planoComEntrada({ total, entrada: { tipo: "PERCENTUAL", valor: 30 }, vencimento: "2027-01-10", parcelas, primeiroDoSaldo: "2027-02-10" });
const fixa = (total: number, valor: number, parcelas = 3) =>
  planoComEntrada({ total, entrada: { tipo: "VALOR", valor }, vencimento: "2027-01-10", parcelas, primeiroDoSaldo: "2027-02-10" });
const limpo = (t: string | null) => t && t.replace(/\u00a0/g, " ");
const valores = (p: ParcelaPlano[]) => p.map((x) => x.valor);

describe("o plano com entrada", () => {
  it("30% de R$ 1.000,01 e o resto em 3: centavos fecham e as datas são mensais", () => {
    const p = trinta(1000.01);
    expect(valores(p)).toEqual([300, 233.35, 233.33, 233.33]);
    expect(somaParcelas(p)).toBe(1000.01);
    expect(p.map((x) => x.vencimento)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10", "2027-04-10"]);
    expect(motivoPlanoDaVenda(1000.01, p)).toBeNull();
  });
  it("fecha em qualquer total e quantidade", () => {
    for (let c = 101; c < 60_000; c += 877) for (const n of [1, 2, 3, 7, 12]) {
      expect(Math.round(somaParcelas(trinta(c / 100, n)) * 100)).toBe(c);
      expect(Math.round(somaParcelas(planoNoTotal(trinta(5000, n), c / 100)) * 100)).toBe(c);
    }
  });
  it("o que não vale é dito", () => {
    const m = (total: number, tipo: "VALOR" | "PERCENTUAL", valor: number, dia = "2027-01-10") => motivoDaEntrada(total, { tipo, valor }, dia);
    expect(m(1000, "PERCENTUAL", 30)).toBeNull();
    expect(m(1000, "PERCENTUAL", 0)).toBe("Informe o percentual da entrada.");
    expect(m(1000, "VALOR", 0)).toBe("Informe o valor da entrada.");
    expect(m(1000, "PERCENTUAL", 100)).toBe("A entrada precisa ser menor que 100%.");
    expect(m(1000, "VALOR", 1000)).toBe("A entrada precisa ser menor que o total.");
    expect(m(1000, "VALOR", 300, "")).toBe("Informe a data da entrada.");
    // Itens ainda sem preço: não há total para comparar
    expect(m(0, "VALOR", 300)).toBeNull();
  });
});

describe("o total muda", () => {
  it("a porcentagem é refeita; o valor fixo continua e o saldo absorve", () => {
    expect(valores(planoNoTotal(trinta(1000), 2000))).toEqual([600, 466.68, 466.66, 466.66]);
    expect(valores(planoNoTotal(fixa(1000, 300), 900))).toEqual([300, 200, 200, 200]);
  });
  it("a entrada não cabe mais: tudo na proporção, e a marca acompanha", () => {
    const p = planoNoTotal(fixa(1000, 400), 300);
    expect(somaParcelas(p)).toBe(300);
    expect(p[0]).toMatchObject({ valor: 120, entrada: { tipo: "VALOR", valor: 120 } });
  });
  it("trocar a entrada não mexe nas datas nem nas formas do saldo", () => {
    const p = trinta(1000).map((x, i) => (i === 2 ? { ...x, vencimento: "2027-03-25", forma: "PIX" as const } : x));
    const novo = planoComOutraEntrada(p, { tipo: "VALOR", valor: 400 }, "2027-01-15", 1000);
    expect(valores(novo)).toEqual([400, 200, 200, 200]);
    expect(novo[0].vencimento).toBe("2027-01-15");
    expect(novo[2]).toMatchObject({ vencimento: "2027-03-25", forma: "PIX" });
  });
});

describe("na cobrança", () => {
  it("a retenção de imposto sai do saldo; a entrada é a que o cliente leu", () => {
    expect(valores(entradaNaCobranca(trinta(1000), 890))).toEqual([300, 196.68, 196.66, 196.66]);
    expect(valores(planoNaConta(trinta(1000), 1000))).toEqual(valores(trinta(1000)));
  });
  it("só o que já passou vence no dia da aprovação", () => {
    expect(planoNoDia(trinta(1000), "2027-01-20").map((p) => p.vencimento)).toEqual(["2027-01-20", "2027-02-10", "2027-03-10", "2027-04-10"]);
    expect(planoNoDia(trinta(1000), "2027-01-10")).toEqual(trinta(1000));
  });
  it("na venda, as datas são as dela", () => {
    const o = { parcelasPlano: trinta(1000) };
    expect(planoComEntradaDoOrcamento(o, 1000, "2027-01-20")![0].vencimento).toBe("2027-01-20");
    expect(planoComEntradaDoOrcamento({ ...o, dataVenda: new Date() }, 1000, "2027-01-20")![0].vencimento).toBe("2027-01-10");
  });
});

describe("o orçamento antigo não muda", () => {
  const antigo = [{ vencimento: "2027-01-10", valor: 600 }, { vencimento: "2027-02-10", valor: 400 }];
  it("sem a marca: nada de entrada, e a proporção de sempre", () => {
    expect(entradaDoPlano(lerPlano(antigo))).toBeNull();
    expect(planoComEntradaDoOrcamento({ parcelasPlano: antigo }, 1000, "2027-06-01")).toBeNull();
    expect(valores(planoNoTotal(antigo, 500))).toEqual([300, 200]);
    expect(parcelasDoFormulario({ parcelas: 2, parcelasPlano: antigo })).toBe(2);
    expect(rotuloCondicaoPagamento("COMUM", 2, antigo)).toBe("2 parcelas mensais");
    expect(formaPagamentoDoDocumento("Boleto à vista", 2, antigo)).toBe("Boleto em 2 parcelas mensais");
  });
  it("a marca só vale na primeira linha e com número certo", () => {
    expect(lerPlano([antigo[0], { ...antigo[1], entrada: { tipo: "VALOR", valor: 1 } }])![1]).not.toHaveProperty("entrada");
    for (const entrada of [{ tipo: "PERCENTUAL", valor: 100 }, { tipo: "VALOR", valor: 0 }, { tipo: "OUTRO", valor: 10 }, "30%"])
      expect(lerPlano([{ ...antigo[0], entrada }, antigo[1]])![0]).not.toHaveProperty("entrada");
    expect(lerPlano([{ ...antigo[0], entrada: { tipo: "VALOR", valor: 600 } }])![0]).not.toHaveProperty("entrada");
  });
});

describe("o que se lê", () => {
  it("a condição diz a entrada e as parcelas do saldo", () => {
    expect(limpo(textoDaEntrada(trinta(1000)))).toBe("Entrada de R$ 300,00 (30%) + 3 parcelas");
    expect(limpo(textoDaEntrada(fixa(1000, 250, 1)))).toBe("Entrada de R$ 250,00 + 1 parcela");
    expect(limpo(rotuloCondicaoPagamento("COMUM", 4, trinta(1000)))).toBe("Entrada de R$ 300,00 (30%) + 3 parcelas");
    expect(parcelasDoFormulario({ parcelas: 4, parcelasPlano: trinta(1000) })).toBe(3);
  });
  it("a forma do documento não contradiz as datas do plano", () => {
    const f = (t: string | null) => limpo(formaPagamentoDoDocumento(t, 4, trinta(1000)));
    expect(f("Parcelado no boleto em 3x")).toBe("Boleto · Entrada de R$ 300,00 (30%) + 3 parcelas");
    for (const t of ["Entrada + saldo na entrega/conclusão", "À vista", "30/60/90 dias", null]) expect(f(t)).toBe("Entrada de R$ 300,00 (30%) + 3 parcelas");
  });
  it("o texto livre que combina outro pagamento não vai junto com a entrada: dele só sobra o meio", () => {
    const f = (t: string) => limpo(formaPagamentoDoDocumento(t, 4, trinta(1000)));
    const so = "Entrada de R$ 300,00 (30%) + 3 parcelas";
    expect(f("40% na aprovação e 60% em 30 dias")).toBe(so);
    expect(f("Metade agora e metade no fim")).toBe(so);
    expect(f("PIX: 50% na aprovação e 50% na entrega")).toBe(`PIX · ${so}`);
    expect(f("Cheque nominal")).toBe(`Cheque nominal · ${so}`);
    // Sem entrada, o texto do orçamento antigo continua inteiro
    expect(formaPagamentoDoDocumento("40% na aprovação e 60% em 30 dias", 1)).toBe("40% na aprovação e 60% em 30 dias");
    expect(formaPagamentoDoDocumento("Entrada + saldo na entrega/conclusão", 1)).toBe("Entrada + saldo na entrega/conclusão");
  });
  it("clonar leva a entrada, com as datas contadas do dia da cópia", () => {
    expect(planoDaCopia(trinta(1000), "2027-01-10", "2027-03-01")!.map((p) => p.vencimento)).toEqual(["2027-03-01", "2027-04-01", "2027-04-29", "2027-05-30"]);
    const original = { nome: "x", clienteId: "c", issAliquota: 0, servicos: [], produtos: [], ordensServicoIds: [], dataOrcamento: "2027-01-10" };
    const copiar = (parcelasPlano: unknown) => copiaDoOrcamento({ ...original, parcelasPlano }, { responsaveisTecnicos: [], hoje: "2027-03-01" }).parcelasPlano;
    expect(copiar(trinta(1000))).toHaveLength(4);
    expect(copiar([{ vencimento: "2027-01-10", valor: 600 }, { vencimento: "2027-02-10", valor: 400 }])).toBeNull();
  });
  it("o servidor recusa a entrada que não faz sentido", () => {
    const plano = (entrada: unknown) => orcamentoSchema.safeParse({
      nome: "x", clienteId: "c1", tipo: "COMUM", servicos: [], produtos: [], ordensServicoIds: [],
      parcelasPlano: [{ vencimento: "2027-01-10", valor: 300, entrada }, { vencimento: "2027-02-10", valor: 700 }],
    });
    const erros = (entrada: unknown) => plano(entrada).error?.issues.filter((i) => i.path[0] === "parcelasPlano").length ?? 0;
    expect(erros({ tipo: "PERCENTUAL", valor: 30 })).toBe(0);
    expect(erros(null)).toBe(0);
    expect(erros({ tipo: "PERCENTUAL", valor: 120 })).toBe(1);
    expect(erros({ tipo: "VALOR", valor: -1 })).toBe(1);
  });
});
