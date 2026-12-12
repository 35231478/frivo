/**
 * DESAPROVAR UMA DESPESA DE CAMPO APROVADA — as regras e os textos (lib/execucao/desfazer-despesa). O fluxo inteiro, no
 * banco, está em despesa-desaprovar-pg; a tela, em reembolso-escritorio-ui.
 */
import { describe, expect, it } from "vitest";
import {
  avisoDoEstorno, detalheDoDesfazer, efeitoDoDesfazer, motivoDesaprovarValido, precisaConfirmarEstorno, type ImpactoDesfazer,
} from "@/lib/execucao/desfazer-despesa";

const conta = (x: Partial<NonNullable<ImpactoDesfazer["conta"]>> = {}) => ({ id: "cp1", numero: "CP-12", valorPago: 0, onde: "Inter PJ", cartao: false, ...x });
const I = (x: Partial<ImpactoDesfazer> = {}): ImpactoDesfazer => ({ pagamento: "PROPRIO", conta: conta(), outras: { quantas: 0, valor: 0 }, ...x });

describe("desaprovar: o que acontece com a conta", () => {
  it("pela empresa: a conta já paga é cancelada; no cartão, sai da fatura; conciliada, a linha do extrato fica sem par", () => {
    const i = I({ pagamento: "EMPRESA", conta: conta({ valorPago: 187.4, onde: "Visa final 1234", cartao: true }) });
    expect(precisaConfirmarEstorno(i)).toBe(true);
    expect(efeitoDoDesfazer(i)).toBe("A conta a pagar nº CP-12 é cancelada e a despesa volta para \"A aprovar\".");
    expect(avisoDoEstorno(i)).toBe("A conta a pagar nº CP-12 já está paga (R$ 187,40 no cartão Visa final 1234). O pagamento será estornado e sai da fatura do cartão. Se já foi conciliado, a linha do extrato volta a ficar sem par.");
    expect(avisoDoEstorno(I({ pagamento: "EMPRESA", conta: conta({ valorPago: 50, onde: "Caixa da loja" }) }))).toBe("A conta a pagar nº CP-12 já está paga (R$ 50,00 em Caixa da loja). O pagamento será estornado. Se já foi conciliado, a linha do extrato volta a ficar sem par.");
  });

  it("reembolso em aberto: sem aviso; sozinha, a conta é cancelada; no grupo, a conta fica com as outras", () => {
    expect(precisaConfirmarEstorno(I())).toBe(false);
    expect(avisoDoEstorno(I())).toBeNull();
    expect(efeitoDoDesfazer(I())).toBe("A conta a pagar nº CP-12 do reembolso é cancelada e a despesa volta para \"A aprovar\".");
    expect(efeitoDoDesfazer(I({ outras: { quantas: 1, valor: 60 } }))).toBe("A despesa sai da conta a pagar nº CP-12 do reembolso, que fica com a outra despesa (R$ 60,00), e volta para \"A aprovar\".");
    expect(efeitoDoDesfazer(I({ outras: { quantas: 3, valor: 1234.5 } }))).toContain("fica com as outras 3 despesas (R$ 1.234,50)");
  });

  it("reembolso já pago no grupo: estorna o pagamento inteiro e a conta volta a ficar em aberto só com as outras", () => {
    const i = I({ conta: conta({ valorPago: 100 }), outras: { quantas: 1, valor: 75 } });
    expect(precisaConfirmarEstorno(i)).toBe(true);
    expect(avisoDoEstorno(i)).toBe("A conta a pagar nº CP-12 já está paga (R$ 100,00 em Inter PJ). O pagamento será estornado inteiro e a conta volta a ficar em aberto, só com as outras despesas: pague de novo o valor certo. Se já foi conciliado, a linha do extrato volta a ficar sem par.");
  });

  it("sem conta ligada (cancelada à mão, ou antiga): só volta para A aprovar", () => {
    const i = I({ conta: null });
    expect(precisaConfirmarEstorno(i)).toBe(false);
    expect(avisoDoEstorno(i)).toBeNull();
    expect(efeitoDoDesfazer(i)).toBe("A despesa volta para \"A aprovar\". Ela não tem conta a pagar ligada.");
    expect(detalheDoDesfazer(i, "Valor errado")).toBe("Aprovação desfeita: Valor errado.");
  });

  it("a trilha: o motivo e o que aconteceu com a conta; o motivo precisa de 3 letras", () => {
    expect(detalheDoDesfazer(I({ pagamento: "EMPRESA", conta: conta({ valorPago: 10 }) }), "Cupom errado.")).toBe("Aprovação desfeita: Cupom errado. Conta a pagar nº CP-12 cancelada (pagamento de R$ 10,00 estornado).");
    expect(detalheDoDesfazer(I({ outras: { quantas: 2, valor: 20 } }), " Duplicada ")).toBe("Aprovação desfeita: Duplicada. Saiu da conta a pagar nº CP-12 do reembolso.");
    expect(motivoDesaprovarValido("ab")).toBe(false);
    expect(motivoDesaprovarValido("  abc ")).toBe(true);
    expect(motivoDesaprovarValido(undefined)).toBe(false);
  });
});
