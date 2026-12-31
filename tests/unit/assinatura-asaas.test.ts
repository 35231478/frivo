/**
 * Assinatura do Frivo: a conversa com o Asaas sem rede (fetch trocado por um falso). Os modos (real só com a chave;
 * sem chave, simulado fora de produção e desligado em produção), o sandbox como padrão, o token do aviso e os pedidos
 * que o Frivo faz ao Asaas: sem dado de cartão, a chave só no cabeçalho, nunca na mensagem de erro.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErroAsaas, ambienteDaChave, gatewayAsaas, linkDaSimulacao, modoAsaas, tokenDoAvisoConfere, urlDaApi } from "@/lib/assinatura/asaas";

const CHAVE = "chave-ficticia-de-teste";
const env = (o: Record<string, string | undefined>) => ({ NODE_ENV: "test", ...o }) as unknown as NodeJS.ProcessEnv;

afterEach(() => { vi.unstubAllGlobals(); });

describe("modos e endereço", () => {
  it("real só com a chave; sem chave, simulado fora de produção e desligado em produção", () => {
    expect(modoAsaas(env({ ASAAS_API_KEY: CHAVE }))).toBe("real");
    expect(modoAsaas(env({ ASAAS_API_KEY: "  " }))).toBe("simulado");
    expect(modoAsaas(env({}))).toBe("simulado");
    expect(modoAsaas(env({ NODE_ENV: "production" }))).toBe("desligado");
    expect(gatewayAsaas(env({ NODE_ENV: "production" }))).toBeNull();
    expect(modoAsaas(env({ NODE_ENV: "production", ASAAS_API_KEY: CHAVE }))).toBe("real");
  });
  it("sandbox por padrão; produção só com ASAAS_AMBIENTE=producao", () => {
    expect(urlDaApi(env({}))).toBe("https://api-sandbox.asaas.com/v3");
    expect(urlDaApi(env({ ASAAS_AMBIENTE: "producao" }))).toBe("https://api.asaas.com/v3");
    // Digitado na Vercel de outro jeito, vale o mesmo; o que não é "produção" fica no teste
    for (const v of ["produção", "Producao", " PRODUÇÃO "]) expect(urlDaApi(env({ ASAAS_AMBIENTE: v })), v).toBe("https://api.asaas.com/v3");
    for (const v of ["", "sandbox", "teste", "nao-producao"]) expect(urlDaApi(env({ ASAAS_AMBIENTE: v })), v).toBe("https://api-sandbox.asaas.com/v3");
    expect(ambienteDaChave(env({ ASAAS_API_KEY: "$aact_prod_ficticia" }))).toBe("producao");
    expect(ambienteDaChave(env({ ASAAS_API_KEY: "$aact_hmlg_ficticia" }))).toBe("teste");
    expect(ambienteDaChave(env({ ASAAS_API_KEY: CHAVE }))).toBeNull();
    expect(urlDaApi(env({ ASAAS_API_URL: "https://outra.exemplo/v3/" }))).toBe("https://outra.exemplo/v3");
  });
});

describe("token do aviso", () => {
  it("confere só igual; sem token configurado, nada confere", () => {
    expect(tokenDoAvisoConfere("segredo-do-webhook", "segredo-do-webhook")).toBe(true);
    expect(tokenDoAvisoConfere("segredo-do-webhooK", "segredo-do-webhook")).toBe(false);
    expect(tokenDoAvisoConfere("curto", "segredo-do-webhook")).toBe(false);
    expect(tokenDoAvisoConfere(null, "segredo-do-webhook")).toBe(false);
    expect(tokenDoAvisoConfere("qualquer", "")).toBe(false);
    expect(tokenDoAvisoConfere("qualquer", undefined)).toBe(false);
  });
});

describe("Asaas de verdade (fetch falso)", () => {
  function falso(respostas: Record<string, { status?: number; corpo: unknown }>) {
    const pedidos: { url: string; metodo: string; cabecalhos: Record<string, string>; corpo: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const metodo = init.method ?? "GET";
      pedidos.push({ url, metodo, cabecalhos: init.headers as Record<string, string>, corpo: init.body ? JSON.parse(String(init.body)) : null });
      const chave = `${metodo} ${url.replace("https://api-sandbox.asaas.com/v3", "")}`;
      const r = respostas[chave] ?? { status: 404, corpo: { errors: [{ description: "não existe" }] } };
      return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
    }));
    return pedidos;
  }

  it("cliente e assinatura mensal sem cartão; a chave vai só no cabeçalho access_token", async () => {
    const pedidos = falso({
      "POST /customers": { corpo: { id: "cus_1" } },
      "POST /subscriptions": { corpo: { id: "sub_1" } },
      "GET /subscriptions/sub_1/payments?limit=100": { corpo: { data: [{ id: "pay_1", value: 149.9, dueDate: "2027-01-20", status: "PENDING", invoiceUrl: "https://sandbox.asaas.com/i/1" }] } },
    });
    const gw = gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!;
    expect((await gw.criarCliente({ nome: "Clima Total", cpfCnpj: "12345678000190", email: "c@x.exemplo", empresaId: "e1" })).id).toBe("cus_1");
    const r = await gw.criarAssinatura({ clienteId: "cus_1", valorCentavos: 14990, billingType: "CREDIT_CARD", primeiroVencimento: "2027-01-20", descricao: "Frivo - plano X", empresaId: "e1" });
    expect(r).toEqual({ id: "sub_1", cobrancas: [expect.objectContaining({ id: "pay_1", invoiceUrl: "https://sandbox.asaas.com/i/1" })] });
    const assinatura = pedidos.find((p) => p.url.endsWith("/subscriptions"))!;
    expect(assinatura.corpo).toEqual({ customer: "cus_1", billingType: "CREDIT_CARD", value: 149.9, nextDueDate: "2027-01-20", cycle: "MONTHLY", description: "Frivo - plano X", externalReference: "e1" });
    expect(JSON.stringify(pedidos.map((p) => p.corpo))).not.toMatch(/creditCard|holder|ccv|number/i);
    for (const p of pedidos) {
      expect(p.cabecalhos.access_token).toBe(CHAVE);
      expect(p.url).not.toContain(CHAVE);
      expect(JSON.stringify(p.corpo ?? {})).not.toContain(CHAVE);
    }
  });

  it("chave recusada: a empresa lê que a cobrança está indisponível, nunca o erro da chave", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    falso({ "POST /customers": { status: 401, corpo: { errors: [{ description: "A chave de API informada não pertence a este ambiente." }] } } });
    const e = await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.criarCliente({ nome: "X", cpfCnpj: "1", email: "x@x.exemplo", empresaId: "e1" }).catch((x) => x);
    expect(e).toBeInstanceOf(ErroAsaas);
    expect(e.message).toBe("A cobrança está indisponível agora. Tente de novo mais tarde.");
    expect(e.chaveRecusada).toBe(true);
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
    log.mockRestore();
  });

  it("troca de plano ou forma atualiza as faturas em aberto (updatePendingPayments)", async () => {
    const pedidos = falso({ "PUT /subscriptions/sub_1": { corpo: { id: "sub_1" } }, "GET /subscriptions/sub_1/payments?limit=100": { corpo: { data: [] } } });
    await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.atualizarAssinatura("sub_1", { valorCentavos: 29900, billingType: "BOLETO", descricao: "Frivo - plano Y" });
    expect(pedidos[0].corpo).toEqual({ billingType: "BOLETO", value: 299, description: "Frivo - plano Y", updatePendingPayments: true });
  });

  it("a fatura vencida passa à forma nova com o valor dela; se o Asaas recusar, a troca da assinatura vale", async () => {
    const vencida = { id: "pay_v", status: "OVERDUE", billingType: "CREDIT_CARD", value: 397, dueDate: "2027-02-02" };
    const aVencer = { id: "pay_a", status: "PENDING", billingType: "PIX", value: 697, dueDate: "2027-03-02" };
    const rotas = { "PUT /subscriptions/sub_1": { corpo: { id: "sub_1" } }, "GET /subscriptions/sub_1/payments?limit=100": { corpo: { data: [vencida, aVencer] } } };
    const troca = { valorCentavos: 69700, billingType: "PIX" as const, descricao: "Frivo - plano Completo" };
    const pedidos = falso({ ...rotas, "PUT /payments/pay_v": { corpo: { id: "pay_v" } } });
    const r = await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.atualizarAssinatura("sub_1", troca);
    expect(pedidos.map((p) => p.metodo)).toEqual(["PUT", "GET", "PUT"]);
    expect(pedidos[2].corpo).toEqual({ billingType: "PIX", value: 397, dueDate: "2027-02-02" });
    expect(r.cobrancas.map((c) => [c.id, c.billingType, c.value])).toEqual([["pay_v", "PIX", 397], ["pay_a", "PIX", 697]]);

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    falso({ ...rotas, "PUT /payments/pay_v": { status: 400, corpo: { errors: [{ description: "Recusada." }] } } });
    const r2 = await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.atualizarAssinatura("sub_1", troca);
    expect(r2.cobrancas[0]).toMatchObject({ id: "pay_v", billingType: "CREDIT_CARD" });
  });

  it("a lista de faturas pede 100 por página (sem limite, o Asaas devolve 10 e a fatura do 11º mês sumiria)", async () => {
    const pedidos = falso({ "GET /subscriptions/sub_1/payments?limit=100": { corpo: { data: [] } } });
    await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.cobrancasDaAssinatura("sub_1");
    expect(pedidos[0].url).toMatch(/\/subscriptions\/sub_1\/payments\?limit=100$/);
  });

  it("fim do desconto do cupom: a assinatura volta ao preço cheio sem mexer nas faturas em aberto; só as que vencem depois mudam", async () => {
    const pedidos = falso({ "PUT /subscriptions/sub_1": { corpo: { id: "sub_1" } }, "PUT /payments/pay_mar": { corpo: { id: "pay_mar" } } });
    await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.encerrarDesconto("sub_1", { valorCentavos: 69700, billingType: "PIX", descricao: "Frivo - plano Completo" },
      [{ id: "pay_mar", vencimento: "2027-03-10", billingType: "PIX" }]);
    expect(pedidos.map((p) => [p.metodo, p.url.replace(/^.*\/v3/, "")])).toEqual([["PUT", "/subscriptions/sub_1"], ["PUT", "/payments/pay_mar"]]);
    expect(pedidos[0].corpo).toEqual({ billingType: "PIX", value: 697, description: "Frivo - plano Completo", updatePendingPayments: false });
    expect(pedidos[1].corpo).toEqual({ billingType: "PIX", value: 697, dueDate: "2027-03-10" });
  });

  it("o desconto do cupom nunca vai no campo discount da assinatura (impede o Pix Automático): o valor já vai com desconto", async () => {
    const pedidos = falso({
      "POST /subscriptions": { corpo: { id: "sub_2" } }, "GET /subscriptions/sub_2/payments?limit=100": { corpo: { data: [] } },
      "PUT /subscriptions/sub_2": { corpo: { id: "sub_2" } }, "PUT /payments/pay_1": { corpo: { id: "pay_1" } },
    });
    const gw = gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!;
    await gw.criarAssinatura({ clienteId: "cus_1", valorCentavos: 55760, billingType: "PIX", primeiroVencimento: "2027-01-20", descricao: "Frivo - plano Completo", empresaId: "e1" });
    await gw.atualizarAssinatura("sub_2", { valorCentavos: 55760, billingType: "PIX", descricao: "Frivo - plano Completo" });
    await gw.encerrarDesconto("sub_2", { valorCentavos: 69700, billingType: "PIX", descricao: "Frivo - plano Completo" }, [{ id: "pay_1", vencimento: "2027-03-20", billingType: "PIX" }]);
    expect(pedidos.length).toBeGreaterThan(0);
    for (const p of pedidos) expect(JSON.stringify(p.corpo ?? {})).not.toMatch(/discount/i);
  });

  it("erro do Asaas vira mensagem sem a chave; cobrança que não existe mais = null", async () => {
    falso({ "POST /customers": { status: 400, corpo: { errors: [{ description: "O CPF/CNPJ informado é inválido." }] } } });
    const gw = gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!;
    await expect(gw.criarCliente({ nome: "X", cpfCnpj: "1", email: "x@x.exemplo", empresaId: "e1" })).rejects.toThrow("O CPF/CNPJ informado é inválido.");
    expect(await gw.cobranca("pay_sumiu")).toBeNull();
  });

  it("Asaas fora do ar: erro com mensagem amigável (nada de detalhe técnico)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.criarCliente({ nome: "X", cpfCnpj: "1", email: "x@x.exemplo", empresaId: "e1" }))
      .rejects.toThrow("Não foi possível falar com o Asaas agora.");
  });
});

describe("simulação", () => {
  it("nada sai para a rede; a fatura aponta para a página de pagamento simulada", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const gw = gatewayAsaas(env({}))!;
    expect(gw.modo).toBe("simulado");
    const { id: cli } = await gw.criarCliente({ nome: "X", cpfCnpj: "1", email: "x@x.exemplo", empresaId: "e1" });
    const r = await gw.criarAssinatura({ clienteId: cli, valorCentavos: 9900, billingType: "PIX", primeiroVencimento: "2027-01-20", descricao: "d", empresaId: "e1" });
    expect(r.id).toMatch(/^sim_sub_/);
    expect(r.cobrancas[0]).toMatchObject({ value: 99, dueDate: "2027-01-20", status: "PENDING", invoiceUrl: linkDaSimulacao(r.cobrancas[0].id) });
    expect(f).not.toHaveBeenCalled();
  });
});
