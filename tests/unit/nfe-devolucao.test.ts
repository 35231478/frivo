/**
 * NF-e de devolução de venda: as regras puras. o CFOP de entrada é informado na tela, nunca escolhido pelo sistema;
 * nunca devolve mais do que sobrou; a soma das devoluções fecha com a nota, centavo a centavo.
 */
import { describe, expect, it } from "vitest";
import {
  cfopUsual, cstDaDevolucao, erroDoCfop, erroDoPedido, itensDevolviveis, podeDevolverNfe, valoresDevolvidos, type ItemOriginal,
} from "@/lib/nfe/devolucao-nfe";

const item = (o: Partial<ItemOriginal> = {}): ItemOriginal => ({ ordem: 0, descricao: "Tubo", cfop: "5102", quantidade: 3, valorUnitario: 33.33, valorTotal: 99.99, valorFrete: 10, valorDesconto: 1, ...o });

describe("NF-e de devolução", () => {
  it("o CFOP usual pelo da venda: dentro, fora, com ST, ativo e exportação; bonificação não tem", () => {
    expect(["5102", "6102", "6108", "5101", "5405", "6404", "5551", "7102"].map(cfopUsual)).toEqual(["1202", "2202", "2202", "1201", "1411", "2411", "1553", "3202"]);
    expect(["5910", "5949", "5202", ""].map(cfopUsual)).toEqual([null, null, null, null]);
    expect(["01", "49", "98", "99"].map(cstDaDevolucao)).toEqual(["98", "98", "98", "99"]);
  });

  it("o CFOP é sempre informado: vazio, de saída ou de outro destino é recusado", () => {
    expect(erroDoCfop("5102", "")).toMatch(/informe o CFOP de entrada/);
    expect(erroDoCfop("5102", undefined)).toMatch(/informe o CFOP de entrada/);
    for (const c of ["5202", "2202", "120", "1abc"]) expect(erroDoCfop("5102", c)).toMatch(/começa com 1/);
    expect([erroDoCfop("5102", "1202"), erroDoCfop("6102", "2202"), erroDoCfop("7102", "3202"), erroDoCfop("5910", "1949")]).toEqual([null, null, null, null]);
  });

  it("só a nota emitida, de saída, com a chave e sem cancelamento em andamento", () => {
    const n = { status: "CONCLUIDO", finalidade: 1, entrada: false, chave: "3".repeat(44), cancelamentoStatus: null };
    expect(podeDevolverNfe(n)).toEqual({ ok: true });
    for (const x of [{ status: "CANCELADO" }, { finalidade: 4 }, { entrada: true }, { chave: null }, { cancelamentoStatus: "PENDENTE" }]) expect(podeDevolverNfe({ ...n, ...x }).ok).toBe(false);
  });

  it("o que sobra de cada item desconta as devoluções; quantidade errada é recusada com o motivo", () => {
    const itens = itensDevolviveis([item(), item({ ordem: 1, descricao: "Brinde", cfop: "5910" })], [{ ordem: 0, quantidade: 1 }]);
    expect(itens[0]).toMatchObject({ devolvida: 1, disponivel: 2, cfopVenda: "5102", cfopUsual: "1202" });
    expect(itens[1].cfopUsual).toBeNull();
    expect(erroDoPedido(itens, [{ ordem: 0, quantidade: 2, cfop: "1202" }])).toBeNull();
    expect(erroDoPedido(itens, [{ ordem: 0, quantidade: 2 }])).toMatch(/Tubo: informe o CFOP/);
    expect(erroDoPedido(itens, [])).toMatch(/quantidade devolvida/);
    expect(erroDoPedido(itens, [{ ordem: 0, quantidade: 2.0001 }])).toMatch(/até 2/);
    expect(erroDoPedido(itens, [{ ordem: 0, quantidade: -1 }])).toMatch(/válida/);
    expect(erroDoPedido(itens, [{ ordem: 0, quantidade: 1, cfop: "1202" }, { ordem: 0, quantidade: 1 }])).toMatch(/repetido/);
    expect(erroDoPedido(itens, [{ ordem: 1, quantidade: 1 }])).toMatch(/Brinde: informe o CFOP/);
    expect(erroDoPedido(itens, [{ ordem: 9, quantidade: 1 }])).toMatch(/não é desta nota/);
  });

  it("em três partes, valor, frete e desconto somam os da nota", () => {
    const i = item();
    const ja = { quantidade: 0, valorTotal: 0, valorFrete: 0, valorDesconto: 0 };
    for (let k = 0; k < 3; k++) {
      const v = valoresDevolvidos(i, 1, ja);
      ja.quantidade += 1; ja.valorTotal += v.valorTotal; ja.valorFrete += v.valorFrete; ja.valorDesconto += v.valorDesconto;
    }
    expect([ja.valorTotal, ja.valorFrete, ja.valorDesconto].map((v) => Math.round(v * 100))).toEqual([9999, 1000, 100]);
  });
});
