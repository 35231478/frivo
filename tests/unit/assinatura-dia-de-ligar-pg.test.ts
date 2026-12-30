/**
 * O roteiro do dia de ligar o Asaas (docs/assinatura/dia-de-ligar.md), na ordem dele, em ambiente de produção e contra o
 * Asaas falso: a chave entra e ninguém muda; a empresa de teste paga R$ 5,00 no Pix com um cupom; estorno; cancelamento; e
 * a volta atrás, com a chave retirada. Se um passo do roteiro deixar de valer, reprova aqui. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { AsaasFalso } from "./helpers/asaas-falso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dia_de_ligar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-ficticio-do-webhook-de-teste";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("o dia de ligar o Asaas, na ordem do roteiro (PostgreSQL real)", () => {
  let prisma: any;
  let asaas: AsaasFalso;
  let rota: typeof import("@/app/api/assinatura/route");
  let rotaAviso: typeof import("@/app/api/webhooks/asaas/route");
  let rotaDono: typeof import("@/app/api/admin/assinaturas/[empresaId]/route");
  let rotaCupons: typeof import("@/app/api/admin/assinaturas/cupons/route");
  let srv: typeof import("@/lib/assinatura/servidor");
  let sessaoAss: typeof import("@/lib/assinatura/acesso-sessao");
  let essencial = "";

  beforeAll(async () => {
    asaas = await new AsaasFalso().iniciar();
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/assinatura/route");
    rotaAviso = await import("@/app/api/webhooks/asaas/route");
    rotaDono = await import("@/app/api/admin/assinaturas/[empresaId]/route");
    rotaCupons = await import("@/app/api/admin/assinaturas/cupons/route");
    srv = await import("@/lib/assinatura/servidor");
    sessaoAss = await import("@/lib/assinatura/acesso-sessao");
    for (const [i, e] of ["eDono", "eJaUsa", "eTeste"].entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `${e} (fictícia)`, cnpj: `4${i}.111.111/0001-1${i}`, email: `${e.toLowerCase()}@ficticia.exemplo` } });
      await prisma.usuario.create({ data: { id: `u_${e}`, empresaId: e, nome: `Adm ${e}`, email: `adm.${e.toLowerCase()}@ficticia.exemplo`, senha: "x", role: e === "eDono" ? "SUPER_ADMIN" : "ADMIN" } });
    }
    essencial = (await prisma.planoFrivo.create({ data: { ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 } })).id;
    vi.stubEnv("NODE_ENV", "production");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T13:00:00.000Z"));
  });

  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await asaas?.parar();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const como = (e: string) => { sessao.atual = { user: { id: `u_${e}`, name: "Adm", email: "adm@ficticia.exemplo", empresaId: e, role: e === "eDono" ? "SUPER_ADMIN" : "ADMIN", permissoes: {} } }; };
  const json = async (r: Response) => ({ status: r.status, d: await r.json() });
  const pedido = (metodo: string, corpo: object, cabecalhos: Record<string, string> = {}) => new NextRequest("http://localhost/api", { method: metodo, body: JSON.stringify(corpo), headers: cabecalhos });
  const dono = async (empresaId: string, corpo: object) => { como("eDono"); return json(await rotaDono.PATCH(pedido("PATCH", corpo), { params: Promise.resolve({ empresaId }) })); };
  const cliente = async (corpo: object) => { como("eTeste"); return json(await rota.POST(pedido("POST", corpo))); };
  const tela = async (e: string) => { como(e); return (await rota.GET()).status; };
  const aviso = async (corpo: object, token = TOKEN) => json(await rotaAviso.POST(pedido("POST", corpo, { "asaas-access-token": token })));
  const travada = async (e: string) => sessaoAss.assinaturaBloqueadaDe(await prisma.assinaturaFrivo.findUnique({ where: { empresaId: e }, ...sessaoAss.ASSINATURA_DA_SESSAO }));
  const linha = async (e: string) => (await srv.painelDoDono()).linhas.find((l) => l.empresaId === e)!;
  let cobranca = "";

  it("a chave e o token entram: o painel liga, e quem já usa continua com uso livre", async () => {
    expect((await srv.painelDoDono()).modo).toBe("desligado");
    vi.stubEnv("ASAAS_API_KEY", "chave-ficticia-de-teste");
    vi.stubEnv("ASAAS_API_URL", asaas.url);
    vi.stubEnv("ASAAS_WEBHOOK_TOKEN", TOKEN);
    expect((await srv.painelDoDono()).modo).toBe("real");
    for (const e of ["eJaUsa", "eTeste"]) {
      expect((await linha(e)).rotulo).toBe("Uso livre");
      expect(await tela(e)).toBe(404);
      expect(await travada(e)).toBe(false);
    }
    expect((await aviso({ id: "evt_x", event: "PAYMENT_RECEIVED" }, "outro-token")).status).toBe(401);
  });

  it("a empresa de teste paga R$ 5,00: cupom de R$ 392,00 no Essencial, Pix, e libera na hora", async () => {
    como("eDono");
    const c = await json(await rotaCupons.POST(pedido("POST", { codigo: "TESTE5", tipoDesconto: "VALOR_FIXO", valorDesconto: "392,00", meses: 1, limiteUsos: 1, planoId: essencial })));
    expect(c.status, JSON.stringify(c.d)).toBe(200);
    expect((await dono("eTeste", { acao: "ligar-cobranca" })).status).toBe(200);
    const r = await cliente({ acao: "assinar", planoId: essencial, forma: "PIX", cupom: "TESTE5" });
    expect(r.status, JSON.stringify(r.d)).toBe(200);
    const [fatura] = asaas.cobrancasDa(asaas.ativasDa("eTeste")[0].id);
    expect(fatura).toMatchObject({ value: 5, dueDate: "2027-01-05", billingType: "PIX" });
    expect(r.d.cobrancas[0]).toMatchObject({ valorCentavos: 500, situacao: "PENDENTE", link: fatura.invoiceUrl });
    cobranca = fatura.id;
    asaas.pagar(cobranca, "2027-01-05");
    expect((await aviso(asaas.aviso("PAYMENT_RECEIVED", cobranca))).d.resultado).toBe("aplicado");
    expect(await linha("eTeste")).toMatchObject({ fase: "EM_DIA", assinou: true });
    // O cupom de uma empresa só não serve para outra
    expect((await dono("eJaUsa", { acao: "aplicar-cupom", cupom: "TESTE5" })).status).toBe(409);
  });

  it("o estorno aparece na fatura; o cancelamento para a cobrança no Asaas; a empresa de teste fica isenta", async () => {
    asaas.mudar(cobranca, "REFUNDED");
    await aviso(asaas.aviso("PAYMENT_REFUNDED", cobranca));
    expect((await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: cobranca } })).situacao).toBe("ESTORNADA");
    expect((await dono("eTeste", { acao: "cancelar" })).status).toBe(200);
    expect(asaas.ativasDa("eTeste")).toHaveLength(0);
    expect((await dono("eTeste", { acao: "isentar" })).status).toBe(200);
    expect(await travada("eTeste")).toBe(false);
  });

  it("a volta atrás: cancelar vem antes de tirar a chave; sem a chave, ninguém trava nem vê a assinatura", async () => {
    expect((await dono("eTeste", { acao: "tirar-isencao" })).status).toBe(200);
    expect((await cliente({ acao: "assinar", planoId: essencial, forma: "PIX" })).status).toBe(200);
    vi.setSystemTime(new Date("2027-01-20T13:00:00.000Z"));
    expect(await travada("eTeste")).toBe(true); // venceu e não pagou
    vi.stubEnv("ASAAS_API_KEY", "");
    for (const e of ["eJaUsa", "eTeste"]) { expect(await travada(e)).toBe(false); expect(await tela(e)).toBe(404); }
    // Sem a chave, o Frivo não consegue parar a cobrança no Asaas
    expect((await dono("eTeste", { acao: "cancelar" })).status).toBe(409);
    expect(asaas.ativasDa("eTeste")).toHaveLength(1);
    vi.stubEnv("ASAAS_API_KEY", "chave-ficticia-de-teste");
    expect((await dono("eTeste", { acao: "cancelar" })).status).toBe(200);
    expect(asaas.ativasDa("eTeste")).toHaveLength(0);
    expect(await prisma.assinaturaFrivo.count({ where: { empresaId: "eJaUsa" } })).toBe(0);
  });
});
