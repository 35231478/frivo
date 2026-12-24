/**
 * PARAR DE RECEBER em PostgreSQL real, com o Resend FALSO (nada sai da máquina): o aviso opcional leva o link e não vai
 * para quem parou; o obrigatório sai sempre; o link vale só para aquela empresa, aquele assunto e aqueles e-mails; sem a
 * tabela, tudo sai como antes; e o SQL de produção cria a tabela igual à do Prisma.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/parar-de-receber-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { grupoDoTipo, semQuemParou } from "@/lib/mensagens/parar";
import { lerTokenDeAvisos, tokenDeAvisos } from "@/lib/mensagens/parar-link";
import { TEMPLATES_PADRAO } from "@/lib/email-templates";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_parar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-14_avisos_parados.sql");
const APP = "https://app.exemplo";
vi.setConfig({ testTimeout: 60_000 });
process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-com-tamanho-suficiente";

const h = vi.hoisted(() => ({ emails: [] as any[], escritorio: null as any, portal: null as any, ip: "9.9.9.9" }));
vi.mock("next/headers", async (orig) => ({ ...(await orig<object>()), headers: vi.fn(async () => new Headers({ "x-forwarded-for": h.ip })) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.escritorio) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => h.portal) }));
vi.mock("@/lib/portal/modulos-server", async (orig) => ({ ...(await orig<any>()), exigirPortalNaApi: vi.fn(async () => null) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { h.emails.push(m); return { data: { id: "x" } }; } }; } }));

describe("o que o cliente pode desligar", () => {
  it("só lembrete e cortesia: cobrança em atraso, boleto, nota, orçamento enviado, relatório, PMOC e acesso saem sempre", () => {
    const opcionais = TEMPLATES_PADRAO.filter((t) => grupoDoTipo(t.tipo)).map((t) => t.tipo).sort();
    expect(opcionais).toEqual(["CONFIRMACAO_PAGAMENTO", "LEMBRETE_VENCIMENTO", "ORCAMENTO_APROVADO_SEM_OS", "ORCAMENTO_NAO_RESPONDIDO", "ORCAMENTO_VENCENDO", "ORCAMENTO_VENCIDO", "PEDIDO_CLIENTE_LEMBRETE", "PEDIDO_CLIENTE_LEMBRETE_SEM_PORTAL", "TECNICO_A_CAMINHO", "TECNICO_CHEGOU"]);
  });

  it("quem parou sai do Para e das cópias; sem ninguém no Para, a primeira cópia sobe; ninguém = não sai", () => {
    expect(semQuemParou(["A@x.com"], ["b@x.com", "c@x.com"], new Set(["a@x.com"]))).toEqual({ para: ["b@x.com"], cc: ["c@x.com"] });
    expect(semQuemParou(["a@x.com"], ["b@x.com"], new Set(["b@x.com"]))).toEqual({ para: ["a@x.com"], cc: [] });
    expect(semQuemParou(["a@x.com"], [], new Set(["a@x.com"]))).toBeNull();
  });

  it("o link: vai e volta igual; trocar uma letra dos dados ou da assinatura não abre", () => {
    const d = { empresaId: "e1", grupo: "VISITA" as const, emails: ["ana@x.com"] };
    const t = tokenDeAvisos(d)!;
    expect(lerTokenDeAvisos(t)).toEqual(d);
    const outro = tokenDeAvisos({ ...d, empresaId: "e2" })!;
    expect(lerTokenDeAvisos(`${outro.split(".")[0]}.${t.split(".")[1]}`)).toBeNull();
    for (const ruim of ["", "x", t.slice(0, -1), `${t}.x`]) expect(lerTokenDeAvisos(ruim)).toBeNull();
  });
});

describe.skipIf(!URL_PG)("parar de receber (PostgreSQL real, Resend falso)", () => {
  let prisma: any, enviarEmail: typeof import("@/lib/email").enviarEmail;
  const psql = (...args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8" }).trim();
  const mandar = (tipo: string, para: string | string[], cc: string[] = [], empresaId = "e1") =>
    enviarEmail(empresaId, { tipo, para, cc, referenciaId: "x", referenciaTipo: "ContaReceber", variaveis: { cliente_nome: "Ana", numero_os: "OS-1" } });
  async function rota(caminho: string, metodo: string, corpo: unknown, params: Record<string, string> = {}, tipo = "application/json") {
    const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
    const req = new NextRequest(`${APP}/x`, { method: metodo, headers: { "Content-Type": tipo }, body: corpo === undefined ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return { status: r.status, json: await r.json() };
  }
  const tokenDoUltimo = () => /\/avisos\/([^"]+)"/.exec(h.emails.at(-1).html)![1];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_URL = APP;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ enviarEmail } = await import("@/lib/email"));
    const { criptografar } = await import("@/lib/crypto");
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: e, email: `${e}@x.test` } });
      await prisma.emailConfig.create({ data: { empresaId: e, apiKey: criptografar("re_ficticia"), remetente: `contato@${e}.exemplo`, ativo: true } });
    }
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio", cpfCnpj: "1", email: "fin@colegio.exemplo" } });
    await prisma.contatoCliente.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Ana", email: "Ana@colegio.exemplo" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => { h.emails.length = 0; await prisma.avisoParado.deleteMany({}); });

  it("o opcional leva o link e o cabeçalho; o obrigatório, não", async () => {
    await mandar("LEMBRETE_VENCIMENTO", "ana@colegio.exemplo");
    expect(h.emails[0].html).toContain("Parar de receber estes avisos");
    expect(h.emails[0].headers["List-Unsubscribe"]).toMatch(new RegExp(`^<${APP}/api/publico/avisos/`));
    expect(h.emails[0].headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    await mandar("COBRANCA_ATRASO", "ana@colegio.exemplo");
    expect(h.emails[1].html).not.toContain("Parar de receber");
    expect(h.emails[1].headers).toBeUndefined();
  });

  it("parou pelo link: aquele assunto não vai mais; os outros, os obrigatórios e os colegas seguem; voltar a receber desfaz", async () => {
    await mandar("LEMBRETE_VENCIMENTO", "Ana@colegio.exemplo", ["rui@colegio.exemplo"]);
    expect(h.emails[0].headers, "com cópia, o provedor abre a página: não se sabe quem clicou").toEqual({ "List-Unsubscribe": expect.stringMatching(new RegExp(`^<${APP}/avisos/`)) });
    const token = tokenDoUltimo();
    expect(await rota("api/publico/avisos/[token]", "POST", { email: "ana@colegio.exemplo", receber: false }, { token })).toEqual({ status: 200, json: { ok: true, email: "ana@colegio.exemplo", receber: false } });
    await rota("api/publico/avisos/[token]", "POST", { email: "ana@colegio.exemplo", receber: false }, { token }); // de novo: nada muda
    expect(await prisma.avisoParado.count()).toBe(1);

    h.emails.length = 0;
    expect(await mandar("LEMBRETE_VENCIMENTO", "Ana@colegio.exemplo", ["rui@colegio.exemplo"])).toMatchObject({ ok: true, para: "rui@colegio.exemplo", cc: [] });
    expect(await mandar("LEMBRETE_VENCIMENTO", "ana@colegio.exemplo")).toMatchObject({ ok: false, semDestinatario: true });
    await mandar("COBRANCA_ATRASO", "ana@colegio.exemplo");
    await mandar("CONFIRMACAO_PAGAMENTO", "ana@colegio.exemplo");
    await mandar("LEMBRETE_VENCIMENTO", "ana@colegio.exemplo", [], "e2");
    expect(h.emails.map((m) => m.to)).toEqual(["rui@colegio.exemplo", "ana@colegio.exemplo", "ana@colegio.exemplo", "ana@colegio.exemplo"]);

    await rota("api/publico/avisos/[token]", "POST", { email: "ana@colegio.exemplo", receber: true }, { token });
    expect(await mandar("LEMBRETE_VENCIMENTO", "ana@colegio.exemplo")).toMatchObject({ ok: true });
  });

  it("um clique do provedor só com um e-mail; e-mail fora do link e link adulterado são recusados", async () => {
    await mandar("TECNICO_A_CAMINHO", "ana@colegio.exemplo");
    const um = tokenDoUltimo();
    expect((await rota("api/publico/avisos/[token]", "POST", { email: "rui@colegio.exemplo", receber: false }, { token: um })).status).toBe(400);
    expect((await rota("api/publico/avisos/[token]", "POST", { email: "ana@colegio.exemplo", receber: false }, { token: `${um}x` })).status).toBe(404);
    expect(await prisma.avisoParado.count()).toBe(0);
    expect((await rota("api/publico/avisos/[token]", "POST", "List-Unsubscribe=One-Click", { token: um }, "application/x-www-form-urlencoded")).status).toBe(200);
    expect(await prisma.avisoParado.findFirst()).toMatchObject({ empresaId: "e1", email: "ana@colegio.exemplo", grupo: "VISITA" });
    const dois = tokenDeAvisos({ empresaId: "e1", grupo: "VISITA", emails: ["ana@colegio.exemplo", "rui@colegio.exemplo"] })!;
    expect((await rota("api/publico/avisos/[token]", "POST", "List-Unsubscribe=One-Click", { token: dois }, "application/x-www-form-urlencoded")).status).toBe(400);
  });

  it("Minha conta do portal muda só o próprio e-mail; o escritório vê, e só o da empresa dele", async () => {
    expect((await rota("api/portal/avisos", "PATCH", { grupo: "VISITA", receber: false })).status).toBe(401);
    h.portal = { user: { id: "k1", empresaId: "e1", clienteId: "c1" } };
    expect((await rota("api/portal/avisos", "PATCH", { grupo: "COBRANCA", receber: false })).status).toBe(400);
    expect((await rota("api/portal/avisos", "PATCH", { grupo: "VISITA", receber: false, email: "rui@x.com" })).status).toBe(400);
    expect((await rota("api/portal/avisos", "PATCH", { grupo: "VISITA", receber: false })).status).toBe(200);
    await prisma.avisoParado.create({ data: { empresaId: "e2", email: "fin@colegio.exemplo", grupo: "PAGAMENTO" } });

    expect((await rota("api/clientes/[id]/avisos-parados", "GET", undefined, { id: "c1" })).status).toBe(401);
    const entrar = (empresaId: string, permissoes: unknown = permissoesTotais(), role = "ADMIN") => { h.escritorio = { user: { id: "u", empresaId, role, permissoes } }; };
    entrar("e1");
    expect((await rota("api/clientes/[id]/avisos-parados", "GET", undefined, { id: "c1" })).json).toEqual([{ email: "ana@colegio.exemplo", avisos: ["Avisos da visita"] }]);
    entrar("e2");
    expect((await rota("api/clientes/[id]/avisos-parados", "GET", undefined, { id: "c1" })).status).toBe(404);
    entrar("e1", {}, "TECNICO");
    expect((await rota("api/clientes/[id]/avisos-parados", "GET", undefined, { id: "c1" })).status).toBe(403);
  });

  it("limite de tentativas: link recusado conta por IP, na página e na ação; a mudança conta por link, e o link bom não para por causa do IP", async () => {
    const { NextRequest: Req } = await import("next/server");
    const { POST } = await import("@/app/api/publico/avisos/[token]/route");
    const pagina = (await import("@/app/(publico)/avisos/[token]/page")).default;
    const bom = tokenDeAvisos({ empresaId: "e1", grupo: "VISITA", emails: ["ana@colegio.exemplo"] })!;
    const mudar = async (token: string, ip: string, receber = false) =>
      (await POST(new Req(`${APP}/x`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ email: "ana@colegio.exemplo", receber }) }), { params: Promise.resolve({ token }) })).status;
    const abrir = async (token: string, ip: string) => { h.ip = ip; const r: any = await pagina({ params: Promise.resolve({ token }) }); return r.props.aguardeMin ?? r.props["data-pagina-avisos"] ?? "indisponivel"; };
    await prisma.tentativaAcesso.deleteMany();
    for (let i = 0; i < 10; i++) { expect(await mudar(`${bom}x`, "1.1.1.1")).toBe(404); expect(await abrir(`${bom}x`, "1.1.1.1")).toBe("indisponivel"); }
    expect(await mudar(`${bom}x`, "1.1.1.1")).toBe(429);
    expect(await abrir(`${bom}x`, "1.1.1.1")).toBe(60);
    expect(await mudar(`${bom}x`, "2.2.2.2")).toBe(404);
    expect(await abrir(bom, "1.1.1.1")).toBe("VISITA");
    for (let i = 0; i < 30; i++) expect(await mudar(bom, "1.1.1.1", i % 2 === 1)).toBe(200);
    expect(await mudar(bom, "3.3.3.3")).toBe(429);
    expect(await prisma.avisoParado.count(), "a mudança recusada não grava").toBe(0);
    const outro = tokenDeAvisos({ empresaId: "e1", grupo: "VISITA", emails: ["ana@colegio.exemplo", "rui@colegio.exemplo"] })!;
    expect(await mudar(outro, "1.1.1.1")).toBe(200);
  });

  it("sem a tabela, o e-mail sai como antes, sem o link; o SQL (3 vezes) cria a tabela igual à do Prisma e só acrescenta", async () => {
    const retrato = () => psql("-c", `SELECT column_name || data_type || is_nullable || coalesce(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'avisos_parados' ORDER BY 1`)
      + psql("-c", `SELECT indexdef FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'avisos_parados' ORDER BY 1`)
      + psql("-c", `SELECT conname || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'avisos_parados'::regclass ORDER BY 1`);
    const antes = retrato();
    psql("-c", `DROP TABLE "avisos_parados"`);
    expect(await mandar("LEMBRETE_VENCIMENTO", "ana@colegio.exemplo")).toMatchObject({ ok: true });
    expect(h.emails[0].html).not.toContain("Parar de receber");
    const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(comandos.replace(/ON (DELETE|UPDATE) CASCADE/g, "")).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i);
    for (let i = 0; i < 3; i++) psql("-f", ARQUIVO);
    expect(retrato()).toBe(antes);
  });
});
