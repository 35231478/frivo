/** Pagamento que já caiu na conta e espera a conciliação: qual parcela fica sem cobrança (lib/financeiro/em-conciliacao) */
import { describe, expect, it } from "vitest";
import { descricaoDizQuem, parcelasEmConciliacao, semDevolvidas, type ParcelaCobrada } from "@/lib/financeiro/em-conciliacao";

const p = (id: string, x: Partial<ParcelaCobrada> = {}): ParcelaCobrada =>
  ({ id, saldo: 500, vencimento: "2026-11-10", clienteId: id, nomes: [`Cliente ${id}`], documento: null, ...x });
const e = (dia: string, valor = 500, descricao = "PIX RECEBIDO") => ({ dia, valor, descricao });
const seguras = (ps: ParcelaCobrada[], es: ReturnType<typeof e>[], hoje = "2026-11-14") => [...parcelasEmConciliacao(ps, es, hoje).keys()];

describe("parcela com pagamento em conciliação", () => {
  it("mesmo valor e data compatível: fica segura, com o dia da entrada", () => {
    expect(parcelasEmConciliacao([p("a")], [e("2026-11-11")], "2026-11-14")).toEqual(new Map([["a", "2026-11-11"]]));
  });
  it("outro valor, saída, entrada de mais de 15 dias ou bem antes do vencimento: não segura", () => {
    expect(seguras([p("a")], [e("2026-11-11", 500.01), e("2026-11-11", -500), e("2026-10-29")])).toEqual([]);
    expect(seguras([p("a", { vencimento: "2026-12-20" })], [e("2026-11-11")])).toEqual([]);
  });
  it("mesmo valor em dois clientes: o nome ou o documento na descrição decide; sem isso, os dois ficam seguros", () => {
    const vila = p("vila", { nomes: ["Condomínio Vila Serena"], documento: "11.222.333/0001-81" }), polo = p("polo", { nomes: ["Mercado Polo Norte Ltda"] });
    expect(seguras([vila, polo], [e("2026-11-11", 500, "PIX RECEBIDO COND VILA SERENA")])).toEqual(["vila"]);
    expect(seguras([vila, polo], [e("2026-11-11", 500, "TED 11222333000181")])).toEqual(["vila"]);
    expect(seguras([vila, polo], [e("2026-11-11")])).toEqual(["vila", "polo"]);
  });
  it("palavra comum não diz quem pagou", () => {
    expect(descricaoDizQuem("PAGAMENTO CONDOMINIO RESIDENCIAL", { nomes: ["Condomínio Residencial Aurora"], documento: null })).toBe(false);
    expect(descricaoDizQuem("PIX AURORA", { nomes: ["Condomínio Residencial Aurora"], documento: null })).toBe(true);
  });
  it("o PIX devolvido não segura a parcela; com dúvida de qual voltou, ou devolução em outra conta, segura", () => {
    const l = (id: string, valor: number, descricao: string, conta = "c1", dia = "2026-12-24") => ({ id, conta, dia, valor, descricao });
    const veio = l("a", 5940, "PIX RECEBIDO ATRIUM OFFICE"), voltou = l("b", -5940, "DEVOLUCAO PIX ATRIUM OFFICE");
    const ids = (...x: ReturnType<typeof l>[]) => semDevolvidas(x).map((e) => e.id);
    expect(ids(veio)).toEqual(["a"]);
    expect(ids(veio, voltou)).toEqual([]);
    expect(ids(veio, { ...voltou, conta: "c2" })).toEqual(["a"]);
    expect(ids(veio, l("c", 5940, "PIX RECEBIDO ATRIUM OFFICE"), voltou)).toEqual(["a", "c"]);
    expect(ids(veio, l("d", -5940, "PAGAMENTO FORNECEDOR"))).toEqual(["a"]);
  });
});
