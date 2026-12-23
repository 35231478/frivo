/**
 * Prova geral dos pacotes (sexta rodada): as regras puras das ligações entre módulos que quebravam no caminho completo.
 */
import { describe, expect, it } from "vitest";
import { formaComParcelas, parcelasDaForma } from "@/lib/orcamentos/forma-pagamento";
import { recebidoDaFatura } from "@/lib/faturamento/fatura-detalhe";
import { condOrigemPagar, origemPagarDaConta } from "@/lib/financeiro/lista-pagar";
import { competenciaDaFatura } from "@/lib/financeiro-server";

describe("orçamento: Forma e Condição de pagamento dizem o mesmo número de parcelas", () => {
  it("a forma parcelada no boleto manda na condição; as outras não dizem em quantas a cobrança sai", () => {
    expect(parcelasDaForma("Parcelado no boleto em 3x")).toBe(3);
    // Cartão parcelado: quem parcela é a operadora, a empresa recebe uma cobrança só
    expect(["Cartão de crédito parcelado em 6x", "PIX", "", null, "Metade agora"].map(parcelasDaForma)).toEqual([null, null, null, null, null]);
  });
  it("mudar a condição ajusta o texto que vai ao documento", () => {
    expect(formaComParcelas("Parcelado no boleto em 3x", 2)).toBe("Parcelado no boleto em 2x");
    expect(formaComParcelas("Parcelado no boleto em 3x", 1)).toBe("Boleto à vista");
    expect(formaComParcelas("Parcelado no boleto em 3x", 24)).toBe("Parcelado no boleto em 24x");
    expect(formaComParcelas("PIX", 4)).toBe("PIX");
    expect(formaComParcelas("", 4)).toBe("");
  });
});

describe("fatura: o que falta receber", () => {
  const c = (status: string, valor: number, valorRecebido: number | null = null) => ({ status, valor, valorRecebido });
  it("desconta a parcela recebida e a baixa parcial; juros não abatem", () => {
    expect(recebidoDaFatura(320, [c("RECEBIDO", 160, 170), c("A_RECEBER", 160)])).toEqual({ recebido: 160, falta: 160 });
    expect(recebidoDaFatura(320, [c("A_RECEBER", 320, 100.1)])).toEqual({ recebido: 100.1, falta: 219.9 });
    expect(recebidoDaFatura(320, [])).toEqual({ recebido: 0, falta: 320 });
  });
});

describe("fatura avulsa: a competência é a do mês da fatura, não a do vencimento", () => {
  const hoje = new Date("2026-12-23T00:00:00Z");
  it("no próprio mês, o dia em que é gerada; de outro mês, o último dia dele; sem mês, hoje", () => {
    expect(competenciaDaFatura({ mes: 12, ano: 2026 }, hoje)).toEqual(hoje);
    expect(competenciaDaFatura({ mes: 11, ano: 2026 }, hoje)).toEqual(new Date("2026-11-30T00:00:00Z"));
    expect(competenciaDaFatura({ mes: null, ano: null }, hoje)).toEqual(hoje);
  });
});

describe("conta a pagar da compra recebida sem nota", () => {
  it("a origem é Pedido de compra, na coluna e no filtro", () => {
    expect(origemPagarDaConta({ recebimentoCompraId: "r1" })).toBe("PEDIDO");
    expect(origemPagarDaConta({})).toBe("MANUAL");
    expect(JSON.stringify(condOrigemPagar("PEDIDO"))).toContain("recebimentoCompraId");
    expect(JSON.stringify(condOrigemPagar("MANUAL"))).toContain('"recebimentoCompraId":null');
  });
});
