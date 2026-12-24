/** NF-e avulsa de compra e de remessa (diferença 435 do Conta Azul): a chave que a mantém apagada e o que a pessoa precisa escolher */
import { describe, expect, it } from "vitest";
import { comecosDoCfop, cstsDaAvulsa, errosAvulsa, nfeAvulsaLiberada, type PedidoAvulsa } from "@/lib/nfe/avulsa-nfe";

const CNPJ = "11.222.333/0001-81";
const item = { produtoId: "p1", quantidade: 2, valorUnitario: 10, cfop: "1556", csosn: "102", cstPis: "70", cstCofins: "70" };
const compra = (v: Partial<PedidoAvulsa> = {}): PedidoAvulsa => ({ tipo: "COMPRA", pessoa: { tipo: "FORNECEDOR", id: "f1" }, naturezaNome: "Compra para uso", consumidorFinal: false, itens: [item], ...v });
const ctx = { ufEmitente: "SP", ufPessoa: "SP", pedeIbsCbs: false };

describe("a chave: apagada para as empresas", () => {
  it("sem lista, ninguém; na lista, só o CNPJ certo, com ou sem pontuação", () => {
    expect(nfeAvulsaLiberada(CNPJ, undefined)).toBe(false);
    expect(nfeAvulsaLiberada(CNPJ, "")).toBe(false);
    expect(nfeAvulsaLiberada(CNPJ, "1")).toBe(false);
    expect(nfeAvulsaLiberada(CNPJ, "99888777000166")).toBe(false);
    expect(nfeAvulsaLiberada(CNPJ, "99888777000166, 11222333000181")).toBe(true);
  });
  it("empresa sem CNPJ não entra, nem com uma vírgula sobrando na lista", () => {
    expect(nfeAvulsaLiberada(null, ",")).toBe(false);
    expect(nfeAvulsaLiberada("", ",11222333000181")).toBe(false);
  });
  it("no dia em que a NF-e for para produção, a avulsa continua apagada", () => {
    expect(nfeAvulsaLiberada(CNPJ, "11222333000181", "PRODUCAO")).toBe(false);
  });
});

describe("CFOP e tributos: sempre da pessoa", () => {
  it("pedido completo passa", () => expect(errosAvulsa(compra(), ctx)).toEqual([]));
  it("nada escolhido: pede cada um, sem preencher", () => {
    expect(errosAvulsa(compra({ consumidorFinal: null, naturezaNome: " ", itens: [{ ...item, cfop: "", csosn: "", cstPis: "", cstCofins: "" }] }), ctx)).toEqual([
      "Informe a natureza da operação.", "Escolha se é consumidor final.",
      "Item 1: informe o CFOP, escolha o CSOSN, escolha o CST do PIS, escolha o CST da COFINS.",
    ]);
  });
  it("o começo do CFOP: entrada 1 ou 2, saída 5 ou 6, pela UF", () => {
    expect(comecosDoCfop("COMPRA", "SP", "sp")).toEqual(["1"]);
    expect(comecosDoCfop("COMPRA", "SP", "RJ")).toEqual(["2"]);
    expect(comecosDoCfop("REMESSA", "SP", "SP")).toEqual(["5"]);
    expect(comecosDoCfop("REMESSA", "SP", "MG")).toEqual(["6"]);
    expect(comecosDoCfop("REMESSA", "SP", null)).toEqual(["5", "6"]);
    expect(errosAvulsa(compra({ itens: [{ ...item, cfop: "5102" }] }), ctx)).toEqual(["Item 1: o CFOP tem 4 números e começa com 1."]);
    expect(errosAvulsa(compra({ itens: [{ ...item, cfop: "155" }] }), ctx)).toHaveLength(1);
  });
  it("o CST é o do sentido da nota: o de saída não serve na entrada, nem o contrário", () => {
    expect(errosAvulsa(compra({ itens: [{ ...item, cstPis: "49" }] }), ctx)).toEqual(["Item 1: escolha o CST do PIS."]);
    expect(cstsDaAvulsa("REMESSA").map((c) => c.codigo)).toContain("09");
    expect(cstsDaAvulsa("REMESSA").map((c) => c.codigo)).not.toContain("70");
  });
  it("CSOSN 101 pede a alíquota; regime regular pede a classificação do IBS/CBS", () => {
    expect(errosAvulsa(compra({ itens: [{ ...item, csosn: "101" }] }), ctx)).toEqual(["Item 1: informe a alíquota do crédito do ICMS."]);
    expect(errosAvulsa(compra(), { ...ctx, pedeIbsCbs: true })).toEqual(["Classificação do IBS/CBS: 6 números."]);
  });
  it("compra só de fornecedor; remessa a não contribuinte é a consumidor final", () => {
    expect(errosAvulsa(compra({ pessoa: { tipo: "CLIENTE", id: "c1" } }), ctx)).toEqual(["A nota de compra é de um fornecedor."]);
    const remessa = compra({ tipo: "REMESSA", itens: [{ ...item, cfop: "5915", cstPis: "49", cstCofins: "49" }] });
    expect(errosAvulsa(remessa, ctx)).toEqual([]);
    expect(errosAvulsa(remessa, { ...ctx, naoContribuinte: true })).toHaveLength(1);
  });
});
