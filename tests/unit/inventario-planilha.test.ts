/**
 * Frente F (item 5): a leitura da planilha do inventário (regras puras).
 *  - casa pelo código e, sem código, pelo nome (sem acento/maiúsculas); "2,5" e número da célula;
 *  - vazio = não contado; 0 vale;
 *  - erros por linha: produto fora do inventário, nome repetido em dois produtos, quantidade inválida, negativa, com 4
 *    casas, produto repetido na planilha, sem código nem nome;
 *  - cabeçalho com outros nomes (qtd, sku…); sem a coluna de quantidade ou sem código/produto = erro da planilha;
 *  - a planilha a baixar: às cegas (sem saldo), um produto por linha.
 */
import { describe, expect, it } from "vitest";
import { ErroInventarioPlanilha, lerInventario, lerQuantidade, linhasDaPlanilhaInventario, MAX_LINHAS_INVENTARIO } from "@/lib/estoque/inventario-planilha";

const PRODUTOS = [
  { id: "gas", codigo: 12, nome: "Gás R410A", unidade: "kg" },
  { id: "cap", codigo: 15, nome: "Capacitor 35 µF", unidade: "un" },
  { id: "fita", codigo: 20, nome: "Fita PVC", unidade: "un" },
  { id: "tubo1", codigo: 30, nome: "Tubo de cobre", unidade: "m" },
  { id: "tubo2", codigo: 31, nome: "Tubo de Cobre", unidade: "m" },
];
const CAB = ["codigo", "produto", "unidade", "quantidade_contada"];

describe("leitura da planilha do inventário", () => {
  it("casa pelo código e pelo nome; vazio fica não contado; 0 vale", () => {
    const r = lerInventario([
      CAB,
      [12, "Gás R410A", "kg", "2,5"],
      ["", "capacitor 35 µf", "un", 4],
      [20, "Fita PVC", "un", 0],
      [30, "Tubo de cobre", "m", ""],
    ], PRODUTOS);
    expect(r.contadas.map((l) => [l.linha, l.produtoId, l.quantidade])).toEqual([[2, "gas", 2.5], [3, "cap", 4], [4, "fita", 0]]);
    expect(r.erros).toEqual([]);
    expect(r.semQuantidade).toBe(2); // tubo1 (vazio) e tubo2 (fora da planilha)
  });

  it("erros por linha", () => {
    const r = lerInventario([
      CAB,
      [99, "Qualquer", "un", 1],
      ["", "Tubo de cobre", "m", 3],
      ["", "Produto que não existe", "un", 1],
      [12, "Gás", "kg", "abc"],
      [15, "Capacitor", "un", -1],
      [20, "Fita", "un", "1,2345"],
      ["", "", "", 5],
      ["1A", "x", "un", 1],
      [12, "Gás", "kg", 3],
      [12, "Gás de novo", "kg", 4],
    ], PRODUTOS);
    const erros = Object.fromEntries(r.erros.map((e) => [e.linha, e.erro]));
    expect(erros[2]).toMatch(/código 99 não está neste inventário/);
    expect(erros[3]).toMatch(/Há 2 produtos com o nome .*codigo/);
    expect(erros[4]).toMatch(/não está neste inventário/);
    expect(erros[5]).toMatch(/inválida/);
    expect(erros[6]).toMatch(/negativa/);
    expect(erros[7]).toMatch(/3 casas/);
    expect(erros[8]).toMatch(/codigo ou o nome/);
    expect(erros[9]).toMatch(/código 1A não está neste inventário/);
    expect(erros[11]).toMatch(/repetido: já está na linha 10/);
    expect(r.contadas.map((l) => l.produtoId)).toEqual(["gas"]);
  });

  it("casa pelo SKU, sem diferença de maiúsculas; o número do produto com SKU ainda vale, e a planilha sai com o SKU", () => {
    const comSku = [{ id: "cap35", codigo: 1, sku: "CAP-35", nome: "Capacitor 35 µF", unidade: "un" }, { id: "num", codigo: 2, sku: null, nome: "Filtro", unidade: "un" }, { id: "sku3", codigo: 9, sku: "3", nome: "Fita", unidade: "un" }, { id: "p3", codigo: 3, sku: "TUB-3", nome: "Tubo", unidade: "m" }];
    const r = lerInventario([CAB, ["cap-35", "", "", 5], [2, "", "", 1], ["3", "", "", 7], ["TUB-3", "", "", 8]], comSku);
    expect(r.contadas.map((l) => [l.produtoId, l.codigo, l.quantidade])).toEqual([["cap35", "CAP-35", 5], ["num", 2, 1], ["sku3", "3", 7], ["p3", "TUB-3", 8]]);
    expect(lerInventario([CAB, [1, "", "", 5]], comSku).contadas.map((l) => l.produtoId)).toEqual(["cap35"]);
    expect(linhasDaPlanilhaInventario(comSku).slice(1).map((l) => l[0])).toEqual(["CAP-35", 2, "3", "TUB-3"]);
  });

  it("cabeçalho com outros nomes, linhas em branco no meio e a linha certa", () => {
    const r = lerInventario([["SKU", "Descrição", "Qtd"], [15, "Capacitor", "7"], ["", "", ""], ["20", "Fita", "1.234,5"]], PRODUTOS);
    expect(r.contadas.map((l) => [l.linha, l.produtoId, l.quantidade])).toEqual([[2, "cap", 7], [4, "fita", 1234.5]]);
  });

  it("erros da planilha inteira", () => {
    expect(() => lerInventario([CAB], PRODUTOS)).toThrow(ErroInventarioPlanilha);
    expect(() => lerInventario([["codigo", "produto"], [12, "Gás"]], PRODUTOS)).toThrow(/quantidade_contada/);
    expect(() => lerInventario([["unidade", "quantidade_contada"], ["kg", 1]], PRODUTOS)).toThrow(/codigo ou da coluna produto/);
    const grande = [CAB, ...Array.from({ length: MAX_LINHAS_INVENTARIO + 1 }, () => [12, "Gás", "kg", 1])];
    expect(() => lerInventario(grande, PRODUTOS)).toThrow(/No máximo/);
  });

  it("número da célula e do texto", () => {
    expect(lerQuantidade(3)).toBe(3);
    expect(lerQuantidade(" 2,5 ")).toBe(2.5);
    expect(lerQuantidade("1.234,5")).toBe(1234.5);
    expect(lerQuantidade("10.5")).toBe(10.5);
    expect(lerQuantidade("")).toBeUndefined();
    expect(lerQuantidade(null)).toBeUndefined();
    expect(lerQuantidade("x")).toBeNaN();
  });

  it("a planilha a baixar: às cegas, um produto por linha", () => {
    expect(linhasDaPlanilhaInventario(PRODUTOS.slice(0, 2))).toEqual([CAB, [12, "Gás R410A", "kg", ""], [15, "Capacitor 35 µF", "un", ""]]);
  });
});
