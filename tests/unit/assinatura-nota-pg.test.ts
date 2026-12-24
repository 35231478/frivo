/**
 * Nota fiscal da mensalidade, automática pelo Asaas, contra o Asaas FALSO (tests/unit/helpers/asaas-falso) e o PostgreSQL
 * real, pelas rotas de verdade. Tudo fictício, inclusive os códigos e as alíquotas. Prova:
 *  - sem a chave da API: nenhum pedido ao Asaas, e não liga; em branco: diz o que falta e não liga;
 *  - ligada: assinatura antiga e nova recebem a emissão depois do pagamento; paga → emitida → a empresa baixa na fatura;
 *  - recusada: o motivo só ao dono; Tentar de novo corrige e emite; dois cliques não pedem duas notas;
 *  - aviso repetido, atrasado e forjado; aviso perdido corrigido na conferência; falha do Asaas não impede assinar;
 *  - desligar para a emissão; uma empresa nunca vê a nota da outra; só o dono do Frivo configura.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { AsaasFalso } from "./helpers/asaas-falso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nota_mensalidade_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-ficticio-do-webhook-de-teste";
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (id: string, empresaId: string, role = "ADMIN") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes: {} } }; };
const comoDono = () => como("uDono", "eCasa", "SUPER_ADMIN");

const CONFIG = {
  servicoNome: "Serviço fictício", servicoCodigo: "99.99", regime: "SIMPLES", aliquotaIss: "2,5", issRetido: "nao",
  retencaoPis: "0", retencaoCofins: "0", retencaoCsll: "0", retencaoInss: "0", retencaoIr: "0",
};

describe.skipIf(!URL_PG)("nota fiscal da mensalidade (PostgreSQL real, Asaas falso)", () => {
  let prisma: any;
  let asaas: AsaasFalso;
  let rota: typeof import("@/app/api/assinatura/route");
  let rotaNotas: typeof import("@/app/api/assinatura/notas/route");
  let rotaAviso: typeof import("@/app/api/webhooks/asaas/route");
  let rotaDono: typeof import("@/app/api/admin/assinaturas/[empresaId]/route");
  let rotaNota: typeof import("@/app/api/admin/assinaturas/nota/route");
  let rotaCron: typeof import("@/app/api/cron/assinaturas/route");
  let painel: typeof import("@/app/api/admin/assinaturas/route");
  let P = "";
  let n = 0;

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
    rotaNotas = await import("@/app/api/assinatura/notas/route");
    rotaAviso = await import("@/app/api/webhooks/asaas/route");
    rotaDono = await import("@/app/api/admin/assinaturas/[empresaId]/route");
    rotaNota = await import("@/app/api/admin/assinaturas/nota/route");
    rotaCron = await import("@/app/api/cron/assinaturas/route");
    painel = await import("@/app/api/admin/assinaturas/route");
    await prisma.empresa.create({ data: { id: "eCasa", nome: "Frivo (fictícia)", cnpj: "11.111.111/0001-11", email: "casa@frivo.exemplo" } });
    await prisma.usuario.create({ data: { id: "uDono", empresaId: "eCasa", nome: "Dono", email: "dono@frivo.exemplo", senha: "x", role: "SUPER_ADMIN" } });
    P = (await prisma.planoFrivo.create({ data: { ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 } })).id;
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
    asaas.recusaDaPrefeitura = null;
  });

  const dia = (d: string, h = "15") => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${d}T${h}:00:00.000Z`)); };
  const json = async (res: Response) => ({ status: res.status, d: await res.json() });
  const pedidoNota = (metodo: string, corpo?: object, busca = "") => new NextRequest(`http://localhost/api/admin/assinaturas/nota${busca}`, { method: metodo, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
  const lerNotaDono = async () => { comoDono(); return json(await rotaNota.GET(pedidoNota("GET"))); };
  const salvar = async (c: object) => { comoDono(); return json(await rotaNota.PUT(pedidoNota("PUT", c))); };
  const acao = async (c: object) => { comoDono(); return json(await rotaNota.POST(pedidoNota("POST", c))); };
  const aviso = async (corpo: object) => json(await rotaAviso.POST(new NextRequest("http://localhost/api/webhooks/asaas", { method: "POST", body: JSON.stringify(corpo), headers: { "asaas-access-token": TOKEN } })));
  const cron = async () => json(await rotaCron.GET(new NextRequest("http://localhost/api/cron/assinaturas", { headers: { authorization: "Bearer segredo-ficticio-do-cron" } })));
  const notasDa = async (e: string) => { como(`u_${e}`, e); return json(await rotaNotas.GET()); };
  const subDa = async (e: string) => (await prisma.assinaturaFrivo.findUnique({ where: { empresaId: e } })).asaasAssinaturaId as string;
  const fatura = async (e: string) => (await prisma.cobrancaFrivo.findFirst({ where: { empresaId: e }, orderBy: { vencimento: "desc" }, include: { nota: true } }));

  /** Empresa nova que assina no Pix. */
  async function assinante(id: string) {
    n++;
    await prisma.empresa.create({ data: { id, nome: `${id} Climatização (fictícia)`, cnpj: `90.${String(n).padStart(3, "0")}.000/0001-00`, email: `${id.toLowerCase()}@ficticia.exemplo` } });
    await prisma.usuario.create({ data: { id: `u_${id}`, empresaId: id, nome: `Adm ${id}`, email: `adm.${id.toLowerCase()}@ficticia.exemplo`, senha: "x", role: "ADMIN" } });
    comoDono();
    await rotaDono.PATCH(new NextRequest(`http://localhost/api/admin/assinaturas/${id}`, { method: "PATCH", body: JSON.stringify({ acao: "ligar-cobranca" }) }), { params: Promise.resolve({ empresaId: id }) });
    como(`u_${id}`, id);
    const r = await json(await rota.POST(new NextRequest("http://localhost/api/assinatura", { method: "POST", body: JSON.stringify({ acao: "assinar", planoId: P, forma: "PIX" }) })));
    expect(r.status).toBe(200);
    return id;
  }
  /** Paga a fatura aberta e manda o aviso do pagamento. Devolve a nota agendada (se houver). */
  async function pagar(e: string, d: string) {
    const c = asaas.cobrancasDa(await subDa(e)).at(-1)!;
    asaas.pagar(c.id, d);
    expect((await aviso(asaas.aviso("PAYMENT_RECEIVED", c.id))).d.resultado).toBe("aplicado");
    return asaas.notasDe(c.id)[0];
  }

  it("sem a chave da API: a configuração salva, mas não liga, não busca e nada chama o Asaas", async () => {
    dia("2027-03-01");
    delete process.env.ASAAS_API_KEY;
    vi.stubEnv("NODE_ENV", "production");
    try {
      const antes = asaas.pedidos.length;
      const p = await lerNotaDono();
      expect(p.d).toMatchObject({ modo: "desligado", ligada: false, pendentes: [], assinaturasComErro: [] });
      expect(Object.values(p.d.config).every((v) => v === null)).toBe(true);
      expect((await salvar(CONFIG)).status).toBe(200);
      expect(await acao({ acao: "ligar" })).toMatchObject({ status: 409, d: { erro: expect.stringContaining("Falta a chave do Asaas") } });
      comoDono();
      expect((await rotaNota.GET(pedidoNota("GET", undefined, "?servico=software"))).status).toBe(409);
      expect((await acao({ acao: "tentar", cobrancaId: "x" })).status).toBe(409);
      expect((await cron()).status).toBe(200);
      expect((await lerNotaDono()).d.ligada).toBe(false);
      expect(asaas.pedidos.length).toBe(antes);
    } finally {
      vi.unstubAllEnvs();
      await prisma.notaFrivoConfig.deleteMany();
    }
  });

  it("em branco: diz o que falta e não liga; com o que é inválido, não salva", async () => {
    dia("2027-03-01");
    expect(await acao({ acao: "ligar" })).toMatchObject({ status: 409, d: { erro: expect.stringMatching(/^Falta preencher: nome do serviço, código do serviço, regime tributário, alíquota do ISS/) } });
    const r = await salvar({ ...CONFIG, aliquotaIss: "" });
    expect(r.d.faltas).toEqual([{ campo: "aliquotaIss", rotulo: "alíquota do ISS" }]);
    expect(await acao({ acao: "ligar" })).toMatchObject({ status: 409, d: { erro: "Falta preencher: alíquota do ISS." } });
    expect(await salvar({ ...CONFIG, aliquotaIss: "200" })).toMatchObject({ status: 400, d: { erros: { aliquotaIss: expect.any(String) } } });
    expect((await lerNotaDono()).d).toMatchObject({ ligada: false, config: { aliquotaIss: null } });
  });

  it("desligada: assinar e pagar não configuram nem emitem nada", async () => {
    dia("2027-03-02");
    const e = await assinante("eAntiga");
    expect(await pagar(e, "2027-03-02")).toBeUndefined();
    expect(asaas.configNotas.size).toBe(0);
    expect(asaas.pedidos.some((p) => p.caminho.includes("invoiceSettings"))).toBe(false);
    expect((await notasDa(e)).d).toEqual({ notas: {}, numeros: {}, emEmissao: [] });
  });

  it("ligada: vai para quem já assina e para quem assina depois, com os valores da configuração", async () => {
    dia("2027-03-10");
    expect((await salvar(CONFIG)).status).toBe(200);
    expect(await acao({ acao: "ligar" })).toMatchObject({ status: 200, d: { ligada: true, faltas: [], assinaturasComErro: [] } });
    const corpo = { municipalServiceCode: "99.99", municipalServiceName: "Serviço fictício", effectiveDatePeriod: "ON_PAYMENT_CONFIRMATION", taxes: { retainIss: false, iss: 2.5, pis: 0, cofins: 0, csll: 0, inss: 0, ir: 0 } };
    expect(asaas.configNotas.get(await subDa("eAntiga"))).toEqual(corpo);
    const e = await assinante("eNova");
    expect(asaas.configNotas.get(await subDa(e))).toEqual(corpo);
    // Ligada, a configuração não pode ficar incompleta; a mudança vai para todas na hora
    expect(await salvar({ ...CONFIG, aliquotaIss: "" })).toMatchObject({ status: 400, d: { erros: { aliquotaIss: "Obrigatório com a nota ligada." } } });
    expect((await salvar({ ...CONFIG, aliquotaIss: "3" })).status).toBe(200);
    for (const x of ["eAntiga", "eNova"]) expect(asaas.configNotas.get(await subDa(x))?.taxes.iss).toBe(3);
    // Salvar sem mudar nada não fala com o Asaas
    const antes = asaas.pedidos.length;
    await salvar({ ...CONFIG, aliquotaIss: "3" });
    expect(asaas.pedidos.length).toBe(antes);
  });

  it("paga → em emissão → emitida: a empresa baixa na linha da fatura; repetido, atrasado e forjado não mudam", async () => {
    dia("2027-03-11");
    const e = "eNova";
    const nota = await pagar(e, "2027-03-11");
    expect(nota).toMatchObject({ status: "SCHEDULED", municipalServiceCode: "99.99" });
    const f = await fatura(e);
    expect((await aviso(asaas.avisoDaNota("INVOICE_CREATED", nota))).d.resultado).toBe("aplicado");
    expect((await notasDa(e)).d).toEqual({ notas: {}, numeros: {}, emEmissao: [f.id] });
    // Forjado: diz que foi autorizada, com um link; o Frivo relê no Asaas e continua agendada
    await aviso(asaas.avisoDaNota("INVOICE_AUTHORIZED", nota, undefined, { status: "AUTHORIZED", pdfUrl: "https://golpe.exemplo/x.pdf", number: "1" }));
    expect((await notasDa(e)).d.notas).toEqual({});

    const agendada = { ...nota };
    asaas.emitir(nota);
    const evento = asaas.avisoDaNota("INVOICE_AUTHORIZED", nota, "evt_nota_1");
    expect((await aviso(evento)).d.resultado).toBe("aplicado");
    expect((await aviso(evento)).d.resultado).toBe("repetido");
    await aviso(asaas.avisoDaNota("INVOICE_CREATED", agendada));
    expect((await notasDa(e)).d).toEqual({ notas: { [f.id]: nota.pdfUrl }, numeros: { [f.id]: nota.number }, emEmissao: [] });
    // Já gravada: a tela da empresa não depende do Asaas
    const consultas = asaas.contar("GET", "/invoices?");
    expect((await notasDa(e)).status).toBe(200);
    expect(asaas.contar("GET", "/invoices?")).toBe(consultas);
    expect((await notasDa("eAntiga")).d.notas).toEqual({});
    expect(await prisma.assinaturaFrivoEvento.count({ where: { empresaId: e, tipo: "NOTA_FISCAL", descricao: `Nota fiscal nº ${nota.number} emitida.` } })).toBe(1);
    expect((await lerNotaDono()).d).toMatchObject({ emitidas: 1, pendentes: [] });
  });

  it("recusada: o motivo só para o dono; Tentar de novo corrige com a configuração atual e emite", async () => {
    dia("2027-03-12");
    const e = await assinante("eRecusa");
    asaas.recusaDaPrefeitura = "Alíquota do ISS diferente da cadastrada na prefeitura.";
    const nota = await pagar(e, "2027-03-12");
    asaas.emitir(nota);
    await aviso(asaas.avisoDaNota("INVOICE_ERROR", nota));
    const f = await fatura(e);
    const dono = await lerNotaDono();
    expect(dono.d.pendentes).toEqual([{
      cobrancaId: f.id, empresaNome: "eRecusa Climatização (fictícia)", vencimento: "2027-03-12", valorCentavos: 39700, tipo: "RECUSADA",
      motivo: "Alíquota do ISS diferente da cadastrada na prefeitura.", tentativas: 0,
    }]);
    comoDono();
    expect((await json(await painel.GET())).d.resumo.notasComProblema).toBe(1);
    const daEmpresa = await notasDa(e);
    expect(daEmpresa.d).toEqual({ notas: {}, numeros: {}, emEmissao: [] });
    expect(JSON.stringify(daEmpresa.d)).not.toContain("prefeitura");

    // Ainda recusada: o motivo continua e a tentativa conta
    const r1 = await acao({ acao: "tentar", cobrancaId: f.id });
    expect(r1.d.pendentes).toMatchObject([{ tipo: "RECUSADA", tentativas: 1 }]);
    // Corrigida: a mesma nota, com a alíquota de agora
    asaas.recusaDaPrefeitura = null;
    await salvar({ ...CONFIG, aliquotaIss: "4" });
    const r2 = await acao({ acao: "tentar", cobrancaId: f.id });
    expect(r2).toMatchObject({ status: 200, d: { pendentes: [] } });
    expect(asaas.notasDe(f.asaasCobrancaId)).toHaveLength(1);
    expect(asaas.notasDe(f.asaasCobrancaId)[0]).toMatchObject({ status: "AUTHORIZED", taxes: { iss: 4 } });
    expect((await notasDa(e)).d.notas[f.id]).toMatch(/^https:/);
    // Emitida: não há o que tentar
    expect((await acao({ acao: "tentar", cobrancaId: f.id })).status).toBe(409);
  });

  it("recusada pelo código do serviço: corrigido o código, sai uma nota nova (o Asaas não troca o serviço da velha)", async () => {
    dia("2027-03-13");
    const e = await assinante("eServico");
    asaas.recusaDaPrefeitura = "Código do serviço inválido.";
    const nota = await pagar(e, "2027-03-13");
    asaas.emitir(nota);
    await aviso(asaas.avisoDaNota("INVOICE_ERROR", nota));
    asaas.recusaDaPrefeitura = null;
    await salvar({ ...CONFIG, aliquotaIss: "4", servicoCodigo: "88.88" });
    const f = await fatura(e);
    expect((await acao({ acao: "tentar", cobrancaId: f.id })).d.pendentes).toEqual([]);
    expect(asaas.notasDe(f.asaasCobrancaId).map((x) => [x.status, x.municipalServiceCode])).toEqual([["ERROR", "99.99"], ["AUTHORIZED", "88.88"]]);
    // O aviso atrasado da nota velha não derruba a nova
    await aviso(asaas.avisoDaNota("INVOICE_ERROR", nota));
    expect((await fatura(e)).nota.situacao).toBe("EMITIDA");
  });

  it("o Asaas recusa a configuração na hora de assinar: a empresa assina, o dono vê e a rotina acerta", async () => {
    dia("2027-03-14");
    // Só o POST da configuração cai
    const original = asaas.configNotas.set.bind(asaas.configNotas);
    asaas.configNotas.set = () => { throw new Error("fora do ar"); };
    let e = "";
    try { e = await assinante("eFalha"); } finally { asaas.configNotas.set = original; }
    expect((await lerNotaDono()).d.assinaturasComErro).toMatchObject([{ empresaId: e }]);
    // Pagou antes de a configuração chegar: no dia seguinte aparece como paga sem nota
    expect(await pagar(e, "2027-03-14")).toBeUndefined();
    dia("2027-03-15");
    expect((await cron()).status).toBe(200);
    const p = await lerNotaDono();
    expect(p.d.assinaturasComErro).toEqual([]);
    expect(asaas.configNotas.has(await subDa(e))).toBe(true);
    const f = await fatura(e);
    expect(p.d.pendentes).toMatchObject([{ cobrancaId: f.id, tipo: "SEM_NOTA" }]);

    // Dois cliques juntos: uma nota só
    const [a, b] = await Promise.all([acao({ acao: "tentar", cobrancaId: f.id }), acao({ acao: "tentar", cobrancaId: f.id })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(asaas.notasDe(f.asaasCobrancaId)).toHaveLength(1);
    expect((await fatura(e)).nota.situacao).toBe("EMITIDA");
  });

  it("aviso perdido: a conferência diária traz a emitida e a recusada", async () => {
    dia("2027-03-16");
    const [e1, e2] = [await assinante("ePerdida1"), await assinante("ePerdida2")];
    asaas.emitir(await pagar(e1, "2027-03-16"));
    asaas.recusaDaPrefeitura = "Tomador sem inscrição.";
    asaas.emitir(await pagar(e2, "2027-03-16"));
    asaas.recusaDaPrefeitura = null;
    expect((await fatura(e1)).nota).toBeNull();
    const r = await cron();
    expect(r.status).toBe(200);
    expect((await fatura(e1)).nota.situacao).toBe("EMITIDA");
    expect((await fatura(e2)).nota).toMatchObject({ situacao: "RECUSADA", motivo: "Tomador sem inscrição." });
    // Nada mudou: a segunda rodada não regrava
    const antes = (await fatura(e1)).nota.atualizadoEm.getTime();
    dia("2027-03-17");
    await cron();
    expect((await fatura(e1)).nota.atualizadoEm.getTime()).toBe(antes);
  });

  it("estornada com a nota emitida: aparece ao dono, sem Tentar de novo", async () => {
    dia("2027-03-18");
    const f = await fatura("ePerdida1");
    asaas.mudar(f.asaasCobrancaId, "REFUNDED");
    await aviso(asaas.aviso("PAYMENT_REFUNDED", f.asaasCobrancaId));
    expect((await lerNotaDono()).d.pendentes).toContainEqual(expect.objectContaining({ cobrancaId: f.id, tipo: "ESTORNADA" }));
    expect((await acao({ acao: "tentar", cobrancaId: f.id })).status).toBe(409);
  });

  it("nota de cobrança que não é do Frivo: registrada e sem efeito; nota de cobrança ainda não gravada entra com ela", async () => {
    dia("2027-03-19");
    expect((await aviso({ id: "evt_estranha", event: "INVOICE_AUTHORIZED", invoice: { id: "inv_de_fora", payment: "pay_de_fora", status: "AUTHORIZED" } })).d.resultado).toBe("desconhecido");
    const prox = asaas.gerarProxima(await subDa("eAntiga"));
    asaas.pagar(prox.id, "2027-03-19");
    const nota = asaas.emitir(asaas.notasDe(prox.id)[0]);
    expect((await aviso(asaas.avisoDaNota("INVOICE_AUTHORIZED", nota))).d.resultado).toBe("aplicado");
    expect((await fatura("eAntiga"))).toMatchObject({ asaasCobrancaId: prox.id, situacao: "PAGA", nota: { situacao: "EMITIDA" } });
  });

  it("desligar: a emissão sai de todas as assinaturas e a próxima paga fica sem nota; as emitidas continuam", async () => {
    dia("2027-03-20");
    expect((await acao({ acao: "desligar" })).d.ligada).toBe(false);
    expect(asaas.configNotas.size).toBe(0);
    const prox = asaas.gerarProxima(await subDa("eNova"));
    await aviso(asaas.aviso("PAYMENT_CREATED", prox.id));
    expect(await pagar("eNova", "2027-04-11")).toBeUndefined();
    dia("2027-04-13");
    await cron();
    const p = await lerNotaDono();
    expect(p.d.pendentes.filter((x: any) => x.tipo === "SEM_NOTA")).toEqual([]);
    expect(p.d.emitidas).toBeGreaterThan(0);
    expect(Object.keys((await notasDa("eNova")).d.notas)).toHaveLength(1);
  });

  it("busca na lista da prefeitura e permissões: só o dono do Frivo", async () => {
    comoDono();
    expect((await json(await rotaNota.GET(pedidoNota("GET", undefined, "?servico=software")))).d).toEqual({ servicos: [{ id: "77", descricao: "1.05 | Licenciamento de software (fictício)" }] });
    como("u_eNova", "eNova");
    for (const r of [await rotaNota.GET(pedidoNota("GET")), await rotaNota.PUT(pedidoNota("PUT", CONFIG)), await rotaNota.POST(pedidoNota("POST", { acao: "ligar" }))]) expect(r.status).toBe(403);
    como("u_eNova", "eNova", "TECNICO");
    expect((await rotaNotas.GET()).status).toBe(403);
  });

  it("antes de o SQL ser aplicado: nada quebra, e o dono vê que falta", async () => {
    await prisma.$executeRawUnsafe(`ALTER TABLE "notas_frivo" RENAME TO "x_notas"`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "notas_frivo_config" RENAME TO "x_config"`);
    try {
      expect((await lerNotaDono()).d).toMatchObject({ faltaSql: true, ligada: false });
      expect((await salvar(CONFIG)).status).toBe(409);
      comoDono();
      expect((await painel.GET()).status).toBe(200);
      expect((await notasDa("eNova")).status).toBe(200);
      expect((await cron()).status).toBe(200);
      expect((await aviso({ id: "evt_sem_sql", event: "INVOICE_AUTHORIZED", invoice: { id: "i", payment: (await prisma.cobrancaFrivo.findFirst()).asaasCobrancaId, status: "AUTHORIZED" } })).status).toBe(200);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "x_notas" RENAME TO "notas_frivo"`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "x_config" RENAME TO "notas_frivo_config"`);
    }
  });
});
