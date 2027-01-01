/** Frivo IA, "Orçamento pela conversa": a entrada dita na frase, e o que ela vira no cartão e no Confirmar. Puro. */
import { describe, expect, it } from "vitest";
import { entradaDaFala, semEntrada } from "@/lib/ia/entrada-da-fala";
import { acaoSemPedido, falaPede } from "@/lib/ia/falhas";
import { faltasDaEntrada, orcarValido, planoDoCartao } from "@/lib/ia/orcar";

const HOJE = "2026-12-15";
const pede = (f: string) => falaPede("preparar_orcamento", f);
const ler = (...falas: string[]) => entradaDaFala(falas, HOJE, pede);
const O = "orçamento pra padaria de 2 instalações de split de 12 mil";
/** "30% · 2026-12-15 · 3x de 2027-01-14" */
const curta = (...falas: string[]) => {
  const { entrada: e, avisos } = ler(...falas);
  return [e ? `${e.tipo === "PERCENTUAL" ? `${e.valor}%` : `R$ ${e.valor}`} ${e.vencimento} ${e.parcelas}x ${e.primeiro}` : "sem entrada", ...avisos].join(" | ");
};

describe("a entrada dita na frase", () => {
  const JAN = "2027-01-14";
  it.each([
    [`${O}, 30% de entrada e o resto em 3 vezes`, `30% ${HOJE} 3x ${JAN}`],
    [`${O} com 30% de entrada e o resto em 3x`, `30% ${HOJE} 3x ${JAN}`],
    [`${O}, trinta por cento de entrada e o restante em três vezes`, `30% ${HOJE} 3x ${JAN}`],
    [`${O}, entrada de 30% + 3x`, `30% ${HOJE} 3x ${JAN}`],
    [`${O}, entrada 30% e mais 3 parcelas`, `30% ${HOJE} 3x ${JAN}`],
    [`${O}, entrada de 12,5% e saldo em 2 vezes`, `12.5% ${HOJE} 2x ${JAN}`],
    [`${O} em 3x com entrada de 30%`, `30% ${HOJE} 3x ${JAN}`],
    [`${O}, sinal de R$ 500 e o saldo em 30 dias`, `R$ 500 ${HOJE} 1x ${JAN}`],
    [`${O}, R$ 1.500,50 de entrada e 4 parcelas`, `R$ 1500.5 ${HOJE} 4x ${JAN}`],
    [`${O}, entrada de R$ 300,05 e 3 parcelas`, `R$ 300.05 ${HOJE} 3x ${JAN}`],
    [`${O}, 2 mil de entrada e o resto em 5 vezes`, `R$ 2000 ${HOJE} 5x ${JAN}`],
    [`${O}, entrada de 500 reais e o resto em 2x`, `R$ 500 ${HOJE} 2x ${JAN}`],
    [`${O}, metade de entrada e o resto em 30 dias`, `50% ${HOJE} 1x ${JAN}`],
    [`${O}, entrada de 20%, resto 30/60/90`, `20% ${HOJE} 3x ${JAN}`],
    [`${O}, entrada de 40% dia 20 e o resto em 2 vezes`, `40% 2026-12-20 2x 2027-01-19`],
    [`${O}, entrada de 40% dia 10 e o resto em 2 vezes`, `40% 2027-01-10 2x 2027-02-09`],
    [`${O}, entrada de 40% em 5 dias e saldo em 2 vezes com a primeira dia 10/02`, `40% 2026-12-20 2x 2027-02-10`],
    [`${O}, 40% na aprovação e o resto em 2x`, `40% ${HOJE} 2x ${JAN}`],
    [`${O}, 30% de entrada`, `30% ${HOJE} 1x ${JAN}`],
  ])("%s", (fala, certo) => expect(curta(fala)).toBe(certo));

  it.each([
    [`${O}, 50% de entrada e 50% na entrega`, `50% ${HOJE} 1x ${JAN} | Saldo na entrega: confira o vencimento.`],
    [`${O}, com entrada e o resto em 3 vezes`, "sem entrada | Entrada sem valor na frase. Informe no cartão."],
    [`${O}, entrada de 30% ou entrada de 40%`, "sem entrada | A frase traz mais de um valor de entrada. Informe no cartão."],
    [`${O}, entrada de 30%, resto em 3x ou 4x`, `30% ${HOJE} 1x ${JAN} | A frase traz mais de um parcelamento. Confira as parcelas do saldo.`],
    [`${O}, entrada de 30%, resto em 15/30/45 dias`, `30% ${HOJE} 3x 2026-12-30 | As parcelas do saldo saem por mês. Outro intervalo se ajusta no orçamento.`],
    [`${O}, entrada de 30% e o resto em 60x`, `30% ${HOJE} 1x ${JAN} | O parcelamento vai até 47 parcelas do saldo.`],
  ])("avisa o que não dá para decidir: %s", (fala, certo) => expect(curta(fala)).toBe(certo));

  it.each([
    O, `${O} em 3x`, `${O}, sem entrada, em 3 vezes`, `${O} na entrada do prédio`, `${O}, tubulação de entrada de 3/4`, `${O}, com entrada de ar`, `${O}, quadro de entrada de 220 volts`, `${O}, disjuntor de entrada 32A`,
    `${O}, garantia de 90 dias`, `${O}, por 500 cada`,
  ])("não é entrada: %s", (fala) => expect(curta(fala)).toBe("sem entrada"));

  it("vale a fala mais nova, e a entrada de um pedido anterior não passa para este", () => {
    expect(curta("melhor 40% de entrada e o resto em 2 vezes", `${O}, 30% de entrada e o resto em 3 vezes`)).toBe(`40% ${HOJE} 2x ${JAN}`);
    expect(curta("o prazo é de 5 dias", `${O}, 30% de entrada e o resto em 3 vezes`)).toBe(`30% ${HOJE} 3x ${JAN}`);
    expect(curta(O, "orçamento pro hospital de 1 higienização de split com 30% de entrada")).toBe("sem entrada");
    expect(curta("sem entrada", `${O}, 30% de entrada`)).toBe("sem entrada");
  });

  it("o valor da entrada não serve de preço de item", () => {
    expect(semEntrada("split por 900, entrada de R$ 500 e o resto em 2x")).not.toMatch(/500/);
    expect(semEntrada("split por 900, 1.500,00 de entrada")).toMatch(/900/);
    expect(semEntrada("split por 900, 1.500,00 de entrada")).not.toMatch(/500/);
    const e = (valor: number) => acaoSemPedido("preparar_orcamento", { cliente: "padaria", itens: [{ descricao: "split", valor }] }, ["orçamento pra padaria de 1 split por 900, entrada de R$ 500 e o resto em 2x"]);
    expect([e(900), e(500)]).toEqual([null, expect.stringMatching(/preço de cada item/)]);
  });

  it("\"30% na aprovação\" é pedido de orçamento; perguntar do aprovado continua consulta", () => {
    expect(pede(`${O}, 40% na aprovação e o resto em 2x`)).toBe(true);
    for (const f of ["orçamento pra padaria foi aprovado?", "orçamento pra padaria aprovado", "orçamento pra padaria vencido"]) expect(pede(f), f).toBe(false);
  });
});

describe("a entrada no cartão", () => {
  const e = { tipo: "PERCENTUAL" as const, valor: 30, vencimento: HOJE, parcelas: 3, primeiro: "2027-01-14" };
  it("as parcelas dividem só o saldo e os centavos fecham", () => {
    const plano = planoDoCartao(e, 1000.01);
    expect(plano.map((p) => [p.vencimento, p.valor])).toEqual([[HOJE, 300], ["2027-01-14", 233.35], ["2027-02-14", 233.33], ["2027-03-14", 233.33]]);
    expect(plano[0].entrada).toEqual({ tipo: "PERCENTUAL", valor: 30 });
    expect([planoDoCartao(null, 1000), planoDoCartao(e, 0)]).toEqual([[], []]);
  });
  it("o que falta aparece no campo", () => {
    expect(faltasDaEntrada(null, 1000)).toBeNull();
    expect(faltasDaEntrada(e, 1000)).toBeNull();
    expect(faltasDaEntrada({ ...e, valor: 0 }, 1000)).toEqual({ entrada: "Informe o percentual da entrada." });
    expect(faltasDaEntrada({ ...e, tipo: "VALOR", valor: 1000 }, 1000)).toEqual({ entrada: "A entrada precisa ser menor que o total." });
    expect(faltasDaEntrada({ ...e, vencimento: "", primeiro: "" }, 1000)).toEqual({ dataEntrada: "Informe a data da entrada.", primeiro: "Informe o vencimento." });
    expect(faltasDaEntrada({ ...e, primeiro: "2026-12-01" }, 1000)).toEqual({ primeiro: "O saldo vence depois da entrada." });
  });
  it("a conversa guardada antes da entrada abre sem ela", () => {
    const f = { cliente: { id: "c", nome: "Padaria" }, escolha: "c", itens: [{ chave: "i1", nome: "Split" }] };
    expect(orcarValido(f)!.entrada).toBeNull();
    expect(orcarValido({ ...f, entrada: e })!.entrada).toEqual(e);
    expect(orcarValido({ ...f, entrada: { ...e, parcelas: 99 } })!.entrada).toBeNull();
  });
});
