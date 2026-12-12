/**
 * "QUEM PAGOU" (decisão do dono do produto, 12/12) — as regras puras do app e da trilha: as três escolhas do app viram
 * pagamento + meio, o meio só vale para a paga pela empresa, a correção diz o que mudou com o meio, e a linha do app
 * mostra "Cartão da empresa" / "Dinheiro da empresa".
 */
import { describe, expect, it } from "vitest";
import {
  despesaEdicaoSchema, despesaSchema, formaDaDespesa, FORMAS_PAGAMENTO_APP, meioGravado, mudancasDaDespesa, resumoDaDespesa, rotuloPagamento,
} from "@/lib/tecnico/despesas";
import { pagamentoNaLista } from "@/components/tecnico/despesas";
import { MEIOS_EMPRESA } from "@/lib/financeiro/despesa-campo-conta";

const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("Quem pagou: as três escolhas do app", () => {
  it("dinheiro da empresa, cartão da empresa e meu dinheiro, nessa ordem, com o pagamento e o meio de cada uma", () => {
    expect(FORMAS_PAGAMENTO_APP.map((f) => [f.id, f.pagamento, f.meio, f.nome])).toEqual([
      ["EMPRESA_DINHEIRO", "EMPRESA", "DINHEIRO", "Paguei com dinheiro da empresa"],
      ["EMPRESA_CARTAO", "EMPRESA", "CARTAO", "Paguei com cartão da empresa"],
      ["PROPRIO", "PROPRIO", null, "Paguei com meu dinheiro"],
    ]);
    expect(MEIOS_EMPRESA).toEqual(["DINHEIRO", "CARTAO"]); // o escritório e o app usam os mesmos meios
  });
  it("a despesa gravada volta para a escolha; a paga pela empresa de antes (sem o meio) não marca nada", () => {
    expect(formaDaDespesa("PROPRIO", null)).toBe("PROPRIO");
    expect(formaDaDespesa("EMPRESA", "CARTAO")).toBe("EMPRESA_CARTAO");
    expect(formaDaDespesa("EMPRESA", "DINHEIRO")).toBe("EMPRESA_DINHEIRO");
    expect(formaDaDespesa("EMPRESA", null)).toBeNull();
    expect(formaDaDespesa(undefined, undefined)).toBeNull();
  });
  it("o meio só vale para a paga pela empresa", () => {
    expect(meioGravado("EMPRESA", "CARTAO")).toBe("CARTAO");
    expect(meioGravado("EMPRESA", undefined)).toBeNull();
    expect(meioGravado("PROPRIO", "CARTAO")).toBeNull();
  });
  it("o que a fila manda: o meio é opcional (o app de antes não manda) e só DINHEIRO ou CARTAO", () => {
    const base = { clientId: "k1", categoria: "PEDAGIO", valor: 12.5, data: "2026-12-10", pagamento: "EMPRESA", foto: FOTO };
    expect(despesaSchema.safeParse(base).success).toBe(true);
    expect(despesaSchema.safeParse({ ...base, meio: "CARTAO" }).success).toBe(true);
    expect(despesaSchema.safeParse({ ...base, meio: "PIX" }).success).toBe(false);
    expect(despesaEdicaoSchema.safeParse({ ...base, meio: "DINHEIRO" }).success).toBe(true);
  });
});

describe("Quem pagou: como se lê", () => {
  it("na trilha e no app: do meu bolso, dinheiro da empresa, cartão da empresa (sem o meio, o texto de antes)", () => {
    expect(rotuloPagamento("PROPRIO")).toBe("Do meu bolso");
    expect(rotuloPagamento("EMPRESA", "DINHEIRO")).toBe("Dinheiro da empresa");
    expect(rotuloPagamento("EMPRESA", "CARTAO")).toBe("Cartão da empresa");
    expect(rotuloPagamento("EMPRESA", null)).toBe("Cartão ou dinheiro da empresa");
    expect(pagamentoNaLista("EMPRESA", "CARTAO")).toBe("Cartão da empresa");
    expect(pagamentoNaLista("EMPRESA", null)).toBe("Da empresa");
    expect(pagamentoNaLista("PROPRIO", null)).toBe("Do meu bolso");
  });
  it("a correção diz quando só o meio mudou; o mesmo meio não é mudança", () => {
    const base = { categoria: "PEDAGIO" as const, valor: 10, data: "2026-12-10", pagamento: "EMPRESA" as const, meio: "CARTAO" as const, descricao: null };
    expect(mudancasDaDespesa(base, { ...base, meio: "DINHEIRO" })).toEqual(["Pagamento: Cartão da empresa → Dinheiro da empresa"]);
    expect(mudancasDaDespesa(base, { ...base })).toEqual([]);
    expect(mudancasDaDespesa(base, { ...base, pagamento: "PROPRIO", meio: null })).toEqual(["Pagamento: Cartão da empresa → Do meu bolso"]);
    expect(resumoDaDespesa(base)).toBe("Pedágio · R$ 10,00 · 10/12/2026 · Cartão da empresa");
  });
});
