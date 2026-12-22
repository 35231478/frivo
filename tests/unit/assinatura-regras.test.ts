/**
 * Assinatura do Frivo: as regras puras. A fase do acesso (teste, em dia, carência, somente leitura) contada pelo
 * calendário de Brasília; o cadastro do plano; o status do Asaas virando a situação da fatura (com o aviso fora de
 * ordem); a leitura do corpo do aviso; a faixa do topo; e a trava das gravações no middleware.
 */
import { describe, expect, it } from "vitest";
import {
  CARENCIA_DIAS, MAX_PLANOS, acessoBloqueado, centavosDoTexto, estadoDoAcesso, formaDoBillingType, lerAviso, lerPlano, planoContratavel,
  proximaSituacao, rotuloDaFase, situacaoDoAviso, situacaoDoStatus, textoDaFaixa,
} from "@/lib/assinatura/regras";
import { LIBERADOS_ASSINATURA_BLOQUEADA, decisaoAssinatura } from "@/lib/assinatura/bloqueio";

// 15/01/2027 às 10h em Brasília
const AGORA = new Date("2027-01-15T13:00:00Z");
const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const ativa = { situacao: "ATIVA", testeAte: null, pagou: true };

describe("estadoDoAcesso", () => {
  it("sem assinatura e isenta: uso livre", () => {
    expect(estadoDoAcesso(null, [], AGORA).fase).toBe("SEM_ASSINATURA");
    expect(estadoDoAcesso({ situacao: "ISENTA", testeAte: dia("2026-01-01"), pagou: false }, [dia("2026-01-01")], AGORA).fase).toBe("ISENTA");
  });

  it("teste grátis: conta os dias até o último dia do teste (inclusive)", () => {
    const e = estadoDoAcesso({ situacao: "TESTE", testeAte: dia("2027-01-15"), pagou: false }, [], AGORA);
    expect(e).toMatchObject({ fase: "TESTE", diasDeTeste: 1, diasAtraso: 0 });
    expect(estadoDoAcesso({ situacao: "TESTE", testeAte: dia("2027-01-28"), pagou: false }, [], AGORA).diasDeTeste).toBe(14);
  });

  it("teste que acabou sem pagamento: carência e depois somente leitura", () => {
    const t = (fim: string) => estadoDoAcesso({ situacao: "TESTE", testeAte: dia(fim), pagou: false }, [], AGORA);
    expect(t("2027-01-14")).toMatchObject({ fase: "CARENCIA", diasAtraso: 1, diasAteLeitura: CARENCIA_DIAS, pendenteDesde: "2027-01-14" });
    expect(t("2027-01-08")).toMatchObject({ fase: "CARENCIA", diasAtraso: 7, diasAteLeitura: 1 });
    expect(t("2027-01-07")).toMatchObject({ fase: "LEITURA", diasAtraso: 8 });
  });

  it("assinar sem pagar não zera o atraso do teste; o 1º pagamento encerra o teste de vez", () => {
    // Assinou depois do teste: a fatura vence hoje (ainda não atrasada), mas o teste acabou há 10 dias
    const semPagar = estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-05"), pagou: false }, [dia("2027-01-15")], AGORA);
    expect(semPagar.fase).toBe("LEITURA");
    expect(estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-05"), pagou: true }, [], AGORA).fase).toBe("EM_DIA");
  });

  it("assinou no teste: segue em teste até o fim, e a 1ª fatura vence no último dia do teste", () => {
    expect(estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-20"), pagou: false }, [dia("2027-01-20")], AGORA).fase).toBe("TESTE");
  });

  it("em dia, carência e somente leitura pela fatura em aberto mais antiga (vence dia 5: aviso de 6 a 12, leitura no 13)", () => {
    expect(estadoDoAcesso(ativa, [dia("2027-02-05")], AGORA).fase).toBe("EM_DIA");
    expect(estadoDoAcesso(ativa, [dia("2027-01-15")], AGORA).fase).toBe("EM_DIA"); // vence hoje: ainda não atrasou
    const no = (venc: string, agora: string) => estadoDoAcesso(ativa, [dia(venc)], new Date(`${agora}T13:00:00Z`)).fase;
    expect(no("2027-01-05", "2027-01-06")).toBe("CARENCIA");
    expect(no("2027-01-05", "2027-01-12")).toBe("CARENCIA");
    expect(no("2027-01-05", "2027-01-13")).toBe("LEITURA");
    expect(estadoDoAcesso(ativa, [dia("2027-02-05"), dia("2026-12-20")], AGORA)).toMatchObject({ fase: "LEITURA", pendenteDesde: "2026-12-20", diasAtraso: 26 });
  });

  it("o dia é o de Brasília: 23h do vencimento ainda não é atraso", () => {
    expect(estadoDoAcesso(ativa, [dia("2027-01-14")], new Date("2027-01-15T02:00:00Z")).fase).toBe("EM_DIA");
    expect(estadoDoAcesso(ativa, [dia("2027-01-14")], new Date("2027-01-15T03:30:00Z")).fase).toBe("CARENCIA");
  });

  it("só o somente leitura bloqueia", () => {
    expect(acessoBloqueado({ fase: "LEITURA" })).toBe(true);
    for (const f of ["SEM_ASSINATURA", "ISENTA", "TESTE", "EM_DIA", "CARENCIA"] as const) expect(acessoBloqueado({ fase: f })).toBe(false);
    expect(rotuloDaFase("LEITURA")).toBe("Somente leitura");
  });
});

describe("o plano", () => {
  it("valor em centavos a partir do texto", () => {
    expect(centavosDoTexto("149,90")).toBe(14990);
    expect(centavosDoTexto("1.149,90")).toBe(114990);
    expect(centavosDoTexto("R$ 99")).toBe(9900);
    expect(centavosDoTexto("99.5")).toBe(9950);
    expect(centavosDoTexto("")).toBeNull();
    expect(centavosDoTexto("abc")).toBeNaN();
  });

  it("lerPlano: nome, valor a definir, dias de teste", () => {
    expect(lerPlano({ nome: "Essencial", valor: "", diasTeste: 14 })).toEqual({ ok: true, dados: { nome: "Essencial", valorCentavos: null, diasTeste: 14, ativo: true } });
    expect(lerPlano({ nome: "E", valor: "-3", diasTeste: 120 })).toEqual({ ok: false, erros: { nome: expect.any(String), valor: expect.any(String), diasTeste: expect.any(String) } });
    expect(lerPlano({ nome: "Completo", valor: "0", diasTeste: 0 }).ok).toBe(false);
  });

  it("só o plano ativo e com valor pode ser contratado; no máximo 2 planos", () => {
    expect(planoContratavel({ ativo: true, valorCentavos: 100 })).toBe(true);
    expect(planoContratavel({ ativo: true, valorCentavos: null })).toBe(false);
    expect(planoContratavel({ ativo: false, valorCentavos: 100 })).toBe(false);
    expect(MAX_PLANOS).toBe(2);
  });
});

describe("os avisos do Asaas", () => {
  it("status da cobrança vira a situação da fatura", () => {
    expect(situacaoDoStatus("PENDING")).toBe("PENDENTE");
    expect(situacaoDoStatus("RECEIVED")).toBe("PAGA");
    expect(situacaoDoStatus("CONFIRMED")).toBe("PAGA");
    expect(situacaoDoStatus("OVERDUE")).toBe("VENCIDA");
    expect(situacaoDoStatus("REFUNDED")).toBe("ESTORNADA");
    expect(situacaoDoStatus("CHARGEBACK_REQUESTED")).toBe("ESTORNADA");
    expect(situacaoDoStatus("QUALQUER")).toBeNull();
    expect(situacaoDoAviso("PAYMENT_DELETED", "PENDING")).toBe("CANCELADA");
    expect(situacaoDoAviso("PAYMENT_UPDATED", "PENDING", true)).toBe("CANCELADA");
  });

  it("aviso fora de ordem não desfaz o pagamento; estorno e cancelamento desfazem", () => {
    expect(proximaSituacao("PAGA", "PENDENTE")).toBe("PAGA");
    expect(proximaSituacao("PAGA", "VENCIDA")).toBe("PAGA");
    expect(proximaSituacao("PAGA", "ESTORNADA")).toBe("ESTORNADA");
    expect(proximaSituacao("VENCIDA", "PAGA")).toBe("PAGA");
    expect(proximaSituacao("CANCELADA", "PENDENTE")).toBe("PENDENTE");
  });

  it("lerAviso: só os campos usados; corpo sem id ou sem evento não é aviso", () => {
    const a = lerAviso({
      id: "evt_1", event: "PAYMENT_RECEIVED", dateCreated: "2027-01-15 10:00:00",
      payment: { id: "pay_1", subscription: "sub_1", value: 149.9, dueDate: "2027-01-10", status: "RECEIVED", billingType: "CREDIT_CARD",
        invoiceUrl: "https://www.asaas.com/i/1", creditCard: { creditCardNumber: "8829", creditCardToken: "tok" } },
    });
    expect(a?.cobranca).toMatchObject({ id: "pay_1", subscription: "sub_1", value: 149.9, status: "RECEIVED" });
    expect(JSON.stringify(a)).not.toMatch(/8829|tok/); // nada do cartão sai da leitura
    expect(lerAviso({ event: "PAYMENT_RECEIVED" })).toBeNull();
    expect(lerAviso({ id: "evt_2" })).toBeNull();
    expect(lerAviso("x")).toBeNull();
    expect(formaDoBillingType("PIX")).toBe("PIX");
    expect(formaDoBillingType("UNDEFINED")).toBeNull();
  });
});

describe("a faixa do topo", () => {
  it("fim do teste perto, carência e somente leitura; em dia, sem faixa", () => {
    expect(textoDaFaixa(estadoDoAcesso({ situacao: "TESTE", testeAte: dia("2027-01-17"), pagou: false }, [], AGORA), "2027-01-17")).toBe("O teste grátis vai até 17/01/2027.");
    expect(textoDaFaixa(estadoDoAcesso({ situacao: "TESTE", testeAte: dia("2027-02-17"), pagou: false }, [], AGORA), "2027-02-17")).toBeNull();
    expect(textoDaFaixa(estadoDoAcesso(ativa, [dia("2027-01-14")], AGORA), null)).toMatch(/somente leitura em 7 dias/);
    expect(textoDaFaixa(estadoDoAcesso(ativa, [dia("2027-01-08")], AGORA), null)).toMatch(/em 1 dia\.$/);
    expect(textoDaFaixa(estadoDoAcesso(ativa, [dia("2027-01-01")], AGORA), null)).toMatch(/^Assinatura em atraso/);
    expect(textoDaFaixa(estadoDoAcesso(ativa, [], AGORA), null)).toBeNull();
  });
});

describe("a trava das gravações (middleware)", () => {
  const bloqueado = { assinaturaBloqueada: true };
  it("bloqueado: recusa gravar; ler sempre passa; a conta e a assinatura passam", () => {
    expect(decisaoAssinatura("/api/clientes", "POST", bloqueado)).toEqual({ tipo: "grava", api: true });
    expect(decisaoAssinatura("/api/ordens/1", "DELETE", bloqueado)).toEqual({ tipo: "grava", api: true });
    expect(decisaoAssinatura("/ordens/1", "POST", bloqueado)).toEqual({ tipo: "grava", api: false });
    expect(decisaoAssinatura("/api/clientes", "GET", bloqueado)).toBeNull();
    expect(decisaoAssinatura("/clientes", "GET", bloqueado)).toBeNull();
    expect(decisaoAssinatura("/api/assinatura", "POST", bloqueado)).toBeNull();
    expect(decisaoAssinatura("/api/assinatura/simulacao", "POST", bloqueado)).toBeNull();
    expect(decisaoAssinatura("/api/perfil/senha", "PUT", bloqueado)).toBeNull();
    expect(decisaoAssinatura("/api/assinaturas-falsas", "POST", bloqueado)).toEqual({ tipo: "grava", api: true });
    expect(LIBERADOS_ASSINATURA_BLOQUEADA).toContain("/api/assinatura");
  });
  it("sem a marca, nada muda", () => {
    expect(decisaoAssinatura("/api/clientes", "POST", {})).toBeNull();
    expect(decisaoAssinatura("/api/clientes", "POST", null)).toBeNull();
    expect(decisaoAssinatura("/api/clientes", "POST", { assinaturaBloqueada: "true" })).toBeNull();
  });
});
