/**
 * Assinatura do Frivo: as regras puras. A fase do acesso (teste, em dia, carência, somente leitura) contada pelo
 * calendário de Brasília; o cadastro do plano; o status do Asaas virando a situação da fatura (com o aviso fora de
 * ordem); a leitura do corpo do aviso; a faixa do topo; e a trava das gravações no middleware.
 */
import { describe, expect, it } from "vitest";
import {
  CARENCIA_DIAS, DIAS_AVISO_FIM_DO_TESTE, MAX_PLANOS, acessoBloqueado, centavosDoTexto, estadoDoAcesso, formaDoBillingType, lerAviso, lerPlano, planoContratavel,
  proximaSituacao, rotuloDaFase, rotuloDoEstado, situacaoDoAviso, situacaoDoStatus, textoDaFaixa,
} from "@/lib/assinatura/regras";
import { LIBERADOS_ASSINATURA_BLOQUEADA, decisaoAssinatura, precisaDaAcaoDoCorpo } from "@/lib/assinatura/bloqueio";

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

  it("teste que acabou sem assinatura: somente leitura no dia seguinte ao último dia, sem carência", () => {
    const t = (fim: string) => estadoDoAcesso({ situacao: "TESTE", testeAte: dia(fim), pagou: false }, [], AGORA);
    expect(t("2027-01-15")).toMatchObject({ fase: "TESTE", diasDeTeste: 1 });
    expect(t("2027-01-14")).toMatchObject({ fase: "LEITURA", diasAtraso: 1, pendenteDesde: "2027-01-14", testeAcabou: true });
    expect(t("2026-12-01")).toMatchObject({ fase: "LEITURA", testeAcabou: true });
  });

  it("assinou depois que o teste acabou: a 1ª fatura tem a carência contada do fim do teste", () => {
    const a = (fim: string) => estadoDoAcesso({ situacao: "ATIVA", testeAte: dia(fim), pagou: false }, [dia("2027-01-15")], AGORA);
    expect(a("2027-01-14")).toMatchObject({ fase: "CARENCIA", diasAtraso: 1, diasAteLeitura: CARENCIA_DIAS });
    expect(a("2027-01-07")).toMatchObject({ fase: "LEITURA", diasAtraso: 8 });
    expect(a("2027-01-07").testeAcabou).toBeUndefined();
  });

  it("assinou depois do teste: até a 1ª fatura vencer, nada está em atraso; depois, vale o vencimento da fatura", () => {
    const e = (hoje: string) => estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-13"), pagou: false }, [dia("2027-01-15")], new Date(`${hoje}T13:00:00Z`));
    expect(e("2027-01-15")).toMatchObject({ fase: "CARENCIA", faturaVencidaEm: null, diasAteLeitura: 6 });
    expect(textoDaFaixa(e("2027-01-15"), null)).toBe("Primeira fatura do Frivo em aberto. Sem o pagamento, o sistema fica somente leitura em 6 dias.");
    expect(rotuloDoEstado(e("2027-01-15"))).toBe("Fatura em aberto");
    expect(e("2027-01-16")).toMatchObject({ fase: "CARENCIA", faturaVencidaEm: "2027-01-15" });
    expect(textoDaFaixa(e("2027-01-16"), null)).toMatch(/^Fatura do Frivo em atraso/);
    expect(rotuloDoEstado(e("2027-01-16"))).toBe("Em atraso");
  });

  it("assinar sem pagar não zera o atraso do teste; o 1º pagamento encerra o teste de vez", () => {
    // Assinou depois do teste: a fatura vence hoje (ainda não atrasada), mas o teste acabou há 10 dias
    const semPagar = estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-05"), pagou: false }, [dia("2027-01-15")], AGORA);
    expect(semPagar.fase).toBe("LEITURA");
    expect(estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-05"), pagou: true }, [], AGORA).fase).toBe("EM_DIA");
  });

  it("assinou no teste: segue em teste até o fim, e a 1ª fatura vence no último dia do teste", () => {
    expect(estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-20"), pagou: false }, [dia("2027-01-20")], AGORA).fase).toBe("TESTE");
    // Pagou a 1ª fatura antes do fim do teste: já é pagante
    expect(estadoDoAcesso({ situacao: "ATIVA", testeAte: dia("2027-01-20"), pagou: true }, [], AGORA).fase).toBe("EM_DIA");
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
    expect(lerPlano({ nome: "Essencial", valor: "", diasTeste: 14 })).toEqual({ ok: true, dados: {
      nome: "Essencial", valorCentavos: null, diasTeste: 14, ativo: true, descricao: null,
      limiteTecnicos: null, limiteUsuariosEscritorio: null, limiteIaTeste: null, frivoIa: false, licitacoes: false,
    } });
    // Até 120 dias de teste no painel (decisão do Edione, 22/12)
    expect(lerPlano({ nome: "Completo", valor: "697", diasTeste: 120 }).ok).toBe(true);
    expect(lerPlano({ nome: "E", valor: "-3", diasTeste: 121 })).toEqual({ ok: false, erros: { nome: expect.any(String), valor: expect.any(String), diasTeste: expect.any(String) } });
    // Os limites (vazio = sem limite) e os recursos
    expect(lerPlano({ nome: "Completo", valor: "697", diasTeste: 30, descricao: "  Tudo   do Essencial ", limiteTecnicos: "15", limiteUsuariosEscritorio: "", limiteIaTeste: 50, frivoIa: true, licitacoes: true }))
      .toEqual({ ok: true, dados: expect.objectContaining({ valorCentavos: 69700, descricao: "Tudo do Essencial", limiteTecnicos: 15, limiteUsuariosEscritorio: null, limiteIaTeste: 50, frivoIa: true, licitacoes: true }) });
    expect(lerPlano({ nome: "Completo", limiteTecnicos: "0", limiteUsuariosEscritorio: "2,5", limiteIaTeste: "x" })).toEqual({ ok: false, erros: {
      limiteTecnicos: expect.any(String), limiteUsuariosEscritorio: expect.any(String), limiteIaTeste: expect.any(String),
    } });
    expect(lerPlano({ nome: "Completo", frivoIa: "true" }).ok && (lerPlano({ nome: "Completo", frivoIa: "true" }) as any).dados.frivoIa).toBe(false);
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
    // Negativada: em aberto até o cliente pagar; recuperada = paga
    expect(situacaoDoStatus("DUNNING_REQUESTED")).toBe("VENCIDA");
    expect(situacaoDoStatus("DUNNING_RECEIVED")).toBe("PAGA");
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
    const noTeste = (fim: string) => textoDaFaixa(estadoDoAcesso({ situacao: "TESTE", testeAte: dia(fim), pagou: false }, [], AGORA), fim);
    expect(noTeste("2027-01-21")).toBe("O teste grátis termina em 21/01/2027 (faltam 7 dias).");
    expect(noTeste("2027-01-15")).toBe("O teste grátis termina em 15/01/2027 (último dia).");
    expect(noTeste("2027-01-22")).toBeNull();
    expect(noTeste("2027-01-14")).toMatch(/^O teste grátis acabou: o sistema está somente leitura até assinar/);
    expect(textoDaFaixa(estadoDoAcesso(ativa, [dia("2027-01-14")], AGORA), null)).toMatch(/somente leitura em 7 dias/);
    expect(textoDaFaixa(estadoDoAcesso(ativa, [dia("2027-01-08")], AGORA), null)).toMatch(/em 1 dia\.$/);
    expect(textoDaFaixa(estadoDoAcesso(ativa, [dia("2027-01-01")], AGORA), null)).toMatch(/^Assinatura em atraso/);
    expect(DIAS_AVISO_FIM_DO_TESTE).toEqual([7, 3, 1]);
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
    // Somente leitura é ler e exportar: as exportações que saem por POST passam; a cobrança em lote (boletos), não
    expect(decisaoAssinatura("/api/configuracoes/exportar-dados/baixar", "POST", bloqueado)).toBeNull();
    expect(decisaoAssinatura("/api/acoes-massa", "POST", bloqueado, "exportar")).toBeNull();
    expect(decisaoAssinatura("/api/acoes-massa", "POST", bloqueado, "ids-do-filtro")).toBeNull();
    expect(decisaoAssinatura("/api/acoes-massa", "POST", bloqueado, "inativar")).toEqual({ tipo: "grava", api: true });
    expect(decisaoAssinatura("/api/acoes-massa", "POST", bloqueado)).toEqual({ tipo: "grava", api: true });
    expect(decisaoAssinatura("/api/contas-receber/lote/cobranca", "POST", bloqueado)).toEqual({ tipo: "grava", api: true });
    expect(precisaDaAcaoDoCorpo("/api/acoes-massa", "POST", bloqueado)).toBe(true);
    expect(precisaDaAcaoDoCorpo("/api/acoes-massa", "POST", {})).toBe(false);
    expect(precisaDaAcaoDoCorpo("/api/clientes", "POST", bloqueado)).toBe(false);
    expect(LIBERADOS_ASSINATURA_BLOQUEADA).toContain("/api/assinatura");
  });
  it("sem a marca, nada muda", () => {
    expect(decisaoAssinatura("/api/clientes", "POST", {})).toBeNull();
    expect(decisaoAssinatura("/api/clientes", "POST", null)).toBeNull();
    expect(decisaoAssinatura("/api/clientes", "POST", { assinaturaBloqueada: "true" })).toBeNull();
  });
});

describe("a assinatura cancelada", () => {
  it("usa normalmente até o fim do mês pago; no dia seguinte, somente leitura (com a faixa própria), sem contar atraso de fatura", async () => {
    const { estadoDoAcesso, textoDaFaixa, MENSAGEM_ASSINATURA_CANCELADA } = await import("@/lib/assinatura/regras");
    const c = { situacao: "CANCELADA", testeAte: null, pagou: true, acessoAte: "2027-03-31" };
    expect(estadoDoAcesso(c, [], new Date("2027-03-31T15:00:00Z")).fase).toBe("EM_DIA");
    // Até a fatura vencida que sobrou não trava antes do fim do mês pago (a cancelada não deve nada)
    expect(estadoDoAcesso(c, ["2027-03-01"], new Date("2027-03-31T15:00:00Z")).fase).toBe("EM_DIA");
    const depois = estadoDoAcesso(c, [], new Date("2027-04-01T15:00:00Z"));
    expect(depois).toMatchObject({ fase: "LEITURA", cancelada: true });
    expect(textoDaFaixa(depois, null)).toBe(MENSAGEM_ASSINATURA_CANCELADA);
    // 23h em Brasília do último dia ainda é o último dia
    expect(estadoDoAcesso(c, [], new Date("2027-04-01T02:30:00Z")).fase).toBe("EM_DIA");
  });

  it("o aviso da assinatura removida no Asaas é lido; só removida, inativa ou expirada encerra", async () => {
    const { lerAviso, assinaturaEncerradaNoAsaas, EVENTOS_DE_FIM_DA_ASSINATURA } = await import("@/lib/assinatura/regras");
    const a = lerAviso({ id: "evt_1", event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1", deleted: true, status: "ACTIVE" } });
    expect(a).toMatchObject({ evento: "SUBSCRIPTION_DELETED", cobranca: null, assinatura: { id: "sub_1", deleted: true } });
    expect(EVENTOS_DE_FIM_DA_ASSINATURA.has("SUBSCRIPTION_DELETED")).toBe(true);
    expect(EVENTOS_DE_FIM_DA_ASSINATURA.has("SUBSCRIPTION_UPDATED")).toBe(false);
    expect(assinaturaEncerradaNoAsaas({ deleted: false, status: "ACTIVE" })).toBe(false);
    expect(assinaturaEncerradaNoAsaas({ deleted: true, status: "ACTIVE" })).toBe(true);
    expect(assinaturaEncerradaNoAsaas({ deleted: false, status: "INACTIVE" })).toBe(true);
    expect(assinaturaEncerradaNoAsaas(null)).toBe(true);
  });
});

describe("a recusa de gravar no middleware", () => {
  it("cancelada diz \"Assinatura cancelada\"; em atraso, \"Assinatura pendente\"", async () => {
    const { mensagemDoBloqueio, decisaoAssinatura } = await import("@/lib/assinatura/bloqueio");
    expect(decisaoAssinatura("/api/clientes", "POST", { assinaturaBloqueada: true, assinaturaCancelada: true })).toMatchObject({ tipo: "grava" });
    expect(mensagemDoBloqueio({ assinaturaBloqueada: true, assinaturaCancelada: true })).toMatch(/^Assinatura cancelada:/);
    expect(mensagemDoBloqueio({ assinaturaBloqueada: true })).toMatch(/^Assinatura pendente:/);
    expect(mensagemDoBloqueio(null)).toMatch(/^Assinatura pendente:/);
  });
});

describe("a marca de somente leitura nas permissões da sessão", () => {
  it("nem o administrador grava; ver continua; sem a marca, nada muda", async () => {
    const { pode, comMarcaSomenteLeitura, temMarcaSomenteLeitura } = await import("@/lib/permissoes");
    const marcadas = comMarcaSomenteLeitura({ clientes: { visualizar: true, criar: true } });
    expect(temMarcaSomenteLeitura(marcadas)).toBe(true);
    for (const role of ["ADMIN", "SUPER_ADMIN", "OPERADOR"]) {
      expect(pode(marcadas, "clientes", "criar", role)).toBe(false);
      expect(pode(marcadas, "clientes", "editar", role)).toBe(false);
      expect(pode(marcadas, "clientes", "visualizar", role)).toBe(true);
    }
    expect(pode({}, "clientes", "criar", "ADMIN")).toBe(true);
    expect(pode(comMarcaSomenteLeitura(null), "ordens", "visualizar", "ADMIN")).toBe(true);
  });

  it("CPF, RG e documentos: a marca não esconde do administrador nem libera para o perfil que oculta", async () => {
    const { comMarcaSomenteLeitura, veDadosPessoais, ocultaDadosPessoais, semMarcaSomenteLeitura } = await import("@/lib/permissoes");
    const supervisor = { equipes: { visualizar: true, gerenciar: true, ocultarDadosPessoais: true } };
    const rh = { equipes: { visualizar: true, gerenciar: true } };
    expect(ocultaDadosPessoais(comMarcaSomenteLeitura(supervisor), "OPERADOR")).toBe(true);
    expect(veDadosPessoais(comMarcaSomenteLeitura(supervisor), "OPERADOR")).toBe(false);
    expect(veDadosPessoais(comMarcaSomenteLeitura(rh), "OPERADOR")).toBe(true);
    expect(veDadosPessoais(comMarcaSomenteLeitura({}), "ADMIN")).toBe(true);
    expect(semMarcaSomenteLeitura(comMarcaSomenteLeitura(rh))).toEqual(rh);
    expect(semMarcaSomenteLeitura(rh)).toBe(rh);
  });

  it("a sessão só ganha a marca com a assinatura bloqueada", async () => {
    const { authConfig } = await import("@/auth.config");
    const sessao = (token: object) => (authConfig.callbacks!.session as any)({ session: { user: {} }, token: { id: "u", role: "ADMIN", permissoes: {}, ...token } });
    expect((await sessao({ assinaturaBloqueada: true })).user.permissoes).toEqual({ _somenteLeitura: { visualizar: true } });
    expect((await sessao({})).user.permissoes).toEqual({});
  });
});

describe("Frivo IA no teste grátis", () => {
  it("conta só o que a pessoa pede: o resumo automático da OS e o que o app pede sozinho ficam de fora", async () => {
    const { contaNoLimiteDoTeste } = await import("@/lib/assinatura/regras");
    expect(contaNoLimiteDoTeste("Quantas OS abertas?")).toBe(true);
    expect(contaNoLimiteDoTeste("[os] resumo IA — refazer")).toBe(true);
    expect(contaNoLimiteDoTeste("[contas a pagar] ler documento — PDF")).toBe(true);
    for (const p of ["[os] resumo IA — conclusão da OS", "[os] resumo IA — link do cliente", "[os] resumo IA — ao abrir",
      "[app] antes de começar IA", "[app] resumo da conclusão IA"]) expect(contaNoLimiteDoTeste(p)).toBe(false);
    // A leitura do "Sua semana" e a rotina do nível 3 (Fase 6) também são da IA sozinha
    expect(contaNoLimiteDoTeste("Sua semana: 3 cartões", "sua_semana")).toBe(false);
    expect(contaNoLimiteDoTeste("Feito pela rotina (nível 3): ...", "ia_automatica")).toBe(false);
    expect(contaNoLimiteDoTeste("Quanto recebi?", "orcamento")).toBe(true);
  });

  it("400 pedidos: livre até 319, aviso de 320 (80%) a 399, acabou em 400; o texto diz quanto resta e o que fazer", async () => {
    const { faseIaNoTeste, msgIaTesteAviso, msgIaTesteAcabou } = await import("@/lib/assinatura/regras");
    expect([faseIaNoTeste(0, 400), faseIaNoTeste(319, 400), faseIaNoTeste(320, 400), faseIaNoTeste(399, 400), faseIaNoTeste(400, 400), faseIaNoTeste(401, 400)])
      .toEqual(["livre", "livre", "aviso", "aviso", "acabou", "acabou"]);
    expect(msgIaTesteAviso(320, 400)).toBe("Restam 80 dos 400 pedidos à Frivo IA do teste grátis.");
    expect(msgIaTesteAviso(399, 400)).toBe("Resta 1 dos 400 pedidos à Frivo IA do teste grátis.");
    expect(msgIaTesteAcabou(400)).toBe("Os 400 pedidos à Frivo IA do teste grátis acabaram. Para continuar, assine em Configurações › Plano e faturamento.");
  });
});
