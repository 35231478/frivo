/**
 * A assinatura do Frivo contra um Asaas FALSO (tests/unit/helpers/asaas-falso): o Frivo usa o cliente real da API, como
 * se houvesse a chave, e o "Asaas" é um servidor local em memória. PostgreSQL real, pelas rotas de verdade, com o relógio
 * andando pelo calendário de Brasília. Prova, empresa por empresa (todas fictícias):
 *  - Pix, boleto e cartão; aviso repetido, fora de ordem e forjado; cartão recusado e nova tentativa;
 *  - atraso: carência, somente leitura e a volta ao pagar; aviso perdido corrigido pela conferência diária;
 *  - estorno e contestação (a fatura estornada não trava ninguém; a contestação ganha volta a paga);
 *  - troca de plano no meio do mês (sem fatura a mais); cancelamento (pelo painel e no Asaas) e a volta;
 *  - cupom vencido; Fundadores com 60 dias e o preço garantido por 12 meses; a 11ª empresa sem vaga;
 *  - nenhuma cobrança em dobro: resposta perdida do Asaas, listagem que falha, dois cliques, cliente criado duas vezes.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { AsaasFalso } from "./helpers/asaas-falso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_asaas_falso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-ficticio-do-webhook-de-teste";
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (id: string, empresaId: string, role = "ADMIN") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes: {} } }; };

describe.skipIf(!URL_PG)("assinatura do Frivo contra o Asaas falso (PostgreSQL real)", () => {
  let prisma: any;
  let asaas: AsaasFalso;
  let rota: typeof import("@/app/api/assinatura/route");
  let rotaAviso: typeof import("@/app/api/webhooks/asaas/route");
  let rotaDono: typeof import("@/app/api/admin/assinaturas/[empresaId]/route");
  let rotaCron: typeof import("@/app/api/cron/assinaturas/route");
  let srv: typeof import("@/lib/assinatura/servidor");
  let sessaoAss: typeof import("@/lib/assinatura/acesso-sessao");
  let regras: typeof import("@/lib/assinatura/regras");
  let PE = "", PC = "";
  let nEmpresas = 0;

  beforeAll(async () => {
    asaas = await new AsaasFalso().iniciar();
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
    process.env.CRON_SECRET = "segredo-ficticio-do-cron";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/assinatura/route");
    rotaAviso = await import("@/app/api/webhooks/asaas/route");
    rotaDono = await import("@/app/api/admin/assinaturas/[empresaId]/route");
    rotaCron = await import("@/app/api/cron/assinaturas/route");
    srv = await import("@/lib/assinatura/servidor");
    sessaoAss = await import("@/lib/assinatura/acesso-sessao");
    regras = await import("@/lib/assinatura/regras");
    await prisma.empresa.create({ data: { id: "eCasa", nome: "Frivo (fictícia)", cnpj: "11.111.111/0001-11", email: "casa@frivo.exemplo" } });
    await prisma.usuario.create({ data: { id: "uDono", empresaId: "eCasa", nome: "Dono", email: "dono@frivo.exemplo", senha: "x", role: "SUPER_ADMIN" } });
    PE = (await prisma.planoFrivo.create({ data: { ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 } })).id;
    PC = (await prisma.planoFrivo.create({ data: { ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, frivoIa: true, licitacoes: true } })).id;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await asaas?.parar();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => {
    process.env.ASAAS_API_KEY = "chave-ficticia-de-teste";
    process.env.ASAAS_API_URL = asaas.url;
  });

  /* ── Ajudantes ── */
  const dia = (d: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${d}T15:00:00.000Z`)); };
  async function empresa(id: string) {
    nEmpresas++;
    const n = String(nEmpresas).padStart(3, "0");
    await prisma.empresa.create({ data: { id, nome: `${id} Climatização Ltda (fictícia)`, cnpj: `90.${n}.000/0001-${n.slice(1)}`, email: `${id.toLowerCase()}@ficticia.exemplo` } });
    await prisma.usuario.create({ data: { id: `u_${id}`, empresaId: id, nome: `Adm ${id}`, email: `adm.${id.toLowerCase()}@ficticia.exemplo`, senha: "x", role: "ADMIN" } });
    return id;
  }
  const json = async (res: Response) => ({ status: res.status, d: await res.json() });
  async function cliente(empresaId: string, corpo: object) {
    como(`u_${empresaId}`, empresaId);
    return json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify(corpo) })));
  }
  async function dono(empresaId: string, corpo: object) {
    como("uDono", "eCasa", "SUPER_ADMIN");
    return json(await rotaDono.PATCH(new NextRequest(`http://localhost/api/admin/assinaturas/${empresaId}`, { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ empresaId }) }));
  }
  const aviso = async (corpo: object) => json(await rotaAviso.POST(new NextRequest("http://localhost/api/webhooks/asaas", {
    method: "POST", body: JSON.stringify(corpo), headers: { "asaas-access-token": TOKEN },
  })));
  const cron = async () => json(await rotaCron.GET(new NextRequest("http://localhost/api/cron/assinaturas", { headers: { authorization: "Bearer segredo-ficticio-do-cron" } })));
  const ass = (empresaId: string) => prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  const faturas = (empresaId: string) => prisma.cobrancaFrivo.findMany({ where: { empresaId }, orderBy: { vencimento: "asc" } });
  async function fase(empresaId: string) {
    const e = await srv.estadoDaEmpresa(empresaId, new Date());
    const s = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, ...sessaoAss.ASSINATURA_DA_SESSAO });
    return { fase: e.estado.fase, bloqueada: sessaoAss.assinaturaBloqueadaDe(s, new Date()) };
  }
  const subDa = async (empresaId: string) => (await ass(empresaId))!.asaasAssinaturaId as string;
  /** Liga a cobrança (pelo painel do dono) e assina pela tela da empresa. */
  async function assinarDo(empresaId: string, planoId: string, forma: "PIX" | "BOLETO" | "CARTAO", extra: object = {}) {
    if (!(await ass(empresaId))) expect((await dono(empresaId, { acao: "ligar-cobranca" })).status).toBe(200);
    return cliente(empresaId, { acao: "assinar", planoId, forma, ...extra });
  }

  /* ── Pix ── */
  it("Pix: assina, paga, o aviso repetido não aplica duas vezes, o antigo não desfaz e o forjado não paga", async () => {
    dia("2027-03-01");
    const e = await empresa("ePix");
    const r = await assinarDo(e, PC, "PIX");
    expect(r.status).toBe(200);
    const sub = await subDa(e);
    expect(asaas.ativasDa(e)).toHaveLength(1);
    const [pay] = asaas.cobrancasDa(sub);
    expect(pay).toMatchObject({ value: 697, dueDate: "2027-03-01", billingType: "PIX" });
    expect((await faturas(e)).map((f: any) => [f.situacao, f.valorCentavos, f.forma])).toEqual([["PENDENTE", 69700, "PIX"]]);

    asaas.pagar(pay.id, "2027-03-01");
    const evento = asaas.aviso("PAYMENT_RECEIVED", pay.id, "evt_pix_pago");
    expect((await aviso(evento)).d.resultado).toBe("aplicado");
    expect((await aviso(evento)).d.resultado).toBe("repetido");
    // O "criada" (ainda a vencer) que chega depois do pagamento não desfaz: o Frivo relê a cobrança no Asaas
    expect((await aviso(asaas.aviso("PAYMENT_CREATED", pay.id, undefined, { status: "PENDING", paymentDate: null }))).d.resultado).toBe("aplicado");
    expect((await faturas(e))[0].situacao).toBe("PAGA");
    expect((await ass(e))!.primeiroPagamentoEm).not.toBeNull();

    // Mês seguinte: o aviso forjado (com o token, dizendo "recebida") não paga o que o Asaas diz que está em aberto
    const prox = asaas.gerarProxima(sub);
    await aviso(asaas.aviso("PAYMENT_CREATED", prox.id));
    await aviso(asaas.aviso("PAYMENT_RECEIVED", prox.id, undefined, { status: "RECEIVED", paymentDate: "2027-04-01" }));
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA", "PENDENTE"]);
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    expect(asaas.contar("POST", "/subscriptions")).toBe(1);
  });

  /* ── Boleto e atraso ── */
  it("boleto: vence, carência de 7 dias, somente leitura no 8º e destrava ao pagar; o aviso perdido a conferência diária corrige", async () => {
    dia("2027-03-01");
    const e = await empresa("eBoleto");
    expect((await assinarDo(e, PE, "BOLETO")).status).toBe(200);
    const sub = await subDa(e);
    const [bol] = asaas.cobrancasDa(sub);
    expect(bol).toMatchObject({ value: 397, billingType: "BOLETO" });

    dia("2027-03-02");
    asaas.mudar(bol.id, "OVERDUE");
    await aviso(asaas.aviso("PAYMENT_OVERDUE", bol.id));
    expect((await faturas(e))[0].situacao).toBe("VENCIDA");
    expect(await fase(e)).toEqual({ fase: "CARENCIA", bloqueada: false });
    dia("2027-03-08");
    expect(await fase(e)).toEqual({ fase: "CARENCIA", bloqueada: false });
    dia("2027-03-09");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    // Bloqueada, a empresa ainda abre a assinatura para pagar (a fatura com o link de pagamento)
    como(`u_${e}`, e);
    const t = await json(await rota.GET());
    expect(t.status).toBe(200);
    expect(t.d.cobrancas[0]).toMatchObject({ situacao: "VENCIDA", link: bol.invoiceUrl });

    asaas.pagar(bol.id, "2027-03-09");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", bol.id));
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });

    // Abril: o boleto é pago no vencimento, mas o aviso se perde. Na carência ninguém trava; a conferência diária corrige
    const abr = asaas.gerarProxima(sub);
    await aviso(asaas.aviso("PAYMENT_CREATED", abr.id));
    dia("2027-04-03");
    asaas.pagar(abr.id, "2027-04-01");
    expect(await fase(e)).toEqual({ fase: "CARENCIA", bloqueada: false });
    const c = await cron();
    expect(c.status).toBe(200);
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA", "PAGA"]);
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  /* ── Cartão ── */
  it("cartão recusado: a fatura continua a vencer, ninguém trava na carência; a nova tentativa paga a mesma fatura (sem outra)", async () => {
    dia("2027-03-01");
    const e = await empresa("eCartao");
    expect((await assinarDo(e, PC, "CARTAO")).status).toBe(200);
    const sub = await subDa(e);
    const [pay] = asaas.cobrancasDa(sub);
    expect(pay.billingType).toBe("CREDIT_CARD");
    expect((await aviso(asaas.aviso("PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", pay.id))).d.resultado).toBe("aplicado");
    expect((await faturas(e))[0].situacao).toBe("PENDENTE");
    dia("2027-03-03");
    expect(await fase(e)).toEqual({ fase: "CARENCIA", bloqueada: false });
    asaas.pagar(pay.id, "2027-03-03", "CONFIRMED");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", pay.id));
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    asaas.pagar(pay.id, "2027-03-03", "RECEIVED");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", pay.id));
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA"]);
    expect(asaas.cobrancasDa(sub)).toHaveLength(1);
    expect(asaas.ativasDa(e)).toHaveLength(1);
  });

  /* ── Estorno e contestação ── */
  it("estorno e contestação: a fatura estornada não trava; a contestação ganha volta a paga", async () => {
    dia("2027-03-01");
    const e = await empresa("eEstorno");
    expect((await assinarDo(e, PC, "CARTAO")).status).toBe(200);
    const sub = await subDa(e);
    const [mar] = asaas.cobrancasDa(sub);
    asaas.pagar(mar.id, "2027-03-01", "CONFIRMED");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", mar.id));
    asaas.mudar(mar.id, "REFUNDED");
    await aviso(asaas.aviso("PAYMENT_REFUNDED", mar.id));
    expect((await faturas(e))[0].situacao).toBe("ESTORNADA");
    dia("2027-03-20");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    // Não trava, mas o dono vê no painel (a data de gravação é a do relógio real do banco)
    const painel = async () => srv.painelDoDono(new Date(vi.getRealSystemTime()));
    let p = await painel();
    expect(p.linhas.find((l: any) => l.empresaId === e)!.estorno).toMatchObject({ tipo: "ESTORNO", valorCentavos: 69700 });
    expect(p.resumo.estornos).toBeGreaterThanOrEqual(1);

    const abr = asaas.gerarProxima(sub);
    dia("2027-04-01");
    asaas.pagar(abr.id, "2027-04-01", "CONFIRMED");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", abr.id));
    asaas.mudar(abr.id, "CHARGEBACK_REQUESTED");
    await aviso(asaas.aviso("PAYMENT_CHARGEBACK_REQUESTED", abr.id));
    asaas.mudar(abr.id, "AWAITING_CHARGEBACK_REVERSAL");
    await aviso(asaas.aviso("PAYMENT_AWAITING_CHARGEBACK_REVERSAL", abr.id));
    dia("2027-04-20");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    p = await painel();
    expect(p.linhas.find((l: any) => l.empresaId === e)!.estorno).toMatchObject({ tipo: "CONTESTACAO" });
    asaas.pagar(abr.id, "2027-04-01", "RECEIVED");
    await aviso(asaas.aviso("PAYMENT_UPDATED", abr.id));
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["ESTORNADA", "PAGA"]);
  });

  /* ── Troca de plano ── */
  it("troca de plano no meio do mês: o mês pago fica como está, a próxima fatura vem no plano novo, sem fatura a mais", async () => {
    dia("2027-03-01");
    const e = await empresa("eTroca");
    expect((await assinarDo(e, PC, "PIX")).status).toBe(200);
    const sub = await subDa(e);
    const [mar] = asaas.cobrancasDa(sub);
    asaas.pagar(mar.id, "2027-03-01");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", mar.id));
    dia("2027-03-15");
    expect((await cliente(e, { acao: "assinar", planoId: PE, forma: "PIX" })).status).toBe(200);
    expect(asaas.assinaturas.get(sub)!.value).toBe(397);
    expect(asaas.cobrancasDa(sub).map((c) => [c.value, c.status])).toEqual([[697, "RECEIVED"]]);
    expect((await ass(e))!.valorCentavos).toBe(39700);
    const abr = asaas.gerarProxima(sub);
    expect(abr.value).toBe(397);
    // Voltar ao Completo com a fatura de abril em aberto: muda essa fatura, não cria outra
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    expect(asaas.cobrancasDa(sub).map((c) => [c.value, c.status])).toEqual([[697, "RECEIVED"], [697, "PENDING"]]);
    expect((await faturas(e)).map((f: any) => [f.situacao, f.valorCentavos])).toEqual([["PAGA", 69700], ["PENDENTE", 69700]]);
    expect(asaas.ativasDa(e)).toHaveLength(1);
    expect(await prisma.assinaturaFrivoEvento.count({ where: { empresaId: e, tipo: "TROCA_PLANO" } })).toBe(2);
  });

  /* ── Cancelamento ── */
  it("cancelamento pelo painel: para de cobrar no Asaas, usa até o fim do mês pago, depois somente leitura; assinar de novo volta", async () => {
    dia("2027-03-01");
    const e = await empresa("eCancela");
    expect((await assinarDo(e, PC, "PIX")).status).toBe(200);
    const sub = await subDa(e);
    const [mar] = asaas.cobrancasDa(sub);
    asaas.pagar(mar.id, "2027-03-01");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", mar.id));
    const abr = asaas.gerarProxima(sub);
    await aviso(asaas.aviso("PAYMENT_CREATED", abr.id));

    dia("2027-03-10");
    const r = await dono(e, { acao: "cancelar" });
    expect(r.status).toBe(200);
    expect(asaas.contar("DELETE", `/subscriptions/${sub}`)).toBe(1);
    expect(asaas.assinaturas.get(sub)!.deleted).toBe(true);
    const a = await ass(e);
    expect(a).toMatchObject({ situacao: "CANCELADA", asaasAssinaturaId: null });
    expect(a!.acessoAte.toISOString().slice(0, 10)).toBe("2027-03-31");
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA", "CANCELADA"]);
    // O aviso da remoção que o Asaas manda depois não muda nada
    await aviso(asaas.aviso("PAYMENT_DELETED", abr.id));
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA", "CANCELADA"]);
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    expect((await dono(e, { acao: "cancelar" })).status).toBe(409);

    dia("2027-03-31");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    dia("2027-04-01");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    // A recusa de gravar diz "cancelada", não "pendente"
    const sCancelada = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: e }, ...sessaoAss.ASSINATURA_DA_SESSAO });
    expect(sessaoAss.assinaturaCanceladaDe(sCancelada, new Date())).toBe(true);
    const est = (await srv.estadoDaEmpresa(e, new Date())).estado;
    expect(regras.textoDaFaixa(est, null)).toBe(regras.MENSAGEM_ASSINATURA_CANCELADA);

    // Assina de novo: uma assinatura nova no Asaas (a antiga continua removida), o uso volta
    dia("2027-04-05");
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    const nova = await subDa(e);
    expect(nova).not.toBe(sub);
    expect(asaas.ativasDa(e)).toHaveLength(1);
    expect(await ass(e)).toMatchObject({ situacao: "ATIVA", acessoAte: null, canceladaEm: null });
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  it("cancelada no painel do Asaas: o aviso cancela; o aviso forjado não; o aviso perdido a conferência diária corrige", async () => {
    dia("2027-03-01");
    const e1 = await empresa("eCancAsaas");
    const e2 = await empresa("eCancPerdido");
    for (const e of [e1, e2]) expect((await assinarDo(e, PE, "BOLETO")).status).toBe(200);
    const [s1, s2] = [await subDa(e1), await subDa(e2)];
    for (const s of [s1, s2]) { const [p] = asaas.cobrancasDa(s); asaas.pagar(p.id, "2027-03-01"); await aviso(asaas.aviso("PAYMENT_RECEIVED", p.id)); }

    dia("2027-03-12");
    // Forjado: diz que a assinatura foi removida, mas no Asaas ela continua ativa
    await aviso({ id: "evt_forjado", event: "SUBSCRIPTION_DELETED", subscription: { id: s1, deleted: true } });
    expect((await ass(e1))!.situacao).toBe("ATIVA");
    // Removida de verdade no painel do Asaas
    asaas.assinaturas.get(s1)!.deleted = true;
    expect((await aviso(asaas.avisoDaAssinatura("SUBSCRIPTION_DELETED", s1))).status).toBe(200);
    expect(await ass(e1)).toMatchObject({ situacao: "CANCELADA", asaasAssinaturaId: null });
    expect((await ass(e1))!.acessoAte.toISOString().slice(0, 10)).toBe("2027-03-31");

    // Assina de novo antes do fim do mês pago: a 1ª fatura nova vence no dia seguinte ao fim dele (sem pagar março duas vezes)
    dia("2027-03-20");
    expect((await cliente(e1, { acao: "assinar", planoId: PE, forma: "PIX" })).status).toBe(200);
    expect(asaas.cobrancasDa(await subDa(e1)).map((c) => [c.dueDate, c.value])).toEqual([["2027-04-01", 397]]);
    expect(await fase(e1)).toEqual({ fase: "EM_DIA", bloqueada: false });

    asaas.assinaturas.get(s2)!.deleted = true; // removida e o aviso se perdeu
    expect((await cron()).status).toBe(200);
    expect((await ass(e2))!.situacao).toBe("CANCELADA");
    expect(await fase(e2)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  /* ── Isenção (10ª volta da caçada) ── */
  it("isentar quem já assinou para a cobrança no Asaas; se o Asaas falhar, nada muda; tirar a isenção não cobra nem trava", async () => {
    dia("2027-03-01");
    const e = await empresa("eIsentar");
    expect((await assinarDo(e, PC, "CARTAO")).status).toBe(200);
    const sub = await subDa(e);
    const [mar] = asaas.cobrancasDa(sub);
    asaas.pagar(mar.id, "2027-03-01", "CONFIRMED");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", mar.id));
    const abr = asaas.gerarProxima(sub);
    await aviso(asaas.aviso("PAYMENT_CREATED", abr.id));

    asaas.falhar(`DELETE /subscriptions/${sub}`);
    expect((await dono(e, { acao: "isentar" })).status).toBe(502);
    expect((await ass(e))!.situacao).toBe("ATIVA");

    expect((await dono(e, { acao: "isentar" })).status).toBe(200);
    expect(asaas.ativasDa(e)).toHaveLength(0);
    expect(await ass(e)).toMatchObject({ situacao: "ISENTA", asaasAssinaturaId: null });
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA", "CANCELADA"]);

    dia("2027-06-01");
    expect((await dono(e, { acao: "tirar-isencao" })).status).toBe(200);
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    expect(asaas.ativasDa(e)).toHaveLength(0);
  });

  it("recebimento em dinheiro desfeito no Asaas: a fatura volta a ficar em aberto", async () => {
    dia("2027-03-01");
    const e = await empresa("eDinheiro");
    expect((await assinarDo(e, PC, "BOLETO")).status).toBe(200);
    const [mar] = asaas.cobrancasDa(await subDa(e));
    asaas.pagar(mar.id, "2027-03-01"); asaas.mudar(mar.id, "RECEIVED_IN_CASH");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", mar.id));
    expect((await faturas(e))[0].situacao).toBe("PAGA");
    asaas.mudar(mar.id, "PENDING");
    await aviso(asaas.aviso("PAYMENT_RECEIVED_IN_CASH_UNDONE", mar.id));
    expect((await faturas(e))[0]).toMatchObject({ situacao: "PENDENTE", pagaEm: null });
    dia("2027-03-20");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
  });

  it("o pagamento que só chega depois do cancelamento devolve o mês pago", async () => {
    dia("2027-03-01");
    const e = await empresa("eTardio");
    expect((await assinarDo(e, PC, "BOLETO")).status).toBe(200);
    const [mar] = asaas.cobrancasDa(await subDa(e));
    dia("2027-03-02");
    expect((await dono(e, { acao: "cancelar" })).status).toBe(200);
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    // O boleto pago no dia 1 compensa no dia 3
    dia("2027-03-03");
    asaas.pagar(mar.id, "2027-03-01"); asaas.cobrancas.get(mar.id)!.deleted = false;
    await aviso(asaas.aviso("PAYMENT_RECEIVED", mar.id));
    expect((await ass(e))!.acessoAte.toISOString().slice(0, 10)).toBe("2027-03-31");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  it("quem já pagou, cancelou e ganhou outro teste: a tela e os avisos dizem que é teste, e cancelar mantém os dias", async () => {
    dia("2027-03-01");
    await prisma.cupomFrivo.create({ data: { codigo: "VOLTA20", diasTeste: 20, primeiraContratacao: false } });
    const e = await empresa("eOutroTeste");
    expect((await assinarDo(e, PC, "PIX")).status).toBe(200);
    const [mar] = asaas.cobrancasDa(await subDa(e));
    asaas.pagar(mar.id, "2027-03-01");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", mar.id));
    expect((await dono(e, { acao: "cancelar" })).status).toBe(200);
    dia("2027-06-01");
    expect((await dono(e, { acao: "aplicar-cupom", cupom: "VOLTA20" })).status).toBe(200);
    expect(await fase(e)).toEqual({ fase: "TESTE", bloqueada: false });
    const tela = await srv.telaDaAssinatura(e, new Date());
    expect(tela.resumo).toMatchObject({ noTeste: true, periodo: { ate: "2027-06-20" } });
    const { avisarFimDoTeste } = await import("@/lib/assinatura/avisos-teste");
    const enviados: string[] = [];
    dia("2027-06-20");
    await avisarFimDoTeste(new Date(), async (id) => { enviados.push(id); return { ok: true }; });
    expect(enviados).toContain(e);
    dia("2027-06-05");
    expect((await dono(e, { acao: "cancelar" })).status).toBe(200);
    expect((await ass(e))!.acessoAte.toISOString().slice(0, 10)).toBe("2027-06-20");
  });

  /* ── Cupom vencido ── */
  it("cupom vencido: recusado com o motivo, nada vai ao Asaas; sem o cupom, assina normalmente", async () => {
    dia("2027-03-01");
    await prisma.cupomFrivo.create({ data: { codigo: "VERAO", tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 3, validoAte: new Date("2027-02-28T00:00:00Z") } });
    const e = await empresa("eCupomVencido");
    const antes = asaas.pedidos.length;
    const r = await assinarDo(e, PC, "PIX", { cupom: "verao" });
    expect(r.status).toBe(409);
    expect(r.d.erro).toMatch(/venceu|vencido|validade/i);
    expect(asaas.pedidos.length).toBe(antes);
    const ok = await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" });
    expect(ok.status).toBe(200);
    expect(asaas.cobrancasDa(await subDa(e)).map((c) => c.value)).toEqual([697]);
  });

  /* ── Fundadores ── */
  it("Fundadores: 60 dias no total, o preço do dia garantido por 12 meses; a 11ª empresa fica sem vaga e testa sem o cupom", async () => {
    dia("2027-03-01");
    await prisma.cupomFrivo.create({ data: { codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10, primeiraContratacao: true } });
    const ids: string[] = [];
    for (let i = 1; i <= 11; i++) ids.push(await empresa(`eFund${i}`));
    // As 11 ao mesmo tempo (o cadastro público chama o mesmo comecarTeste)
    const rs = await Promise.allSettled(ids.map((e) => srv.comecarTeste(e, PC, new Date(), "FUNDADOR")));
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    const recusada = rs.findIndex((r) => r.status === "rejected");
    expect(String((rs[recusada] as PromiseRejectedResult).reason?.message)).toMatch(/limite|esgot|vagas|usado/i);
    expect((await prisma.cupomFrivo.findUnique({ where: { codigo: "FUNDADOR" } })).usos).toBe(10);
    const sem = ids[recusada];
    expect(await ass(sem)).toBeNull();
    await srv.comecarTeste(sem, PC, new Date());
    expect((await ass(sem))!.testeAte.toISOString().slice(0, 10)).toBe("2027-03-30");

    const f = ids.find((_, i) => i !== recusada)!;
    expect((await ass(f))!.testeAte.toISOString().slice(0, 10)).toBe("2027-04-29");
    dia("2027-04-15"); // passou dos 30 dias do plano, ainda nos 60 do cupom
    expect(await fase(f)).toEqual({ fase: "TESTE", bloqueada: false });

    dia("2027-04-29");
    expect((await cliente(f, { acao: "assinar", planoId: PC, forma: "CARTAO" })).status).toBe(200);
    const sub = await subDa(f);
    expect(asaas.cobrancasDa(sub)).toMatchObject([{ value: 697, dueDate: "2027-04-29" }]);
    expect((await ass(f))!.precoGarantidoAte.toISOString().slice(0, 10)).toBe("2028-04-28");

    // O Edione sobe o Completo: quem é fundador continua no preço; quem assina agora paga o novo
    await prisma.planoFrivo.update({ where: { id: PC }, data: { valorCentavos: 79700 } });
    expect((await cliente(f, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    expect(asaas.assinaturas.get(sub)!.value).toBe(697);
    const nova = await empresa("eDepois");
    expect((await assinarDo(nova, PC, "PIX")).status).toBe(200);
    expect(asaas.cobrancasDa(await subDa(nova)).map((c) => c.value)).toEqual([797]);

    // Um mês depois do fim da garantia, com a rotina diária rodando: nada muda sozinho
    dia("2028-05-29");
    expect((await cron()).status).toBe(200);
    expect(asaas.assinaturas.get(sub)!.value).toBe(697);
    expect((await ass(f))!.valorCentavos).toBe(69700);
    await prisma.planoFrivo.update({ where: { id: PC }, data: { valorCentavos: 69700 } });
  });

  /* ── Nenhuma cobrança em dobro ── */
  /* ── A empresa cancela pela própria tela ── */
  it("a empresa cancela pela tela: só o administrador, motivo opcional, para no Asaas, usa até o fim do mês pago; o dono vê no painel; assina de novo", async () => {
    dia("2028-06-01");
    const e = await empresa("eSai");
    expect((await assinarDo(e, PE, "PIX")).status).toBe(200);
    const sub = await subDa(e);
    const [jun] = asaas.cobrancasDa(sub);
    asaas.pagar(jun.id, "2028-06-01", "RECEIVED");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", jun.id));
    dia("2028-06-10");
    // Quem não é administrador da empresa não cancela
    como("uTec", e, "TECNICO");
    expect((await json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify({ acao: "cancelar" }) })))).status).toBe(403);
    expect((await ass(e))!.situacao).toBe("ATIVA");
    // A tela mostra a prévia: até quando usa
    como(`u_${e}`, e);
    const t = await json(await rota.GET());
    expect(t.d.assinatura.cancelar).toEqual({ ate: "2028-06-30", semMesPago: false, noTeste: false, perdeCupom: null, garantia: false });

    const r = await cliente(e, { acao: "cancelar", motivo: "  Preço   alto para o momento  " });
    expect(r.status).toBe(200);
    expect(r.d.assinatura).toMatchObject({ situacao: "CANCELADA", acessoAte: "2028-06-30", cancelar: null });
    expect(asaas.assinaturas.get(sub)!.deleted).toBe(true);
    expect(await ass(e)).toMatchObject({ situacao: "CANCELADA", canceladaPor: "EMPRESA", cancelamentoMotivo: "Preço alto para o momento" });
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA"]);
    const ev = await prisma.assinaturaFrivoEvento.findFirst({ where: { empresaId: e, tipo: "CANCELAMENTO" } });
    expect(ev.descricao).toContain("pela empresa");
    expect(ev.descricao).toContain("Motivo: Preço alto para o momento");
    // De novo: já está cancelada
    expect((await cliente(e, { acao: "cancelar" })).status).toBe(409);
    // O dono vê no painel: quem, quando e o motivo
    const p = await srv.painelDoDono(new Date());
    expect(p.linhas.find((l: any) => l.empresaId === e)!.cancelamento).toEqual({ por: "EMPRESA", em: "2028-06-10", motivo: "Preço alto para o momento" });
    expect(p.resumo.cancelamentosDaEmpresa).toBeGreaterThanOrEqual(1);
    // Usa até o fim do mês pago; depois, somente leitura
    dia("2028-06-30");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    dia("2028-07-01");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    // Assina de novo a qualquer hora: o painel deixa de mostrar o cancelamento
    expect((await cliente(e, { acao: "assinar", planoId: PE, forma: "PIX" })).status).toBe(200);
    expect(await ass(e)).toMatchObject({ situacao: "ATIVA", canceladaPor: null, cancelamentoMotivo: null });
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  it("cancelar no teste grátis não cobra nada; o fundador é avisado e perde o preço garantido; o dono recebe o e-mail", async () => {
    dia("2028-06-01");
    await prisma.cupomFrivo.create({ data: { codigo: "FUNDADOR2", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10 } });
    const e = await empresa("eFundSai");
    await srv.comecarTeste(e, PC, new Date(), "FUNDADOR2");
    expect((await ass(e))!.testeAte.toISOString().slice(0, 10)).toBe("2028-07-30");
    dia("2028-06-20");
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "BOLETO" })).status).toBe(200); // boleto escolhido no teste
    const sub = await subDa(e);
    expect(asaas.cobrancasDa(sub)).toMatchObject([{ dueDate: "2028-07-30" }]);
    como(`u_${e}`, e);
    const t = await json(await rota.GET());
    expect(t.d.assinatura.cancelar).toEqual({ ate: "2028-07-30", semMesPago: false, noTeste: true, perdeCupom: "FUNDADOR2", garantia: true });

    const enviados: { para: string; assunto: string; html: string }[] = [];
    await srv.cancelarAssinatura(e, "EMPRESA", "Adm eFundSai", new Date(), {
      motivo: "", enviar: async (_emp: string, para: string, assunto: string, html: string) => { enviados.push({ para, assunto, html }); return { ok: true }; },
    });
    // Nada cobrado: a assinatura e a fatura do fim do teste somem do Asaas; nenhuma fatura paga
    expect(asaas.assinaturas.get(sub)!.deleted).toBe(true);
    expect(asaas.cobrancasDa(sub).every((c) => c.deleted)).toBe(true);
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["CANCELADA"]);
    expect(await ass(e)).toMatchObject({ canceladaPor: "EMPRESA", cancelamentoMotivo: null });
    // O dono do Frivo: empresa, plano e motivo
    expect(enviados).toHaveLength(1);
    expect(enviados[0].para).toBe("dono@frivo.exemplo");
    expect(enviados[0].assunto).toBe("Frivo: eFundSai Climatização Ltda (fictícia) cancelou a assinatura");
    expect(enviados[0].html).toContain("Plano: Completo");
    expect(enviados[0].html).toContain("Motivo: não informado");
    // Usa o resto do teste; depois, somente leitura, e a rotina diária não cria cobrança
    dia("2028-07-30");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false }); // cancelada: uso normal até o fim do teste
    dia("2028-08-02");
    expect((await cron()).status).toBe(200);
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    expect((await faturas(e)).every((f: any) => f.situacao !== "PAGA" && f.situacao !== "PENDENTE")).toBe(true);
    // Assinar de novo, com o Completo já mais caro: o preço do plano no dia (797), não o garantido do cupom (697)
    await prisma.planoFrivo.update({ where: { id: PC }, data: { valorCentavos: 79700 } });
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    expect(asaas.cobrancasDa(await subDa(e)).filter((c) => !c.deleted).map((c) => c.value)).toEqual([797]);
    await prisma.planoFrivo.update({ where: { id: PC }, data: { valorCentavos: 69700 } });
  });

  it("reativar com o mês pago correndo: volta no mesmo plano e forma, sem cobrar o período já pago; depois do acesso, só assinando", async () => {
    dia("2028-06-01");
    const e = await empresa("eVolta");
    // Só com a cobrança ligada (sem assinar) não há o que cancelar: cancelar deixaria a empresa em somente leitura
    expect((await dono(e, { acao: "ligar-cobranca" })).status).toBe(200);
    expect(await cliente(e, { acao: "cancelar" })).toMatchObject({ status: 409, d: { erro: "Não há assinatura a cancelar." } });
    expect((await json(await rota.GET())).d.assinatura).toMatchObject({ cancelar: null, reativar: null });
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });

    expect((await cliente(e, { acao: "assinar", planoId: PE, forma: "PIX" })).status).toBe(200);
    // Ainda sem pagar nada: a prévia avisa que não há mês pago
    expect((await json(await rota.GET())).d.assinatura.cancelar).toMatchObject({ ate: "2028-05-31", semMesPago: true });
    expect(await cliente(e, { acao: "reativar" })).toMatchObject({ status: 409, d: { erro: "A assinatura não está cancelada." } });
    const antiga = await subDa(e);
    const [jun] = asaas.cobrancasDa(antiga);
    asaas.pagar(jun.id, "2028-06-01", "RECEIVED");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", jun.id));
    dia("2028-06-10");
    const c = await cliente(e, { acao: "cancelar", motivo: "Engano" });
    expect(c.d.assinatura.reativar).toEqual({ valorCentavos: 39700, vencimento: "2028-07-01" });

    // Só o administrador
    como("uTec", e, "TECNICO");
    expect((await json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify({ acao: "reativar" }) })))).status).toBe(403);
    dia("2028-06-30"); // o último dia de acesso ainda vale
    const r = await cliente(e, { acao: "reativar" });
    expect(r.status).toBe(200);
    expect(r.d.assinatura).toMatchObject({ situacao: "ATIVA", planoId: PE, formaPagamento: "PIX", acessoAte: null, reativar: null });
    expect(await ass(e)).toMatchObject({ canceladaEm: null, canceladaPor: null, cancelamentoMotivo: null });
    const nova = await subDa(e);
    expect(nova).not.toBe(antiga);
    expect(asaas.ativasDa(e)).toHaveLength(1);
    expect(asaas.cobrancasDa(nova)).toMatchObject([{ value: 397, dueDate: "2028-07-01", billingType: "PIX" }]);
    expect((await prisma.assinaturaFrivoEvento.findMany({ where: { empresaId: e } })).map((x: any) => x.descricao).join(" ")).toContain("Assinatura reativada no plano Essencial");
    expect((await srv.painelDoDono(new Date())).linhas.find((l: any) => l.empresaId === e)!.cancelamento).toBeNull();
    dia("2028-07-01");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });

    // Outra que deixa o acesso terminar: reativar não vale mais
    dia("2028-07-02");
    asaas.pagar(asaas.cobrancasDa(nova)[0].id, "2028-07-02", "RECEIVED");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", asaas.cobrancasDa(nova)[0].id));
    expect((await cliente(e, { acao: "cancelar" })).status).toBe(200);
    dia("2028-08-01");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    expect((await json(await rota.GET())).d.assinatura.reativar).toBeNull();
    expect(await cliente(e, { acao: "reativar" })).toMatchObject({ status: 409, d: { erro: "O acesso já terminou. Assine um plano para voltar a usar." } });
    expect(asaas.ativasDa(e)).toHaveLength(0);
  });

  it("reativar no teste grátis: sem forma escolhida, o teste continua sem cobrança; com boleto, a fatura volta ao fim do teste; o preço garantido perdido não volta", async () => {
    dia("2028-06-01");
    const e = await empresa("eTesteVolta");
    await srv.comecarTeste(e, PC, new Date(), "FUNDADOR2");
    dia("2028-06-05");
    const c = await cliente(e, { acao: "cancelar" });
    expect(c.d.assinatura).toMatchObject({ reativar: { valorCentavos: 69700, vencimento: null }, cupom: { codigo: "FUNDADOR2", encerrado: true } });
    const pedidos = asaas.pedidos.length;
    const r = await cliente(e, { acao: "reativar" });
    expect(r.status).toBe(200);
    expect(r.d.assinatura).toMatchObject({ situacao: "TESTE", testeAte: "2028-07-30", assinou: false, cancelar: { ate: "2028-07-30", noTeste: true, perdeCupom: null } });
    expect(asaas.pedidos.length).toBe(pedidos); // nada foi ao Asaas
    expect(await faturas(e)).toHaveLength(0);
    expect(await fase(e)).toEqual({ fase: "TESTE", bloqueada: false });

    // Com o boleto escolhido no teste: a 1ª fatura volta ao último dia do teste, pelo preço do plano no dia
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "BOLETO" })).status).toBe(200);
    expect((await cliente(e, { acao: "cancelar" })).status).toBe(200);
    await prisma.planoFrivo.update({ where: { id: PC }, data: { valorCentavos: 79700 } });
    try {
      expect((await json(await rota.GET())).d.assinatura.reativar).toEqual({ valorCentavos: 79700, vencimento: "2028-07-30" });
      expect((await cliente(e, { acao: "reativar" })).status).toBe(200);
      expect(asaas.cobrancasDa(await subDa(e))).toMatchObject([{ value: 797, dueDate: "2028-07-30", billingType: "BOLETO" }]);
    } finally {
      await prisma.planoFrivo.update({ where: { id: PC }, data: { valorCentavos: 69700 } });
    }
    expect(await fase(e)).toEqual({ fase: "TESTE", bloqueada: false });
    expect(asaas.ativasDa(e)).toHaveLength(1);
  });

  it("Plano e faturamento: período, valor pago, próxima renovação e o cartão só com a bandeira e os 4 últimos; o histórico guarda o plano e o preço de cada fatura", async () => {
    dia("2028-06-10");
    const e = await empresa("eAbas");
    await prisma.cupomFrivo.create({ data: { id: "kAbas", codigo: "VINTEABAS", tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 1, primeiraContratacao: true } });
    expect((await assinarDo(e, PE, "CARTAO", { cupom: "VINTEABAS" })).status).toBe(200);
    const ver = async () => { como(`u_${e}`, e); return (await json(await rota.GET())).d; };
    let t = await ver();
    expect(t.hoje).toBe("2028-06-10");
    expect(t.resumo).toEqual({
      periodo: { de: "2028-06-10", ate: "2028-07-09" }, noTeste: false, valorPagoCentavos: null, valorOriginalCentavos: 39700,
      proxima: { data: "2028-07-10", valorCentavos: 39700 }, cartao: null, // o desconto vale só na 1ª fatura
    });
    // Mesmo que o Asaas mandasse o número inteiro, só os 4 últimos ficam; o token nunca
    const [jun] = asaas.cobrancasDa(await subDa(e));
    asaas.pagarComCartao(jun.id, "2028-06-10", "5162306219378829");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", jun.id));
    t = await ver();
    expect(t.resumo).toMatchObject({ valorPagoCentavos: 31760, valorOriginalCentavos: 39700, cartao: { bandeira: "Mastercard", final: "8829" } });
    expect(t.cobrancas).toMatchObject([{ planoNome: "Essencial", valorCentavos: 31760, valorCheioCentavos: 39700, periodo: { de: "2028-06-10", ate: "2028-07-09" }, cartao: { bandeira: "Mastercard", final: "8829" } }]);
    const tudo = JSON.stringify([t, await prisma.cobrancaFrivo.findMany(), await prisma.assinaturaFrivo.findMany(), await prisma.avisoAsaas.findMany(), await prisma.assinaturaFrivoEvento.findMany()]);
    expect(tudo).not.toContain("5162306219378829");
    expect(tudo).not.toContain("token-ficticio-do-cartao");

    // Troca de plano: a fatura paga continua com o plano e o preço dela; a em aberto passa ao novo
    const jul = asaas.gerarProxima(await subDa(e));
    await aviso(asaas.aviso("PAYMENT_CREATED", jul.id));
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "BOLETO" })).status).toBe(200);
    t = await ver();
    expect(t.cobrancas.map((c: any) => [c.vencimento, c.planoNome, c.valorCheioCentavos, c.situacao])).toEqual([
      ["2028-07-10", "Completo", 69700, "PENDENTE"], ["2028-06-10", "Essencial", 39700, "PAGA"],
    ]);
    expect(t.resumo.proxima).toEqual({ data: "2028-07-10", valorCentavos: t.cobrancas[0].valorCentavos });
    expect(t.resumo.cartao).toBeNull(); // a forma agora é boleto
    // O mês foi pago no Essencial: o valor pago diz de qual plano é, e o preço original é o do plano de agora
    expect(t.resumo).toMatchObject({ valorPagoCentavos: 31760, planoDoPeriodo: "Essencial", valorOriginalCentavos: 69700 });
  });

  it("o mês de agora estornado, contestado ou inexistente: a tela não mostra o mês passado como se fosse o atual", async () => {
    dia("2029-01-31");
    const e = await empresa("ePeriodo");
    expect((await assinarDo(e, PC, "CARTAO")).status).toBe(200);
    const ver = async () => { como(`u_${e}`, e); return (await json(await rota.GET())).d; };
    const sub = await subDa(e);
    const pagarHoje = async (id: string, d: string) => { dia(d); asaas.pagar(id, d, "CONFIRMED"); await aviso(asaas.aviso("PAYMENT_CONFIRMED", id)); };
    await pagarHoje(asaas.cobrancasDa(sub)[0].id, "2029-01-31");
    const fev = asaas.gerarProxima(sub), mar = asaas.gerarProxima(sub);
    for (const [c, vence] of [[fev, "2029-02-28"], [mar, "2029-03-31"]] as const) { c.dueDate = vence; await aviso(asaas.aviso("PAYMENT_CREATED", c.id)); }
    await pagarHoje(fev.id, "2029-02-28");
    // Vence no dia 31: o período de fevereiro vai até a véspera da fatura de 31/03, sem dias soltos
    dia("2029-03-29");
    let t = await ver();
    expect(t.resumo).toMatchObject({ periodo: { de: "2029-02-28", ate: "2029-03-30" }, valorPagoCentavos: 69700 });
    expect(t.cobrancas.map((c: any) => [c.periodo.de, c.periodo.ate])).toEqual([["2029-03-31", "2029-04-29"], ["2029-02-28", "2029-03-30"], ["2029-01-31", "2029-02-27"]]);
    // Março pago e contestado: o período é o de março, estornado; nada a pagar e nada trava
    await pagarHoje(mar.id, "2029-03-31");
    dia("2029-04-10");
    asaas.mudar(mar.id, "CHARGEBACK_REQUESTED"); await aviso(asaas.aviso("PAYMENT_CHARGEBACK_REQUESTED", mar.id));
    t = await ver();
    expect(t.resumo).toMatchObject({ periodo: { de: "2029-03-31", ate: "2029-04-29" }, estornado: true, valorPagoCentavos: null });
    expect(t.estado.fase).toBe("EM_DIA");
    // Isenta e de volta sem assinar, meses depois: nenhum período correndo
    await dono(e, { acao: "isentar" });
    dia("2029-07-01");
    await dono(e, { acao: "tirar-isencao" });
    t = await ver();
    expect(t.resumo).toMatchObject({ periodo: null, valorPagoCentavos: null, proxima: null });
    expect(t.resumo.estornado).toBeUndefined();
  });

  it("painel: o teste que acabou sem assinar não é atraso (não há fatura)", async () => {
    dia("2029-08-01");
    const e = await empresa("eTesteAcabou");
    await dono(e, { acao: "iniciar-teste", planoId: PC }); // até 30/08
    dia("2029-10-01");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    const p = await srv.painelDoDono(new Date());
    expect(p.linhas.find((l) => l.empresaId === e)).toMatchObject({ testeAcabou: true, testeAte: "2029-08-30", rotulo: "Somente leitura" });
    // Os atrasados são os que têm fatura vencida em aberto
    const devendo = new Set((await prisma.cobrancaFrivo.findMany({ where: { situacao: { in: ["PENDENTE", "VENCIDA"] }, vencimento: { lt: new Date("2029-10-01") } } })).map((c: any) => c.empresaId));
    expect(p.resumo.emAtraso).toBe(p.linhas.filter((l) => devendo.has(l.empresaId)).length);
    expect(p.linhas.filter((l) => l.testeAcabou).length).toBeGreaterThanOrEqual(1);
  });

  it("notas: só as autorizadas e só das faturas da própria empresa; o Asaas fora do ar não derruba a tela", async () => {
    dia("2028-06-10");
    const [e1, e2] = [await empresa("eNota1"), await empresa("eNota2")];
    for (const e of [e1, e2]) {
      expect((await assinarDo(e, PE, "PIX")).status).toBe(200);
      const [c] = asaas.cobrancasDa(await subDa(e));
      asaas.pagar(c.id, "2028-06-10");
      await aviso(asaas.aviso("PAYMENT_RECEIVED", c.id));
    }
    const rotaNotas = await import("@/app/api/assinatura/notas/route");
    const notas = async (e: string, role = "ADMIN") => { como(`u_${e}`, e, role); return json(await rotaNotas.GET()); };
    expect(await notas(e1)).toEqual({ status: 200, d: { notas: {}, numeros: {}, emEmissao: [] } });
    const cus1 = (await ass(e1))!.asaasClienteId;
    const [p1] = asaas.cobrancasDa(await subDa(e1)); const [p2] = asaas.cobrancasDa(await subDa(e2));
    asaas.notas.push(
      { payment: p1.id, customer: cus1, status: "AUTHORIZED", pdfUrl: "https://asaas.exemplo/nota-1.pdf", number: "10" },
      // Uma nota de outra empresa que o Asaas devolvesse por engano, e uma com link que não é https
      { payment: p2.id, customer: cus1, status: "AUTHORIZED", pdfUrl: "https://asaas.exemplo/nota-2.pdf", number: "11" },
      { payment: p1.id, customer: cus1, status: "SCHEDULED", pdfUrl: null, number: null },
    );
    const minha = (await faturas(e1))[0];
    expect((await notas(e1)).d.notas).toEqual({ [minha.id]: "https://asaas.exemplo/nota-1.pdf" });
    expect((await notas(e2)).d.notas).toEqual({});
    expect((await notas(e1, "TECNICO")).status).toBe(403);
    asaas.falhar("GET /invoices");
    expect((await notas(e1)).status).toBe(502);
    como(`u_${e1}`, e1);
    expect((await rota.GET()).status).toBe(200);
  });

  it("dados de faturamento: o Asaas recebe antes de gravar; recusa não muda nada; e-mail próprio; CNPJ inválido ou em uso", async () => {
    dia("2028-06-10");
    const e = await empresa("eDados");
    expect((await assinarDo(e, PE, "PIX")).status).toBe(200);
    const cus = asaas.clientes.get((await ass(e))!.asaasClienteId)!;
    expect(cus.email).toBe("edados@ficticia.exemplo");
    const antes = await prisma.empresa.findUnique({ where: { id: e } });
    const corpo = { acao: "dados-faturamento", nome: "Dados Novos Ltda (fictícia)", cnpj: antes.cnpj, emailCobranca: "Financeiro@Ficticia.exemplo", cep: "13010-000",
      endereco: "Rua Fictícia", numero: "10", complemento: "", bairro: "Centro", cidade: "Campinas", estado: "sp" };
    // Só o administrador
    como("uTecDados", e, "TECNICO");
    expect((await json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify(corpo) })))).status).toBe(403);
    // O Asaas recusa: nada muda
    asaas.falhar("PUT /customers");
    expect((await cliente(e, corpo)).status).toBe(502);
    expect(await prisma.empresa.findUnique({ where: { id: e } })).toMatchObject({ nome: antes.nome, endereco: null });

    const r = await cliente(e, corpo);
    expect(r.status).toBe(200);
    expect(r.d.faturamento).toMatchObject({ nome: "Dados Novos Ltda (fictícia)", emailCobranca: "financeiro@ficticia.exemplo", endereco: "Rua Fictícia", numero: "10", cidade: "Campinas", estado: "SP" });
    expect(asaas.clientes.get(cus.id)).toMatchObject({ name: "Dados Novos Ltda (fictícia)", email: "financeiro@ficticia.exemplo", postalCode: "13010000", address: "Rua Fictícia", addressNumber: "10", province: "Centro" });
    // O e-mail da empresa (o do sistema) não muda; só o da cobrança
    expect(await prisma.empresa.findUnique({ where: { id: e } })).toMatchObject({ email: "edados@ficticia.exemplo", nome: "Dados Novos Ltda (fictícia)" });
    expect((await ass(e))!.emailCobranca).toBe("financeiro@ficticia.exemplo");

    expect(await cliente(e, { ...corpo, cnpj: "11.222.333/0001-00" })).toMatchObject({ status: 400, d: { campos: { cnpj: "CNPJ inválido: confira os dígitos." } } });
    await prisma.empresa.create({ data: { id: "eOcupa", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "o@ficticia.exemplo" } });
    expect(await cliente(e, { ...corpo, cnpj: "11222333000181" })).toMatchObject({ status: 409, d: { campos: { cnpj: expect.any(String) } } });
    expect(await cliente(e, { ...corpo, emailCobranca: "sem-arroba" })).toMatchObject({ status: 400, d: { campos: { emailCobranca: "E-mail inválido: confira o endereço." } } });
    // De volta ao e-mail da empresa: sem e-mail próprio
    expect((await cliente(e, { ...corpo, emailCobranca: "edados@ficticia.exemplo" })).status).toBe(200);
    expect((await ass(e))!.emailCobranca).toBeNull();
    expect(asaas.clientes.get(cus.id)!.email).toBe("edados@ficticia.exemplo");

    // O cadastro mudado em Dados da empresa também chega ao Asaas; com o Asaas fora do ar, o cadastro salva igual
    const rotaEmpresa = await import("@/app/api/empresa/route");
    const put = (d: object) => rotaEmpresa.PUT(new NextRequest("http://localhost/api/empresa", { method: "PUT", body: JSON.stringify(d) }));
    como(`u_${e}`, e);
    expect((await put({ nome: "Nome do Cadastro Ltda (fictícia)" })).status).toBe(200);
    expect(asaas.clientes.get(cus.id)!.name).toBe("Nome do Cadastro Ltda (fictícia)");
    asaas.falhar("PUT /customers");
    expect((await put({ nome: "Outro Nome Ltda (fictícia)" })).status).toBe(200);
    expect((await prisma.empresa.findUnique({ where: { id: e } })).nome).toBe("Outro Nome Ltda (fictícia)");
  });

  it("a resposta do Asaas se perde depois de criar a assinatura (ou a lista falha): o novo clique não cria outra", async () => {
    dia("2027-03-01");
    const e = await empresa("eRespostaPerdida");
    expect((await dono(e, { acao: "ligar-cobranca" })).status).toBe(200);
    asaas.falhar("POST /subscriptions", 1, true);
    // O Asaas criou e a resposta se perdeu: o Frivo procura antes de desistir, e a fatura que ele já mandou por e-mail é conhecida
    const r1 = await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" });
    expect(r1.status).toBe(200);
    expect(asaas.ativasDa(e)).toHaveLength(1);
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PENDENTE"]);
    const r2 = await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" });
    expect(r2.status).toBe(200);
    expect(asaas.ativasDa(e)).toHaveLength(1);
    expect(await subDa(e)).toBe(asaas.ativasDa(e)[0].id);
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PENDENTE"]);

    // Perdeu a resposta e a procura também falhou: erro na tela, e o novo clique usa a que já existe
    const e1b = await empresa("eProcuraFalha");
    expect((await dono(e1b, { acao: "ligar-cobranca" })).status).toBe(200);
    asaas.falhar("POST /subscriptions", 1, true);
    asaas.falharDepoisDe("POST /subscriptions", "GET /subscriptions");
    expect((await cliente(e1b, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBeGreaterThanOrEqual(400);
    expect(asaas.ativasDa(e1b)).toHaveLength(1);
    expect((await cliente(e1b, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    expect(asaas.ativasDa(e1b)).toHaveLength(1);

    const e2 = await empresa("eListaFalha");
    expect((await dono(e2, { acao: "ligar-cobranca" })).status).toBe(200);
    asaas.falhar("GET /subscriptions/", 1);
    const r3 = await cliente(e2, { acao: "assinar", planoId: PE, forma: "BOLETO" });
    expect(r3.status).toBe(200);
    expect(asaas.ativasDa(e2)).toHaveLength(1);
    expect(await subDa(e2)).toBe(asaas.ativasDa(e2)[0].id);
    // A fatura que a listagem não trouxe chega pelo aviso de criação
    await aviso(asaas.aviso("PAYMENT_CREATED", asaas.cobrancasDa(asaas.ativasDa(e2)[0].id)[0].id));
    expect((await faturas(e2)).map((f: any) => f.situacao)).toEqual(["PENDENTE"]);
    expect((await cliente(e2, { acao: "assinar", planoId: PE, forma: "BOLETO" })).status).toBe(200);
    expect(asaas.ativasDa(e2)).toHaveLength(1);
  });

  it("o cliente do Asaas criado e a resposta perdida: o novo clique usa o mesmo cliente; dois cliques ao mesmo tempo: uma assinatura", async () => {
    dia("2027-03-01");
    const e = await empresa("eClientePerdido");
    expect((await dono(e, { acao: "ligar-cobranca" })).status).toBe(200);
    asaas.falhar("POST /customers", 1, true);
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBeGreaterThanOrEqual(400);
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    expect([...asaas.clientes.values()].filter((c) => c.externalReference === e)).toHaveLength(1);

    const e2 = await empresa("eDoisCliques");
    expect((await dono(e2, { acao: "ligar-cobranca" })).status).toBe(200);
    como(`u_${e2}`, e2);
    const pedido = () => rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify({ acao: "assinar", planoId: PC, forma: "PIX" }) }));
    const rs = await Promise.all([pedido(), pedido()]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(asaas.ativasDa(e2)).toHaveLength(1);
  });

  /* ── Teste grátis e boleto: ninguém trava por engano ── */
  it("teste grátis com boleto escolhido no meio: vence no último dia do teste, carência depois, nunca leitura antes", async () => {
    dia("2027-03-01");
    const e = await empresa("eTesteBoleto");
    expect((await dono(e, { acao: "iniciar-teste", planoId: PC })).status).toBe(200);
    dia("2027-03-20");
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "BOLETO" })).status).toBe(200);
    expect(asaas.cobrancasDa(await subDa(e))).toMatchObject([{ dueDate: "2027-03-30", value: 697 }]);
    expect(await fase(e)).toEqual({ fase: "TESTE", bloqueada: false });
    dia("2027-03-31");
    expect(await fase(e)).toEqual({ fase: "CARENCIA", bloqueada: false });
    dia("2027-04-02");
    const [p] = asaas.cobrancasDa(await subDa(e));
    asaas.pagar(p.id, "2027-04-02");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", p.id));
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  /* ── A 23ª volta da caçada de defeitos ── */
  it("tirar a isenção: o teste que acabou durante a isenção não trava a empresa nem conta como assinante", async () => {
    dia("2027-03-01");
    const e = await empresa("eIsencaoTeste");
    expect((await dono(e, { acao: "iniciar-teste", planoId: PC })).status).toBe(200); // até 30/03
    await dono(e, { acao: "isentar" });
    dia("2027-06-01");
    const antes = (await srv.painelDoDono(new Date())).resumo;
    expect((await dono(e, { acao: "tirar-isencao" })).status).toBe(200);
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    expect((await srv.painelDoDono(new Date())).resumo).toMatchObject({ mrrCentavos: antes.mrrCentavos, pagantes: antes.pagantes, emAtraso: antes.emAtraso });
    // Sem assinar, não há o que cancelar: cancelar travaria a empresa na hora
    const r = await dono(e, { acao: "cancelar" });
    expect([r.status, r.d.erro]).toEqual([409, "A empresa ainda não assinou: não há o que cancelar. Para usar sem cobrança, isente a empresa."]);
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });

    // Isenta no meio do teste e de volta antes do fim: o teste continua, com os avisos
    dia("2027-06-02");
    const t = await empresa("eIsencaoNoTeste");
    await dono(t, { acao: "iniciar-teste", planoId: PC });
    await dono(t, { acao: "isentar" });
    dia("2027-06-10");
    await dono(t, { acao: "tirar-isencao" });
    expect((await ass(t))!.situacao).toBe("TESTE");
    expect(await fase(t)).toEqual({ fase: "TESTE", bloqueada: false });
    expect((await dono(t, { acao: "prorrogar", dias: 5 })).status).toBe(200);
  });

  it("quem assinou, foi isentada e voltou sem assinar não entra na receita; a cancelada não entra nos atrasados", async () => {
    dia("2027-07-01");
    const e = await empresa("eIsencaoAssinada");
    const base = (await srv.painelDoDono(new Date())).resumo;
    expect((await assinarDo(e, PC, "CARTAO")).status).toBe(200);
    const [jul] = asaas.cobrancasDa(await subDa(e));
    asaas.pagar(jul.id, "2027-07-01", "CONFIRMED");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", jul.id));
    expect((await srv.painelDoDono(new Date())).resumo).toMatchObject({ mrrCentavos: base.mrrCentavos + 69700, pagantes: base.pagantes + 1 });
    await dono(e, { acao: "isentar" });
    await dono(e, { acao: "tirar-isencao" });
    expect((await srv.painelDoDono(new Date())).resumo).toMatchObject({ mrrCentavos: base.mrrCentavos, pagantes: base.pagantes });

    const c = await empresa("eCanceladaAtraso");
    await assinarDo(c, PC, "PIX");
    await dono(c, { acao: "cancelar" }); // nada pago: somente leitura na hora
    expect(await fase(c)).toEqual({ fase: "LEITURA", bloqueada: true });
    expect((await srv.painelDoDono(new Date())).resumo).toMatchObject({ emAtraso: base.emAtraso, somenteLeitura: base.somenteLeitura });
  });

  it("a conferência diária não regrava a fatura que não mudou: a data do estorno fica a do estorno", async () => {
    dia("2027-08-01");
    const e = await empresa("eEstornoData");
    await assinarDo(e, PC, "CARTAO");
    const [ago] = asaas.cobrancasDa(await subDa(e));
    asaas.pagar(ago.id, "2027-08-01", "CONFIRMED");
    await aviso(asaas.aviso("PAYMENT_CONFIRMED", ago.id));
    asaas.mudar(ago.id, "REFUNDED");
    await aviso(asaas.aviso("PAYMENT_REFUNDED", ago.id));
    const do_estorno = (await faturas(e))[0].atualizadoEm;
    dia("2027-12-20"); // mais de 90 dias depois
    expect((await cron()).status).toBe(200);
    expect((await faturas(e))[0].atualizadoEm).toEqual(do_estorno);
    expect((await faturas(e))[0].situacao).toBe("ESTORNADA");
  });

  it("a cobrança negativada que o cliente pagou (recuperada) destrava a empresa", async () => {
    dia("2028-01-03");
    const e = await empresa("eNegativada");
    await assinarDo(e, PC, "BOLETO");
    const [jan] = asaas.cobrancasDa(await subDa(e));
    dia("2028-02-20");
    asaas.mudar(jan.id, "DUNNING_REQUESTED");
    await aviso(asaas.aviso("PAYMENT_DUNNING_REQUESTED", jan.id));
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true });
    asaas.mudar(jan.id, "DUNNING_RECEIVED");
    await aviso(asaas.aviso("PAYMENT_DUNNING_RECEIVED", jan.id));
    expect((await faturas(e))[0].situacao).toBe("PAGA");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
  });

  it("cupom só de dias de teste, depois de assinar: recusado, sem gastar a vaga nem o único cupom da empresa", async () => {
    dia("2028-03-01");
    const cup = await import("@/lib/assinatura/cupons-servidor");
    await cup.salvarCupom(null, { codigo: "SODIAS", diasTeste: 90, limiteUsos: 5 });
    const e = await empresa("eSoDias");
    await assinarDo(e, PC, "PIX");
    const r = await dono(e, { acao: "aplicar-cupom", cupom: "SODIAS" });
    expect([r.status, r.d.erro]).toEqual([409, "Os dias de teste do cupom não valem: a forma de pagamento já foi escolhida."]);
    expect((await prisma.cupomFrivo.findUnique({ where: { codigo: "SODIAS" } })).usos).toBe(0);
    expect((await ass(e))!.cupomId).toBeNull();
    // No teste, os dias valem
    const t = await empresa("eSoDiasTeste");
    await dono(t, { acao: "iniciar-teste", planoId: PC });
    expect((await dono(t, { acao: "aplicar-cupom", cupom: "SODIAS" })).status).toBe(200);
  });

  it("reajuste com desconto sem prazo: a empresa vê o valor que vai pagar; a data mínima espera o fim do desconto", async () => {
    dia("2028-04-03");
    const cup = await import("@/lib/assinatura/cupons-servidor");
    await cup.salvarCupom(null, { codigo: "SEMPRE20", tipoDesconto: "PERCENTUAL", valorDesconto: 20 });
    await cup.salvarCupom(null, { codigo: "VINTE6", tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 6 });
    const e = await empresa("eReajusteDesc");
    expect((await assinarDo(e, PC, "PIX", { cupom: "SEMPRE20" })).status).toBe(200);
    expect((await dono(e, { acao: "reajustar", valor: "800,00", data: "2028-06-03" })).status).toBe(200);
    como(`u_${e}`, e);
    const tela = await json(await rota.GET());
    expect(tela.d.assinatura.reajuste).toEqual({ data: "2028-06-03", valorCentavos: 64000 });
    expect((await srv.estadoDaEmpresa(e, new Date())).reajuste).toEqual({ data: "2028-06-03", valorCentavos: 64000 });
    const p = await srv.painelDoDono(new Date());
    expect(p.linhas.find((l) => l.empresaId === e)).toMatchObject({ reajuste: { valorCentavos: 80000 }, descontoAte: null });

    const seis = await empresa("eDescSeis");
    expect((await assinarDo(seis, PC, "PIX", { cupom: "VINTE6" })).status).toBe(200);
    expect((await srv.painelDoDono(new Date())).linhas.find((l) => l.empresaId === seis)!.descontoAte).toBe("2028-10-03");
  });

  /* ── A fatura gerada 40 dias antes ── */
  it("fim do desconto: a fatura gerada com antecedência passa ao valor cheio na rotina do dia; a última com desconto não muda", async () => {
    dia("2028-05-10");
    const cup = await import("@/lib/assinatura/cupons-servidor");
    await cup.salvarCupom(null, { codigo: "DOISMESES", tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 2 });
    const e = await empresa("eFuturaDesc");
    expect((await assinarDo(e, PC, "BOLETO", { cupom: "DOISMESES" })).status).toBe(200);
    const sub = await subDa(e), primeira = asaas.cobrancasDa(sub)[0];
    asaas.pagar(primeira.id, "2028-05-10"); await aviso(asaas.aviso("PAYMENT_RECEIVED", primeira.id));
    // Junho ainda com desconto; julho (10/07, o fim do desconto) nasce em 31/05 com o valor da assinatura
    const junho = asaas.gerarProxima(sub), julho = asaas.gerarProxima(sub);
    expect([junho.value, julho.value]).toEqual([557.6, 557.6]);
    dia("2028-05-31");
    for (const c of [junho, julho]) await aviso(asaas.aviso("PAYMENT_CREATED", c.id));
    expect((await cron()).d).toMatchObject({ faturasAcertadas: 1, falhasFaturas: 0, descontosEncerrados: 0 });
    expect([asaas.cobrancas.get(junho.id)!.value, asaas.cobrancas.get(julho.id)!.value, asaas.cobrancas.get(julho.id)!.dueDate]).toEqual([557.6, 697, "2028-07-10"]);
    expect((await faturas(e)).map((f: any) => f.valorCentavos)).toEqual([55760, 55760, 69700]);
    // A assinatura segue com desconto até 7 dias antes, e a rotina do dia seguinte não mexe de novo
    expect(asaas.assinaturas.get(sub)!.value).toBe(557.6);
    const pedidos = asaas.contar("POST", "/payments/");
    dia("2028-06-01");
    expect((await cron()).d).toMatchObject({ faturasAcertadas: 0 });
    expect(asaas.contar("POST", "/payments/")).toBe(pedidos);
    // Junho pago: a próxima renovação já é o valor cheio, a mais de 7 dias do fim do desconto
    asaas.pagar(junho.id, "2028-06-10"); await aviso(asaas.aviso("PAYMENT_RECEIVED", junho.id));
    dia("2028-06-11");
    expect((await srv.telaDaAssinatura(e, new Date())).resumo.proxima).toEqual({ data: "2028-07-10", valorCentavos: 69700 });
  });

  it("reajuste: a fatura gerada antes só muda depois do aviso à empresa; cancelado, ela volta; o Asaas fora do ar não desfaz nada pela metade", async () => {
    dia("2028-08-01");
    const e = await empresa("eFuturaReaj");
    expect((await assinarDo(e, PC, "PIX")).status).toBe(200);
    const sub = await subDa(e), primeira = asaas.cobrancasDa(sub)[0];
    asaas.pagar(primeira.id, "2028-08-01"); await aviso(asaas.aviso("PAYMENT_RECEIVED", primeira.id));
    const setembro = asaas.gerarProxima(sub), outubro = asaas.gerarProxima(sub);
    expect((await dono(e, { acao: "reajustar", valor: "750,00", data: "2028-10-01" })).status).toBe(200);
    dia("2028-08-22");
    for (const c of [setembro, outubro]) await aviso(asaas.aviso("PAYMENT_CREATED", c.id));
    const valores = () => [setembro, outubro].map((c) => asaas.cobrancas.get(c.id)!.value);
    // 40 dias antes: a empresa ainda não foi avisada, a fatura fica como está
    expect((await cron()).d).toMatchObject({ faturasAcertadas: 0, reajustesAvisados: 0 });
    expect(valores()).toEqual([697, 697]);
    // 30 dias antes: aviso e fatura no mesmo dia. O Asaas falhou: fica para a rodada seguinte
    dia("2028-09-01");
    asaas.falhar("POST /payments/");
    expect((await cron()).d).toMatchObject({ reajustesAvisados: 1, faturasAcertadas: 0, falhasFaturas: 1 });
    expect((await faturas(e)).map((f: any) => f.valorCentavos)).toEqual([69700, 69700, 69700]);
    expect((await cron()).d).toMatchObject({ reajustesAvisados: 0, faturasAcertadas: 1, falhasFaturas: 0 });
    expect(valores()).toEqual([697, 750]);
    // Cancelar com o Asaas fora do ar: o reajuste continua marcado; na segunda vez, a fatura volta ao valor de antes
    asaas.falhar("POST /payments/");
    expect((await dono(e, { acao: "cancelar-reajuste" })).status).toBeGreaterThanOrEqual(400);
    expect((await ass(e))!.reajusteCentavos).toBe(75000);
    expect((await dono(e, { acao: "cancelar-reajuste" })).status).toBe(200);
    expect(valores()).toEqual([697, 697]);
    expect((await faturas(e)).map((f: any) => f.valorCentavos)).toEqual([69700, 69700, 69700]);
  });

  it("o aviso de removida que chega atrasado não cancela a fatura que voltou, nem a paga, nem a assinatura nova", async () => {
    dia("2027-03-01");
    const e = await empresa("eRemovidaTarde");
    expect((await assinarDo(e, PE, "BOLETO")).status).toBe(200);
    const sub = await subDa(e);
    const [bol] = asaas.cobrancasDa(sub);
    dia("2027-03-12");
    asaas.mudar(bol.id, "OVERDUE");
    // Removida e restaurada no painel do Asaas; o aviso da remoção chega depois do da restauração
    const removida = asaas.aviso("PAYMENT_DELETED", bol.id, undefined, { deleted: true });
    await aviso(asaas.aviso("PAYMENT_RESTORED", bol.id));
    await aviso(removida);
    expect((await faturas(e))[0].situacao).toBe("VENCIDA");
    expect(await fase(e)).toEqual({ fase: "LEITURA", bloqueada: true }); // não libera quem deve
    asaas.pagar(bol.id, "2027-03-12");
    await aviso(asaas.aviso("PAYMENT_RECEIVED", bol.id));
    await aviso({ ...removida, id: "evt_removida_de_novo" });
    expect((await faturas(e))[0].situacao).toBe("PAGA");
    expect(await fase(e)).toEqual({ fase: "EM_DIA", bloqueada: false });
    // Removida de verdade: sai do que há a pagar
    const abr = asaas.gerarProxima(sub);
    await aviso(asaas.aviso("PAYMENT_CREATED", abr.id));
    asaas.cobrancas.get(abr.id)!.deleted = true;
    await aviso(asaas.aviso("PAYMENT_DELETED", abr.id));
    expect((await faturas(e)).map((f: any) => f.situacao)).toEqual(["PAGA", "CANCELADA"]);

    // Cancelou e assinou de novo: o aviso da assinatura antiga não mexe na nova
    expect((await cliente(e, { acao: "cancelar" })).status).toBe(200);
    const antiga = asaas.avisoDaAssinatura("SUBSCRIPTION_DELETED", sub);
    expect((await cliente(e, { acao: "assinar", planoId: PC, forma: "PIX" })).status).toBe(200);
    expect((await aviso(antiga)).d.resultado).toBe("desconhecido");
    expect((await ass(e))).toMatchObject({ situacao: "ATIVA", asaasAssinaturaId: asaas.ativasDa(e)[0].id });
  });

  it("vencida e paga ao mesmo tempo: a fatura termina paga, em qualquer ordem", async () => {
    dia("2027-03-01");
    const e = await empresa("eAoMesmoTempo");
    expect((await assinarDo(e, PE, "PIX")).status).toBe(200);
    const a = await ass(e);
    const [base] = asaas.cobrancasDa(a!.asaasAssinaturaId);
    for (let i = 0; i < 40; i++) {
      const id = `pay_corrida_${i}`;
      const c = { ...base, id };
      await srv.aplicarCobranca(a!, { ...c, status: "PENDING" });
      const paga = () => srv.aplicarCobranca(a!, { ...c, status: "RECEIVED", paymentDate: "2027-03-01" });
      const vencida = () => srv.aplicarCobranca(a!, { ...c, status: "OVERDUE" });
      await Promise.all(i % 2 ? [paga(), vencida()] : [vencida(), paga()]);
      expect((await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: id } })).situacao, `corrida ${i}`).toBe("PAGA");
    }
  });

  it("no fim: nenhuma empresa com duas assinaturas ativas no Asaas nem fatura repetida", async () => {
    const refs = new Set([...asaas.assinaturas.values()].map((s) => s.externalReference));
    for (const r of refs) expect(asaas.ativasDa(r!).length).toBeLessThanOrEqual(1);
    const ids = (await prisma.cobrancaFrivo.findMany({ select: { asaasCobrancaId: true } })).map((c: any) => c.asaasCobrancaId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
