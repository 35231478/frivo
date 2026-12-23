/**
 * NF-e de devolução de venda: as regras puras. CFOP e CST saem da nota original (fora da tabela, recusa com o motivo);
 * nunca devolve mais do que sobrou; a soma das devoluções fecha com a nota, centavo a centavo.
 */
import { describe, expect, it } from "vitest";
import {
  cfopDaDevolucao, cstDaDevolucao, erroDasQuantidades, itensDevolviveis, podeDevolverNfe, valoresDevolvidos, type ItemOriginal,
} from "@/lib/nfe/devolucao-nfe";

const item = (o: Partial<ItemOriginal> = {}): ItemOriginal => ({ ordem: 0, descricao: "Tubo", cfop: "5102", quantidade: 3, valorUnitario: 33.33, valorTotal: 99.99, valorFrete: 10, valorDesconto: 1, ...o });

describe("NF-e de devolução", () => {
  it("CFOP de entrada pelo da venda: dentro, fora, com ST, ativo e exportação; bonificação não tem", () => {
    expect(["5102", "6102", "6108", "5101", "5405", "6404", "5551", "7102"].map(cfopDaDevolucao)).toEqual(["1202", "2202", "2202", "1201", "1411", "2411", "1553", "3202"]);
    expect(["5910", "5949", "5202", ""].map(cfopDaDevolucao)).toEqual([null, null, null, null]);
    expect(["01", "49", "98", "99"].map(cstDaDevolucao)).toEqual(["98", "98", "98", "99"]);
  });

  it("só a nota emitida, de saída, com a chave e sem cancelamento em andamento", () => {
    const n = { status: "CONCLUIDO", finalidade: 1, entrada: false, chave: "3".repeat(44), cancelamentoStatus: null };
    expect(podeDevolverNfe(n)).toEqual({ ok: true });
    for (const x of [{ status: "CANCELADO" }, { finalidade: 4 }, { entrada: true }, { chave: null }, { cancelamentoStatus: "PENDENTE" }]) expect(podeDevolverNfe({ ...n, ...x }).ok).toBe(false);
  });

  it("o que sobra de cada item desconta as devoluções; quantidade errada é recusada com o motivo", () => {
    const itens = itensDevolviveis([item(), item({ ordem: 1, descricao: "Brinde", cfop: "5910" })], [{ ordem: 0, quantidade: 1 }]);
    expect(itens[0]).toMatchObject({ devolvida: 1, disponivel: 2, cfop: "1202", motivo: null });
    expect(itens[1].motivo).toMatch(/CFOP 5910/);
    expect(erroDasQuantidades(itens, [{ ordem: 0, quantidade: 2 }])).toBeNull();
    expect(erroDasQuantidades(itens, [])).toMatch(/quantidade devolvida/);
    expect(erroDasQuantidades(itens, [{ ordem: 0, quantidade: 2.0001 }])).toMatch(/até 2/);
    expect(erroDasQuantidades(itens, [{ ordem: 0, quantidade: -1 }])).toMatch(/válida/);
    expect(erroDasQuantidades(itens, [{ ordem: 0, quantidade: 1 }, { ordem: 0, quantidade: 1 }])).toMatch(/repetido/);
    expect(erroDasQuantidades(itens, [{ ordem: 1, quantidade: 1 }])).toMatch(/CFOP 5910/);
    expect(erroDasQuantidades(itens, [{ ordem: 9, quantidade: 1 }])).toMatch(/não é desta nota/);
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
