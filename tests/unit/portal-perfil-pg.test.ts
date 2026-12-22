/**
 * PC2-15, Minha conta no portal, ponta a ponta (PostgreSQL real e o Auth.js de verdade, pelo cookie):
 *  - o contato corrige os PRÓPRIOS dados; o nome novo já vale na sessão (o cookie é regravado);
 *  - e-mail, papel, permissões ou id no corpo são recusados (o schema é estrito) e nada muda;
 *  - o telefone fica só com os dígitos; sem DDD é recusado no campo;
 *  - a troca de senha pela Minha conta fala da senha "atual" (no 1º acesso continua "recebida");
 *  - a página mostra os dados, o acesso (papel e locais) e os dois formulários.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-perfil-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import bcrypt from "bcryptjs";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_perfil_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
process.env.AUTH_SECRET = "segredo-de-teste-portal-perfil-com-32-caracteres!";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const navegador = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: navegador.cookie }),
  cookies: async () => {
    const lista = navegador.cookie.split("; ").filter(Boolean).map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1) }));
    return { get: (n: string) => lista.find((c) => c.name === n), getAll: () => lista, has: (n: string) => lista.some((c) => c.name === n) };
  },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/portal/perfil",
}));
vi.setConfig({ testTimeout: 60_000 });

const COOKIE = "frivo.portal-session-token";
const SENHA = "Senha-Atual-2026";
let portalHandlers: typeof import("@/lib/auth-portal").portalHandlers;

async function chamar(rota: string, corpo: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: "PATCH", headers: { "Content-Type": "application/json", cookie: navegador.cookie }, body: JSON.stringify(corpo) });
  const res: Response = await mod.PATCH(req);
  const novo = res.headers.getSetCookie().find((x) => x.startsWith(`${COOKIE}=`))?.split(";")[0] ?? null;
  return { status: res.status, json: await res.json(), cookie: novo };
}
async function entrar(email: string, senha: string) {
  const c = await portalHandlers.GET(new NextRequest("http://localhost/api/portal-auth/csrf"));
  const { csrfToken } = await c.json();
  const cookieCsrf = c.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const res = await portalHandlers.POST(new NextRequest("http://localhost/api/portal-auth/callback/credentials", {
    method: "POST", body: new URLSearchParams({ email, senha, csrfToken, callbackUrl: "http://localhost/portal/dashboard" }),
    headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1", cookie: cookieCsrf, "x-forwarded-for": "200.9.9.9" },
  }));
  const url = new URL((await res.json()).url);
  const linha = res.headers.getSetCookie().find((x) => x.startsWith(`${COOKIE}=`)) ?? "";
  return { ok: !url.searchParams.get("error"), cookie: linha.split(";")[0] };
}
const sessaoDoCookie = async (cookie: string) => (await portalHandlers.GET(new NextRequest("http://localhost/api/portal-auth/session", { headers: { cookie } }))).json();

const errorOriginal = console.error;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
    const t = String(a[0]);
    if ((t.includes("[auth][error]") && /CredentialsSignin|JWTSessionError|CallbackRouteError/.test(t)) || (/^\s+at /.test(t) && t.includes("@auth/core")) || /\[auth\]\[(cause|details)\]/.test(t)) return;
    errorOriginal(...a);
  });
});

describe.skipIf(!URL_PG)("portal: Minha conta (PostgreSQL real, ponta a ponta)", () => {
  let prisma: any;
  let cookie = "";
  const contato = async (id = "ctRui") => prisma.contatoCliente.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ portalHandlers } = await import("@/lib/auth-portal"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Exemplo", cpfCnpj: "11.111.111/0001-11", portalAtivo: true } });
    await prisma.unidade.create({ data: { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" } });
    const hash = await bcrypt.hash(SENHA, 4);
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui Fictício", email: "rui@colegio.test", senha: hash, permissoes: { verOS: true }, papelPortal: "LOCAL", telefone: "62988887777" },
      { id: "ctOutro", empresaId: "e1", clienteId: "c1", nome: "Outro Contato", email: "outro@colegio.test", senha: hash, permissoes: { verOS: true } },
    ] });
    await prisma.contatoClienteLocal.create({ data: { empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true } });
    const e = await entrar("rui@colegio.test", SENHA);
    expect(e.ok).toBe(true);
    cookie = e.cookie;
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a página mostra os dados, o acesso e os dois formulários", async () => {
    navegador.cookie = cookie;
    const { default: P } = await import("@/app/(portal)/portal/(protegido)/perfil/page");
    const html = renderToStaticMarkup(await P() as any);
    expect(html).toContain("Minha conta");
    expect(html).toContain('value="Rui Fictício"');
    expect(html).toContain('value="(62) 98888-7777"');
    expect(html).toContain('value="rui@colegio.test"');
    expect(html).toContain("O e-mail é o acesso ao portal. Para trocar, fale com a empresa.");
    expect(html).toContain("Usuário de local · Unidade Sul");
    expect(html).toContain("data-perfil-senha");
    expect(html).toContain("Senha atual");
  });

  it("corrige os próprios dados e o nome novo já vale na sessão", async () => {
    navegador.cookie = cookie;
    const r = await chamar("portal/perfil", { nome: "  Rui Mendes ", cargo: "Zelador", telefone: "(62) 99999-0000", whatsapp: "+55 62 98888-1111" });
    expect(r.status).toBe(200);
    const c = await contato();
    expect(c).toMatchObject({ nome: "Rui Mendes", cargo: "Zelador", telefone: "62999990000", whatsapp: "62988881111", email: "rui@colegio.test" });
    expect(r.cookie).toBeTruthy();
    expect((await sessaoDoCookie(r.cookie!)).user.name).toBe("Rui Mendes");
    cookie = r.cookie!;
    expect((await contato("ctOutro")).nome).toBe("Outro Contato");
  });

  it("apagar o telefone grava vazio; sem DDD é recusado no campo", async () => {
    navegador.cookie = cookie;
    const vazio = await chamar("portal/perfil", { nome: "Rui Mendes", telefone: "", whatsapp: null });
    expect(vazio.status).toBe(200);
    expect(await contato()).toMatchObject({ telefone: null, whatsapp: null, cargo: null });
    const curto = await chamar("portal/perfil", { nome: "Rui Mendes", telefone: "9999-0000" });
    expect(curto.status).toBe(400);
    expect(JSON.stringify(curto.json)).toContain("Telefone com DDD");
  });

  it.each([
    ["o e-mail", { email: "outro@x.test" }],
    ["o papel", { papelPortal: "ADMINISTRADOR" }],
    ["as permissões", { permissoes: { verFinanceiro: true } }],
    ["o id", { id: "ctOutro" }],
  ])("%s no corpo é recusado e nada muda", async (_, extra) => {
    navegador.cookie = cookie;
    const r = await chamar("portal/perfil", { nome: "Invasor", ...extra });
    expect(r.status).toBe(400);
    const c = await contato();
    expect(c).toMatchObject({ nome: "Rui Mendes", email: "rui@colegio.test", papelPortal: "LOCAL" });
    expect(c.permissoes).toEqual({ verOS: true });
    expect((await contato("ctOutro")).nome).toBe("Outro Contato");
  });

  it("nome curto é recusado; sem sessão, 401", async () => {
    navegador.cookie = cookie;
    expect((await chamar("portal/perfil", { nome: "R" })).status).toBe(400);
    navegador.cookie = "";
    expect((await chamar("portal/perfil", { nome: "Rui Mendes" })).status).toBe(401);
  });

  it("a troca de senha pela Minha conta fala da senha atual e a nova passa a valer", async () => {
    navegador.cookie = cookie;
    const errada = await chamar("portal/senha", { senhaAtual: "nao-e-essa-1", novaSenha: "NovaSenha2027", confirmar: "NovaSenha2027" });
    expect(errada.status).toBe(400);
    expect(JSON.stringify(errada.json)).toContain("Senha atual incorreta.");
    const igual = await chamar("portal/senha", { senhaAtual: SENHA, novaSenha: SENHA, confirmar: SENHA });
    expect(JSON.stringify(igual.json)).toContain("A nova senha precisa ser diferente da atual.");
    const vazia = await chamar("portal/senha", { senhaAtual: "", novaSenha: "NovaSenha2027", confirmar: "NovaSenha2027" });
    expect(JSON.stringify(vazia.json)).toContain("Informe a senha atual.");

    const ok = await chamar("portal/senha", { senhaAtual: SENHA, novaSenha: "NovaSenha2027", confirmar: "NovaSenha2027" });
    expect(ok.status).toBe(200);
    expect(await bcrypt.compare("NovaSenha2027", (await contato()).senha)).toBe(true);
    expect((await sessaoDoCookie(ok.cookie!)).user?.name).toBe("Rui Mendes");
    expect((await entrar("rui@colegio.test", SENHA)).ok).toBe(false);
    expect((await entrar("rui@colegio.test", "NovaSenha2027")).ok).toBe(true);
  });
});
