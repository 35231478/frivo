/**
 * Assinatura do Frivo: a conversa com o Asaas sem rede (fetch trocado por um falso). Os modos (real só com a chave;
 * sem chave, simulado fora de produção e desligado em produção), o sandbox como padrão, o token do aviso e os pedidos
 * que o Frivo faz ao Asaas: sem dado de cartão, a chave só no cabeçalho, nunca na mensagem de erro.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { gatewayAsaas, linkDaSimulacao, modoAsaas, tokenDoAvisoConfere, urlDaApi } from "@/lib/assinatura/asaas";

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
      "GET /subscriptions/sub_1/payments": { corpo: { data: [{ id: "pay_1", value: 149.9, dueDate: "2027-01-20", status: "PENDING", invoiceUrl: "https://sandbox.asaas.com/i/1" }] } },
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

  it("troca de plano ou forma atualiza as faturas em aberto (updatePendingPayments)", async () => {
    const pedidos = falso({ "POST /subscriptions/sub_1": { corpo: { id: "sub_1" } }, "GET /subscriptions/sub_1/payments": { corpo: { data: [] } } });
    await gatewayAsaas(env({ ASAAS_API_KEY: CHAVE }))!.atualizarAssinatura("sub_1", { valorCentavos: 29900, billingType: "BOLETO", descricao: "Frivo - plano Y" });
    expect(pedidos[0].corpo).toEqual({ billingType: "BOLETO", value: 299, description: "Frivo - plano Y", updatePendingPayments: true });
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
