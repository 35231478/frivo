/**
 * A pesquisa do financeiro acha pelo valor, como no Conta Azul (docs/financeiro/cliques-conta-azul.csv, tarefa 27):
 * o Extrato, Contas a receber e Contas a pagar. O valor é exato; o texto continua valendo como texto.
 */
import { describe, expect, it } from "vitest";
import { linhaPassa } from "@/lib/financeiro/extrato";
import { filtroIdentificaPessoa } from "@/lib/financeiro/sigilo-folha";
import { valorPesquisado } from "@/lib/financeiro/valor-pesquisado";
import { whereContasPagar, whereContasReceber } from "@/lib/listas/filtros";

describe("valorPesquisado", () => {
  it("lê o valor como a pessoa escreve", () => {
    for (const t of ["1.234,56", "1234,56", "R$ 1.234,56", " r$1234,56 ", "-1.234,56", "1234.56"]) expect(valorPesquisado(t), t).toBe(1234.56);
    expect(valorPesquisado("1.500")).toBe(1500);
    expect(valorPesquisado("52,9")).toBe(52.9);
  });
  it("o que não é valor fica só como texto", () => {
    for (const t of ["", null, undefined, "CR-10", "NF 1234", "50%", "0,00", "1,234,5", "10/12", "12a"]) expect(valorPesquisado(t), String(t)).toBeNull();
  });
});

describe("as listas", () => {
  const linha = (extra: Record<string, unknown>) => ({ id: "x", origem: "PAGAR", tipo: "SAIDA", dia: "2026-12-05", valor: 1234.56, situacao: "PAGO", numero: "CP-9", descricao: "Aluguel", nome: "Imobiliária", ...extra }) as any;
  it("Extrato: a linha passa pelo valor exato ou pelo texto", () => {
    expect(linhaPassa(linha({}), { busca: "1.234,56" })).toBe(true);
    expect(linhaPassa(linha({}), { busca: "1.234,57" })).toBe(false);
    expect(linhaPassa(linha({ valor: 80, descricao: "Nota 1234,56" }), { busca: "1234,56" })).toBe(true);
    expect(linhaPassa(linha({}), { busca: "aluguel" })).toBe(true);
  });
  it("Contas a receber e a pagar: o valor entra no OU da pesquisa, sem tirar o texto", () => {
    const receber = JSON.stringify(whereContasReceber("e1", { q: "1.234,56" }));
    expect(receber).toContain('{"valor":1234.56}');
    expect(receber).toContain('{"numero":{"contains":"1.234,56"');
    const pagar = whereContasPagar("e1", { fornecedor: "1.234,56" });
    expect(pagar.OR).toContainEqual({ valorTotal: 1234.56 });
    expect(JSON.stringify(whereContasReceber("e1", { q: "aluguel" }))).not.toContain('"valor":');
    expect(JSON.stringify(whereContasPagar("e1", { fornecedor: "aluguel" }))).not.toContain("valorTotal");
  });
  it("quem não vê a folha não acha o salário pelo valor: a pesquisa do pagar tira a folha da lista e do total", () => {
    expect(filtroIdentificaPessoa({ fornecedor: "5.000,00" })).toBe(true);
  });
});
