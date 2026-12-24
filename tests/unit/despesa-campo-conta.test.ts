/**
 * DESPESA DE CAMPO PAGA PELA EMPRESA → conta a pagar JÁ PAGA (decisão do dono do produto, 12/12): as regras puras.
 *   npx vitest run tests/unit/despesa-campo-conta
 */
import { describe, expect, it } from "vitest";
import {
  contaSugerida, descricaoDespesaEmpresa, ehMeioEmpresa, favorecidoDespesaEmpresa, gruposDoSeletor, meioDaConta,
  observacaoDespesaEmpresa, previaDespesaEmpresa, type ContaDaEmpresa,
} from "@/lib/financeiro/despesa-campo-conta";

const caixa: ContaDaEmpresa = { id: "cx", nome: "Caixa da loja", tipo: "CAIXINHA" };
const banco: ContaDaEmpresa = { id: "bb", nome: "Inter PJ", tipo: "CORRENTE" };
const cartao: ContaDaEmpresa = { id: "ct", nome: "Visa final 1234", tipo: "CARTAO_CREDITO" };
const antiga: ContaDaEmpresa = { id: "an", nome: "Conta antiga", tipo: null };

describe("a conta sugerida na aprovação", () => {
  it("a gravada na despesa vale primeiro (se ainda está ativa)", () => {
    expect(contaSugerida([caixa, banco, cartao], { contaBancariaId: "bb", meio: "CARTAO" })).toBe("bb");
    expect(contaSugerida([caixa, cartao], { contaBancariaId: "sumiu", meio: "CARTAO" })).toBe("ct");
  });
  it("cartão → o único cartão de crédito; dinheiro → o único caixa", () => {
    expect(contaSugerida([caixa, banco, cartao], { meio: "CARTAO" })).toBe("ct");
    expect(contaSugerida([caixa, banco, cartao], { meio: "DINHEIRO" })).toBe("cx");
  });
  it("mais de uma possível, ou nenhuma: o escritório escolhe (nada cai na conta errada)", () => {
    const outroCartao = { ...cartao, id: "ct2", nome: "Master final 9876" };
    expect(contaSugerida([caixa, cartao, outroCartao], { meio: "CARTAO" })).toBeNull();
    expect(contaSugerida([banco, cartao], { meio: "DINHEIRO" })).toBeNull();
    expect(contaSugerida([], { meio: "CARTAO" })).toBeNull();
  });
  it("sem o meio (lançada antes ou pelo app antigo): só a única conta da empresa", () => {
    expect(contaSugerida([banco], {})).toBe("bb");
    expect(contaSugerida([banco, caixa], { meio: null })).toBeNull();
  });
});

describe("o meio, o seletor e os textos", () => {
  it("cartão de crédito é cartão; caixa, banco e conta sem tipo, dinheiro", () => {
    expect(meioDaConta("CARTAO_CREDITO")).toBe("CARTAO");
    expect(["CAIXINHA", "CORRENTE", null].map(meioDaConta)).toEqual(["DINHEIRO", "DINHEIRO", "DINHEIRO"]);
    expect(ehMeioEmpresa("CARTAO")).toBe(true);
    expect(ehMeioEmpresa("PIX")).toBe(false);
  });
  it("o seletor agrupa: Caixa, Contas bancárias (a sem tipo entra aqui) e Cartões de crédito; grupo vazio some", () => {
    expect(gruposDoSeletor([cartao, antiga, caixa, banco]).map((g) => [g.rotulo, g.contas.map((c) => c.id)]))
      .toEqual([["Caixa", ["cx"]], ["Contas bancárias", ["an", "bb"]], ["Cartões de crédito", ["ct"]]]);
    expect(gruposDoSeletor([banco]).map((g) => g.rotulo)).toEqual(["Contas bancárias"]);
  });
  it("a descrição da conta: categoria – OS nº (e a descrição do técnico)", () => {
    expect(descricaoDespesaEmpresa({ categoria: "COMBUSTIVEL", osNumero: "1234" })).toBe("Combustível – OS nº 1234");
    expect(descricaoDespesaEmpresa({ categoria: "PEDAGIO", osNumero: "88", descricao: "  Fernão Dias " })).toBe("Pedágio – OS nº 88 · Fernão Dias");
    // O número sem o prefixo "OS-", como na descrição do reembolso
    expect(descricaoDespesaEmpresa({ categoria: "COMBUSTIVEL", osNumero: "OS-1180" })).toBe("Combustível – OS nº 1180");
    expect(descricaoDespesaEmpresa({ categoria: "COMBUSTIVEL", osNumero: " " })).toBe("Combustível – despesa de campo");
    expect(descricaoDespesaEmpresa({ categoria: "ALIMENTACAO", osNumero: null })).toBe("Alimentação – despesa de campo");
  });
  it("o favorecido e a observação dizem de onde a conta veio", () => {
    expect(favorecidoDespesaEmpresa("Ana Lima")).toBe("Despesa de campo — Ana Lima");
    expect(observacaoDespesaEmpresa({ colaborador: "Ana Lima", data: "2026-12-10", osNumero: "1234", meio: "CARTAO" }))
      .toBe("Despesa de campo de Ana Lima em 10/12/2026, na OS 1234, paga com cartão da empresa. Gerada na aprovação; a despesa e esta conta são o mesmo registro.");
  });
  it("a prévia: cartão entra na fatura; caixa e banco, direto; sem conta, pede a conta", () => {
    expect(previaDespesaEmpresa(cartao, "2026-12-10")).toBe("A conta a pagar é criada como paga no cartão Visa final 1234, em 10/12/2026: entra na fatura do cartão, com o comprovante.");
    expect(previaDespesaEmpresa(caixa, "2026-12-10")).toBe("A conta a pagar é criada como paga em Caixa da loja, em 10/12/2026, com o comprovante.");
    expect(previaDespesaEmpresa(null, "2026-12-10")).toBe("Escolha a conta ou o cartão que pagou.");
  });
});
