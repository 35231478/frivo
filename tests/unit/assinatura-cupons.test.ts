/**
 * Cupons da assinatura do Frivo: as regras puras (lib/assinatura/cupons). Código sem diferenciar maiúscula, o cadastro
 * do painel com o erro de cada campo, o resumo do que o cupom dá, o desconto (o Asaas recebe o valor já com desconto),
 * os prazos (N meses a partir da 1ª fatura) e o motivo de um cupom não valer (pausado, vencido, esgotado).
 */
import { describe, expect, it } from "vitest";
import {
  lerCupom, motivoDoCupom, normalizarCodigo, previaDoPlano, resumoDoCupom, somarDias, somarMeses, valorComDesconto,
  type TermosCupom,
} from "@/lib/assinatura/cupons";

/** O "R$ " do toLocaleString vem com espaço não separável. */
const nb = (t: string) => t.replace(/R\$ /g, "R$\u00a0");
const termos = (o: Partial<TermosCupom> = {}): TermosCupom => ({ diasTeste: null, tipoDesconto: null, valorDesconto: null, meses: null, planoId: null, ...o });

describe("cupons: o código", () => {
  it("sem espaço e em maiúsculas: 'fundador' e ' Fundador ' viram FUNDADOR", () => {
    expect(normalizarCodigo(" fun dador ")).toBe("FUNDADOR");
    expect(normalizarCodigo(null)).toBe("");
  });
});

describe("cupons: o cadastro do painel", () => {
  it("o FUNDADOR: 60 dias de teste no total, preço garantido por 12 meses, 10 empresas, uma vez por CNPJ", () => {
    const r = lerCupom({ codigo: "fundador", diasTeste: "60", tipoDesconto: "PRECO_GARANTIDO", meses: "12", limiteUsos: "10" }, ["pC"]);
    expect(r).toEqual({ ok: true, dados: {
      codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", valorDesconto: null, meses: 12, planoId: null,
      validoAte: null, limiteUsos: 10, primeiraContratacao: true, pausado: false,
    } });
  });

  it("% e valor fixo; o erro de cada campo; até 120 dias; ao menos um benefício", () => {
    expect(lerCupom({ codigo: "BEMVINDO", tipoDesconto: "PERCENTUAL", valorDesconto: "20", meses: "3", planoId: "pC", validoAte: "2027-03-31" }, ["pC"]))
      .toMatchObject({ ok: true, dados: { valorDesconto: 20, meses: 3, planoId: "pC", validoAte: "2027-03-31" } });
    expect(lerCupom({ codigo: "CEM", tipoDesconto: "VALOR_FIXO", valorDesconto: "100,00" }, [])).toMatchObject({ ok: true, dados: { valorDesconto: 10000, meses: null } });
    expect(lerCupom({ codigo: "X", diasTeste: "121", tipoDesconto: "PERCENTUAL", valorDesconto: "100", planoId: "outro", validoAte: "2027-02-30", limiteUsos: "0" }, ["pC"]))
      .toEqual({ ok: false, erros: {
        codigo: expect.any(String), diasTeste: "De 1 a 120 dias, ou vazio.", valorDesconto: "De 1 a 99 (%).", planoId: "Escolha um dos planos.",
        validoAte: "Data inválida. Confira o dia, o mês e o ano.", limiteUsos: expect.any(String),
      } });
    expect(lerCupom({ codigo: "GARANTIA", tipoDesconto: "PRECO_GARANTIDO" }, [])).toEqual({ ok: false, erros: { meses: "Informe por quantos meses o preço fica garantido." } });
    expect(lerCupom({ codigo: "NADA" }, [])).toEqual({ ok: false, erros: { tipoDesconto: "Dê dias de teste, um desconto ou os dois." } });
    expect(lerCupom({ codigo: "SO-DIAS", diasTeste: 120 }, []).ok).toBe(true);
  });
});

describe("cupons: o que dá e quanto custa", () => {
  it("o resumo em uma linha", () => {
    expect(resumoDoCupom(termos({ diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12 }))).toBe("60 dias de teste no total · preço garantido por 12 meses");
    expect(resumoDoCupom(termos({ tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 1 }))).toBe("20% de desconto por 1 mês");
    expect(resumoDoCupom(termos({ tipoDesconto: "VALOR_FIXO", valorDesconto: 10000 }))).toBe(nb("R$ 100,00 de desconto por mês"));
  });

  it("o desconto sai do valor (o preço garantido não tira nada); nunca abaixo de zero", () => {
    expect(valorComDesconto(69700, { tipoDesconto: "PERCENTUAL", valorDesconto: 20 })).toBe(55760);
    expect(valorComDesconto(69700, { tipoDesconto: "VALOR_FIXO", valorDesconto: 10000 })).toBe(59700);
    expect(valorComDesconto(69700, { tipoDesconto: "VALOR_FIXO", valorDesconto: 90000 })).toBe(0);
    expect(valorComDesconto(69700, { tipoDesconto: "PRECO_GARANTIDO", valorDesconto: null })).toBe(69700);
  });

  it("meses e dias: o dia 31 vira o último dia do mês; ano bissexto", () => {
    expect(somarMeses("2027-01-31", 1)).toBe("2027-02-28");
    expect(somarMeses("2028-01-31", 1)).toBe("2028-02-29");
    expect(somarMeses("2027-03-15", 12)).toBe("2028-03-15");
    expect(somarDias("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("a prévia: preço cheio, valor, desconto e o último dia em que vale (N meses a partir da 1ª fatura)", () => {
    expect(previaDoPlano(termos({ tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 3 }), 69700, "2027-01-31")).toEqual({
      precoCheioCentavos: 69700, valorCentavos: 55760, desconto: "20% de desconto", descontoAte: "2027-04-29",
    });
    expect(previaDoPlano(termos({ tipoDesconto: "PRECO_GARANTIDO", meses: 12 }), 69700, "2027-03-02")).toMatchObject({
      valorCentavos: 69700, desconto: nb("Preço de R$ 697,00 garantido"), descontoAte: "2028-03-01",
    });
    expect(previaDoPlano(termos({ diasTeste: 60 }), 69700, "2027-03-02")).toMatchObject({ desconto: null, descontoAte: null });
  });
});

describe("cupons: por que não vale", () => {
  const c = { codigo: "FUNDADOR", pausado: false, validoAte: null as string | null, limiteUsos: 10 as number | null, usos: 3 };
  it("pausado, vencido (com a data) e esgotado (com o limite)", () => {
    expect(motivoDoCupom(c, "2027-01-10")).toBeNull();
    expect(motivoDoCupom({ ...c, pausado: true }, "2027-01-10")).toBe("O cupom FUNDADOR está pausado.");
    expect(motivoDoCupom({ ...c, validoAte: "2027-01-09" }, "2027-01-10")).toBe("O cupom FUNDADOR venceu em 09/01/2027.");
    expect(motivoDoCupom({ ...c, validoAte: "2027-01-10" }, "2027-01-10")).toBeNull();
    expect(motivoDoCupom({ ...c, usos: 10 }, "2027-01-10")).toBe("O cupom FUNDADOR atingiu o limite de 10 empresas.");
    expect(motivoDoCupom({ ...c, limiteUsos: null, usos: 999 }, "2027-01-10")).toBeNull();
  });
});
