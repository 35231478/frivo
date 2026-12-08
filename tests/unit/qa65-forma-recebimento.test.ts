/**
 * QA-65 — a forma de pagamento do orçamento → a forma do recebimento (regra pura). Só quando o texto diz o meio.
 */
import { describe, expect, it } from "vitest";
import { FORMAS_PAGAMENTO, formaRecebimentoDoOrcamento, textoFormaPagamento } from "@/lib/orcamentos/forma-pagamento";

describe("forma do recebimento a partir do orçamento", () => {
  it("cada opção da lista do orçamento", () => {
    const porOpcao = Object.fromEntries(FORMAS_PAGAMENTO.map((o) => [o.valor, formaRecebimentoDoOrcamento(textoFormaPagamento({ opcao: o.valor, parcelas: 3, outro: "" }))]));
    expect(porOpcao).toEqual({
      A_VISTA: null, PIX: "PIX", BOLETO_A_VISTA: "BOLETO", TRANSFERENCIA: "TRANSFERENCIA", CARTAO_CREDITO: "CARTAO",
      CARTAO_PARCELADO: "CARTAO", PARCELADO_BOLETO: "BOLETO", ENTRADA_SALDO: null, FATURADO_30: null, PRAZO_30_60_90: null,
      CONFORME_CONTRATO: null,
    });
  });
  it("texto livre: a palavra do meio, quando é uma só (sem acento, sem caixa)", () => {
    expect(formaRecebimentoDoOrcamento("Pix na entrega")).toBe("PIX");
    expect(formaRecebimentoDoOrcamento("50% em DINHEIRO na assinatura")).toBe("DINHEIRO");
    expect(formaRecebimentoDoOrcamento("Cartão em 2 vezes")).toBe("CARTAO");
    expect(formaRecebimentoDoOrcamento("TED para a conta da empresa")).toBe("TRANSFERENCIA");
    expect(formaRecebimentoDoOrcamento("Cheques pré-datados")).toBe("CHEQUE");
    expect(formaRecebimentoDoOrcamento("PIX ou boleto")).toBeNull();
    expect(formaRecebimentoDoOrcamento("Combinar com o cliente")).toBeNull();
    expect(formaRecebimentoDoOrcamento("Expixe")).toBeNull(); // palavra inteira
    expect(formaRecebimentoDoOrcamento("")).toBeNull();
    expect(formaRecebimentoDoOrcamento(null)).toBeNull();
  });
});
