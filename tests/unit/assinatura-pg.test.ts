/**
 * Assinatura do Frivo em PostgreSQL real, pelas rotas de verdade, com o Asaas SIMULADO (nada sai para a rede).
 *
 *  - planos: só o dono do Frivo grava (o ADMIN de uma empresa recebe 403); valor vazio = a definir, não contratável;
 *  - teste grátis sem cartão; assinar cria a assinatura e a 1ª fatura com o link de pagamento (a página simulada);
 *    dois cliques não criam duas assinaturas; trocar a forma muda as faturas em aberto;
 *  - aviso do Asaas: sem o token certo, 401; pago destrava; o aviso repetido não é aplicado duas vezes; o aviso antigo
 *    que chega depois não desfaz o pagamento; cobrança que não é de assinatura do Frivo é só registrada; com o Asaas de
 *    verdade, a cobrança é relida lá antes de aplicar (o corpo forjado com o token não paga nada sozinho);
 *  - atraso: carência e somente leitura pelo calendário, sem apagar nada; a sessão ganha a marca (cookie regravado,
 *    sem derrubar ninguém) e a perde ao pagar;
 *  - isolamento: outra empresa não vê nem paga a fatura (404); quem não é administrador não abre a assinatura (403);
 *  - o dono isenta (a Termofrio) e dá teste; o cron sem o segredo: 401; em produção sem a chave, nada se assina.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assinatura_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-ficticio-do-webhook-de-teste";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (id: string, empresaId: string, role = "ADMIN") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes: {} } }; };

describe.skipIf(!URL_PG)("assinatura do Frivo (PostgreSQL real, Asaas simulado)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/assinatura/route");
  let rotaSim: typeof import("@/app/api/assinatura/simulacao/route");
  let rotaAviso: typeof import("@/app/api/webhooks/asaas/route");
  let rotaPlano: typeof import("@/app/api/admin/assinaturas/planos/[ordem]/route");
  let rotaDono: typeof import("@/app/api/admin/assinaturas/[empresaId]/route");
  let rotaPainel: typeof import("@/app/api/admin/assinaturas/route");
  let rotaCron: typeof import("@/app/api/cron/assinaturas/route");
  let srv: typeof import("@/lib/assinatura/servidor");
  let sessaoAtiva: typeof import("@/lib/sessao-ativa");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/assinatura/route");
    rotaSim = await import("@/app/api/assinatura/simulacao/route");
    rotaAviso = await import("@/app/api/webhooks/asaas/route");
    rotaPlano = await import("@/app/api/admin/assinaturas/planos/[ordem]/route");
    rotaDono = await import("@/app/api/admin/assinaturas/[empresaId]/route");
    rotaPainel = await import("@/app/api/admin/assinaturas/route");
    rotaCron = await import("@/app/api/cron/assinaturas/route");
    srv = await import("@/lib/assinatura/servidor");
    sessaoAtiva = await import("@/lib/sessao-ativa");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda (fictícia)", nomeFantasia: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@climatotal.exemplo" },
      { id: "e2", nome: "Outra Refrigeração (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.exemplo" },
      { id: "eCasa", nome: "Empresa da casa (fictícia)", cnpj: "11.222.333/0001-44", email: "casa@casa.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Marina", email: "marina@climatotal.exemplo", senha: "x", role: "ADMIN" },
      { id: "uOp", empresaId: "e1", nome: "Rui", email: "rui@climatotal.exemplo", senha: "x", role: "OPERADOR" },
      { id: "uAdm2", empresaId: "e2", nome: "Otávio", email: "otavio@outra.exemplo", senha: "x", role: "ADMIN" },
      { id: "uDono", empresaId: "eCasa", nome: "Dono", email: "dono@casa.exemplo", senha: "x", role: "SUPER_ADMIN" },
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { vi.useRealTimers(); delete process.env.ASAAS_API_KEY; como("uAdm", "e1"); });

  const json = async (res: Response) => ({ status: res.status, d: await res.json() });
  const post = async (corpo: object) => json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify(corpo) })));
  const tela = async () => json(await rota.GET());
  const plano = async (ordem: number, corpo: object) => json(await rotaPlano.PUT(
    new NextRequest(`http://localhost/api/admin/assinaturas/planos/${ordem}`, { method: "PUT", body: JSON.stringify(corpo) }), { params: Promise.resolve({ ordem: String(ordem) }) }));
  const dono = async (empresaId: string, corpo: object) => json(await rotaDono.PATCH(
    new NextRequest(`http://localhost/api/admin/assinaturas/${empresaId}`, { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ empresaId }) }));
  const aviso = async (corpo: object, token: string | null = TOKEN) => json(await rotaAviso.POST(new NextRequest("http://localhost/api/webhooks/asaas", {
    method: "POST", body: JSON.stringify(corpo), headers: token ? { "asaas-access-token": token } : {},
  })));
  const simular = async (cobranca: string, resultado: string) => json(await rotaSim.POST(new NextRequest("http://localhost/api/assinatura/simulacao", { method: "POST", body: JSON.stringify({ cobranca, resultado }) })));
  const quando = (s: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(s)); };

  it("planos: só o dono do Frivo grava; valor vazio = a definir (não contratável); no máximo 2", async () => {
    expect((await plano(1, { nome: "Essencial", valor: "149,90", diasTeste: 14 })).status).toBe(403); // ADMIN de empresa
    como("uDono", "eCasa", "SUPER_ADMIN");
    expect((await plano(1, { nome: "E", valor: "x", diasTeste: 200 })).d.erros).toEqual({ nome: expect.any(String), valor: expect.any(String), diasTeste: expect.any(String) });
    expect((await plano(3, { nome: "Terceiro", valor: "1", diasTeste: 0 })).status).toBe(404);
    expect((await plano(1, { nome: "Essencial", valor: "", diasTeste: 14 })).d.plano).toMatchObject({ ordem: 1, valorCentavos: null, diasTeste: 14 });
    expect((await plano(2, { nome: "Completo", valor: "299,00", diasTeste: 0 })).d.plano.valorCentavos).toBe(29900);
    const p1 = await prisma.planoFrivo.findFirst({ where: { ordem: 1 } });
    expect((await dono("e1", { acao: "iniciar-teste", planoId: p1.id })).d.erro).toBe("Este plano ainda não está disponível.");
    await plano(1, { nome: "Essencial", valor: "149,90", diasTeste: 14 });
  });

  it("só o administrador da empresa abre a assinatura", async () => {
    como("uOp", "e1", "OPERADOR");
    expect((await tela()).status).toBe(403);
    expect((await post({ acao: "teste" })).status).toBe(403);
    sessao.atual = null;
    expect((await tela()).status).toBe(401);
  });

  it("teste grátis sem cartão; assinar cria a 1ª fatura (vence no último dia do teste) com o link de pagamento", async () => {
    quando("2027-01-05T13:00:00Z");
    // Sem linha (quem já usa o Frivo): a tela não existe; o teste grátis vem do dono do Frivo
    expect((await tela()).status).toBe(404);
    const [p1, p2] = await prisma.planoFrivo.findMany({ orderBy: { ordem: "asc" } });
    como("uDono", "eCasa", "SUPER_ADMIN");
    expect((await dono("e1", { acao: "iniciar-teste", planoId: p1.id })).status).toBe(200);
    como("uAdm", "e1");
    const t1 = await tela();
    expect(t1.d).toMatchObject({ modo: "simulado", rotulo: "Teste grátis", assinatura: { situacao: "TESTE", testeAte: "2027-01-18", assinou: false }, estado: { diasDeTeste: 14 }, cobrancas: [] });
    expect((await post({ acao: "teste", planoId: p1.id })).d.erro).toBe("A empresa já tem assinatura.");
    expect((await post({ acao: "teste", planoId: p2.id })).status).toBe(409);
    expect((await post({ acao: "assinar", planoId: p1.id, forma: "DINHEIRO" })).d.erro).toBe("Escolha a forma de pagamento.");

    const t2 = await post({ acao: "assinar", planoId: p1.id, forma: "CARTAO" });
    expect(t2.status).toBe(200);
    expect(t2.d).toMatchObject({ rotulo: "Teste grátis", assinatura: { situacao: "ATIVA", formaPagamento: "CARTAO", assinou: true, valorCentavos: 14990 } });
    expect(t2.d.cobrancas).toEqual([expect.objectContaining({ valorCentavos: 14990, vencimento: "2027-01-18", situacao: "PENDENTE", forma: "CARTAO", link: expect.stringMatching(/^\/assinatura\/simulacao\/sim_pay_/) })]);
    const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "e1" } });
    expect(a.asaasClienteId).toMatch(/^sim_cus_/);
    expect(a.asaasAssinaturaId).toMatch(/^sim_sub_/);
    expect(a.assinandoEm).toBeNull();

    // Trocar a forma: mesma assinatura, a fatura em aberto passa a ser Pix
    const t3 = await post({ acao: "assinar", planoId: p1.id, forma: "PIX" });
    expect(t3.d.cobrancas).toHaveLength(1);
    expect(t3.d.cobrancas[0].forma).toBe("PIX");
    expect((await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "e1" } })).asaasAssinaturaId).toBe(a.asaasAssinaturaId);
  });

  it("dois cliques ao mesmo tempo: um só assina (a trava), o outro espera", async () => {
    como("uDono", "eCasa", "SUPER_ADMIN");
    expect((await dono("e2", { acao: "ligar-cobranca" })).status).toBe(200);
    como("uAdm2", "e2");
    const planoId = (await tela()).d.planos[0].id;
    const [r1, r2] = await Promise.all([post({ acao: "assinar", planoId, forma: "BOLETO" }), post({ acao: "assinar", planoId, forma: "BOLETO" })]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await prisma.cobrancaFrivo.count({ where: { empresaId: "e2" } })).toBe(1);
  });

  it("aviso do Asaas: sem o token certo, 401; corpo que não é aviso, ignorado", async () => {
    expect((await aviso({ id: "evt_x", event: "PAYMENT_RECEIVED" }, null)).status).toBe(401);
    expect((await aviso({ id: "evt_x", event: "PAYMENT_RECEIVED" }, "token-errado")).status).toBe(401);
    const antes = process.env.ASAAS_WEBHOOK_TOKEN;
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    expect((await aviso({ id: "evt_x", event: "PAYMENT_RECEIVED" }, "")).status).toBe(401);
    process.env.ASAAS_WEBHOOK_TOKEN = antes;
    expect((await aviso({ qualquer: 1 })).d).toEqual({ ok: true, resultado: "ignorado" });
    expect(await prisma.avisoAsaas.count({ where: { eventoId: "evt_x" } })).toBe(0);
  });

  it("atraso: carência com aviso, depois somente leitura; pagou, destrava; o aviso repetido e o antigo não estragam nada", async () => {
    const cobranca = await prisma.cobrancaFrivo.findFirst({ where: { empresaId: "e1" }, include: { assinatura: true } });
    const corpo = (id: string, event: string, status: string) => ({
      id, event, payment: { id: cobranca.asaasCobrancaId, subscription: cobranca.assinatura.asaasAssinaturaId, value: 149.9, dueDate: "2027-01-18", status, billingType: "PIX", paymentDate: status === "RECEIVED" ? "2027-01-30" : null },
    });

    quando("2027-01-20T13:00:00Z"); // 2 dias depois do vencimento (18)
    expect((await tela()).d).toMatchObject({ rotulo: "Em atraso", estado: { fase: "CARENCIA", diasAtraso: 2, diasAteLeitura: 6 } });
    expect((await srv.estadoDaEmpresa("e1")).estado.fase).toBe("CARENCIA");
    expect((await aviso(corpo("evt_venceu", "PAYMENT_OVERDUE", "OVERDUE"))).d.resultado).toBe("aplicado");

    quando("2027-01-26T13:00:00Z"); // 8 dias: somente leitura
    expect((await tela()).d.estado.fase).toBe("LEITURA");
    // A sessão de quem já está logado ganha a marca e o cookie é regravado, sem encerrar a sessão
    const token = await sessaoAtiva.conferirTokenAtivo({ id: "uAdm", empresaId: "e1", role: "ADMIN", permissoes: {}, fs: undefined } as any, false);
    expect(token).toMatchObject({ assinaturaBloqueada: true, acessoMudou: true });
    // Nada foi apagado: a assinatura e a fatura continuam lá
    expect(await prisma.cobrancaFrivo.count({ where: { empresaId: "e1" } })).toBe(1);

    quando("2027-01-30T13:00:00Z");
    expect((await aviso(corpo("evt_pago", "PAYMENT_RECEIVED", "RECEIVED"))).d.resultado).toBe("aplicado");
    expect((await aviso(corpo("evt_pago", "PAYMENT_RECEIVED", "RECEIVED"))).d.resultado).toBe("repetido");
    // O "atualizada" antigo (ainda PENDING) chega depois do pagamento: a fatura continua paga
    expect((await aviso(corpo("evt_antigo", "PAYMENT_UPDATED", "PENDING"))).d.resultado).toBe("aplicado");
    const t = await tela();
    expect(t.d.estado.fase).toBe("EM_DIA");
    expect(t.d.cobrancas[0]).toMatchObject({ situacao: "PAGA" });
    expect(await prisma.avisoAsaas.count({ where: { eventoId: "evt_pago" } })).toBe(1);
    const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "e1" } });
    expect(a.primeiroPagamentoEm).not.toBeNull();
    const depois = await sessaoAtiva.conferirTokenAtivo({ id: "uAdm", empresaId: "e1", role: "ADMIN", permissoes: {}, assinaturaBloqueada: true } as any, false);
    expect(depois).toMatchObject({ assinaturaBloqueada: false, acessoMudou: true });
  });

  it("aviso de cobrança que não é de assinatura do Frivo: registrado, sem mexer em nada", async () => {
    const r = await aviso({ id: "evt_avulsa", event: "PAYMENT_RECEIVED", payment: { id: "pay_avulsa", subscription: null, value: 10, dueDate: "2027-01-01", status: "RECEIVED" } });
    expect(r.d.resultado).toBe("desconhecido");
    expect(await prisma.cobrancaFrivo.count({ where: { asaasCobrancaId: "pay_avulsa" } })).toBe(0);
    expect((await prisma.avisoAsaas.findUnique({ where: { eventoId: "evt_avulsa" } })).processadoEm).not.toBeNull();
  });

  it("a fatura do mês seguinte chega pelo aviso (PAYMENT_CREATED) e fica ligada à assinatura certa", async () => {
    const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "e1" } });
    await aviso({ id: "evt_nova", event: "PAYMENT_CREATED", payment: { id: "pay_fev", subscription: a.asaasAssinaturaId, value: 149.9, dueDate: "2027-02-18", status: "PENDING", billingType: "BOLETO", invoiceUrl: "https://sandbox.asaas.com/i/fev" } });
    expect(await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: "pay_fev" } })).toMatchObject({ empresaId: "e1", assinaturaId: a.id, situacao: "PENDENTE", forma: "BOLETO" });
  });

  it("com o Asaas de verdade, a cobrança é relida lá: o corpo dizendo 'paga' não paga sozinho", async () => {
    const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "e1" } });
    const corpo = { id: "evt_forjado", evento: "PAYMENT_RECEIVED", cobranca: { id: "pay_fev", subscription: a.asaasAssinaturaId, value: 149.9, dueDate: "2027-02-18", status: "RECEIVED" } };
    const lidas: string[] = [];
    const r = await srv.processarAviso(corpo, async (id) => { lidas.push(id); return { id, value: 149.9, dueDate: "2027-02-18", status: "PENDING" }; });
    expect(lidas).toEqual(["pay_fev"]);
    expect(r).toEqual({ resultado: "aplicado", situacao: "PENDENTE" });
    expect((await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: "pay_fev" } })).situacao).toBe("PENDENTE");
    // Removida no Asaas (não existe mais): cancelada
    await srv.processarAviso({ id: "evt_sumiu", evento: "PAYMENT_UPDATED", cobranca: { id: "pay_fev", subscription: a.asaasAssinaturaId, value: 149.9, dueDate: "2027-02-18", status: "PENDING" } }, async () => null);
    expect((await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: "pay_fev" } })).situacao).toBe("CANCELADA");
  });

  it("isolamento: outra empresa não vê nem paga a fatura (simulação)", async () => {
    const c = await prisma.cobrancaFrivo.findFirst({ where: { empresaId: "e2" } });
    como("uAdm", "e1");
    expect((await simular(c.asaasCobrancaId, "PAGA")).status).toBe(404);
    expect((await tela()).d.cobrancas.some((x: any) => x.id === c.id)).toBe(false);
    expect(await srv.cobrancaDaSimulacao("e1", c.asaasCobrancaId)).toBeNull();
    como("uAdm2", "e2");
    expect((await simular(c.asaasCobrancaId, "QUALQUER")).status).toBe(400);
    expect((await simular(c.asaasCobrancaId, "PAGA")).d.resultado).toBe("aplicado");
    expect((await tela()).d.cobrancas[0].situacao).toBe("PAGA");
  });

  it("dono do Frivo: isenta (a empresa da casa), tira a isenção, dá teste; o ADMIN de empresa não entra", async () => {
    expect((await json(await rotaPainel.GET())).status).toBe(403);
    expect((await dono("eCasa", { acao: "isentar" })).status).toBe(403);
    como("uDono", "eCasa", "SUPER_ADMIN");
    quando("2027-01-30T13:00:00Z");
    const p = await dono("eCasa", { acao: "isentar" });
    expect(p.d.linhas.find((l: any) => l.empresaId === "eCasa")).toMatchObject({ fase: "ISENTA", rotulo: "Isenta" });
    expect(p.d.resumo).toMatchObject({ isentas: 1, pagantes: 2, mrrCentavos: 14990 + 14990 });
    expect((await dono("eCasa", { acao: "iniciar-teste", planoId: p.d.planos[0].id })).d.erro).toBe("Tire a isenção antes.");
    await dono("eCasa", { acao: "tirar-isencao" });
    const t = await dono("eCasa", { acao: "iniciar-teste", planoId: p.d.planos[0].id });
    expect(t.d.linhas.find((l: any) => l.empresaId === "eCasa")).toMatchObject({ fase: "TESTE", testeAte: "2027-02-12" });
    expect((await dono("e1", { acao: "iniciar-teste", planoId: p.d.planos[0].id })).d.erro).toBe("A empresa já assinou.");
    expect((await dono("nao-existe", { acao: "isentar" })).status).toBe(404);
    expect((await dono("e1", { acao: "apagar" })).status).toBe(400);
    // Isenta não assina
    await dono("eCasa", { acao: "isentar" });
    como("uDono", "eCasa", "SUPER_ADMIN");
    expect((await post({ acao: "assinar", planoId: p.d.planos[0].id, forma: "PIX" })).status).toBe(404); // isenta: a tela nem existe
  });

  it("em produção sem a chave: a assinatura não existe para a empresa (404); o cron sem o segredo: 401", async () => {
    const env = process.env as Record<string, string | undefined>;
    const antes = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      await prisma.empresa.create({ data: { id: "e3", nome: "Terceira (fictícia)", cnpj: "55.666.777/0001-88", email: "t@t.exemplo" } });
      como("uX", "e3");
      const planoId = (await prisma.planoFrivo.findFirst({ where: { ordem: 1 } })).id;
      expect((await tela()).status).toBe(404);
      expect((await post({ acao: "teste", planoId })).status).toBe(404);
      expect((await post({ acao: "assinar", planoId, forma: "PIX" })).status).toBe(404);
      // Nem a empresa que já tinha a cobrança ligada (e1) vê a tela sem a chave
      como("uAdm", "e1");
      expect((await tela()).status).toBe(404);
      como("uX", "e3");
      expect(await prisma.assinaturaFrivo.count({ where: { empresaId: "e3" } })).toBe(0);
      expect((await simular("qualquer", "PAGA")).status).toBe(404);
    } finally {
      env.NODE_ENV = antes;
    }
    expect((await rotaCron.GET(new NextRequest("http://localhost/api/cron/assinaturas"))).status).toBe(401);
    process.env.CRON_SECRET = "segredo-do-cron-de-teste";
    const r = await json(await rotaCron.GET(new NextRequest("http://localhost/api/cron/assinaturas", { headers: { authorization: "Bearer segredo-do-cron-de-teste" } })));
    expect(r.d).toMatchObject({ ok: true, modo: "simulado", assinaturas: 0 });
  });
});
