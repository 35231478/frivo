/**
 * SEG-15 (docs/varredura/seguranca-18-12.md), ponta a ponta: PostgreSQL real e o Auth.js de verdade, pelo cookie.
 *
 *  - Sistema e app do colaborador: o "Sair" apaga o cookie, mas antes o token continuava valendo até vencer (30 dias)
 *    para quem tivesse uma cópia. Agora o servidor recusa ESTE login na hora; o outro aparelho da pessoa continua.
 *  - Portal do cliente: o mesmo "Sair"; a sessão vence 7 dias depois da última renovação (cada visita renova) e,
 *    mesmo com uso, 30 dias depois do login.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-sair-sessao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { decode, encode } from "next-auth/jwt";
import bcrypt from "bcryptjs";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg_sair_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SEGREDO = "segredo-de-teste-seg-sair-com-32-caracteres!!";
process.env.AUTH_SECRET = SEGREDO;
vi.setConfig({ testTimeout: 60_000 });

const BASE = "http://localhost";
const COOKIE = "authjs.session-token";
const COOKIE_PORTAL = "frivo.portal-session-token";
const SENHA = "Senha-Do-Teste-2026";
const DIA = 24 * 60 * 60 * 1000;

type Handlers = { GET: (r: NextRequest) => Promise<Response>; POST: (r: NextRequest) => Promise<Response> };
let handlers: Handlers;
let portalHandlers: Handlers;

const errorOriginal = console.error;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
    const t = String(a[0]);
    if ((t.includes("[auth][error]") && /CredentialsSignin|JWTSessionError|CallbackRouteError/.test(t)) || (/^\s+at /.test(t) && t.includes("@auth/core")) || /\[auth\]\[(cause|details)\]/.test(t)) return;
    errorOriginal(...a);
  });
});

/** As linhas do cookie: um só, ou em pedaços (.0, .1…), como o Auth.js divide acima de 4 KB */
const linhasDe = (res: Response, nome: string) => res.headers.getSetCookie().filter((x) => x.startsWith(`${nome}=`) || /^\.\d+=/.test(x.startsWith(nome) ? x.slice(nome.length) : ""));
const cookieDe = (res: Response, nome: string) => linhasDe(res, nome)[0] ?? "";

/** O que o formulário de login faz: csrf → credenciais. Devolve o cookie da sessão (nome=valor). */
async function entrar(h: Handlers, base: string, campos: Record<string, string>, nome: string, ip: string) {
  const c = await h.GET(new NextRequest(`${BASE}${base}/csrf`));
  const { csrfToken } = await c.json();
  const csrf = c.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const res = await h.POST(new NextRequest(`${BASE}${base}/callback/credentials`, {
    method: "POST", body: new URLSearchParams({ ...campos, csrfToken, callbackUrl: `${BASE}/` }),
    headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1", cookie: csrf, "x-forwarded-for": ip },
  }));
  const linha = cookieDe(res, nome);
  expect(linha, "o login gravou o cookie").not.toBe("");
  return { cookie: linhasDe(res, nome).map((x) => x.split(";")[0]).join("; "), linha };
}

/** O "Sair" do Auth.js (o mesmo que o menu, o app do colaborador e o portal chamam) */
async function sair(h: Handlers, base: string, cookie: string) {
  const c = await h.GET(new NextRequest(`${BASE}${base}/csrf`));
  const { csrfToken } = await c.json();
  const csrf = c.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  return h.POST(new NextRequest(`${BASE}${base}/signout`, {
    method: "POST", body: new URLSearchParams({ csrfToken, callbackUrl: `${BASE}/login` }),
    headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1", cookie: `${csrf}; ${cookie}` },
  }));
}

/** A sessão que o servidor reconhece para este cookie (null = nenhuma) */
async function sessao(h: Handlers, base: string, cookie: string) {
  const res = await h.GET(new NextRequest(`${BASE}${base}/session`, { headers: { cookie } }));
  const json = await res.json();
  return { user: json?.user ?? null, res };
}

describe.skipIf(!URL_PG)("SEG-15: o Sair corta o acesso na hora; portal com 7 dias sem uso e 30 no máximo", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ handlers } = (await import("@/lib/auth")) as unknown as { handlers: Handlers });
    ({ portalHandlers } = (await import("@/lib/auth-portal")) as unknown as { portalHandlers: Handlers });

    const hash = await bcrypt.hash(SENHA, 4);
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uM", empresaId: "e1", nome: "Marina Fictícia", email: "marina@polar.test", senha: hash, role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Exemplo", cpfCnpj: "11.111.111/0001-11", portalAtivo: true } });
    await prisma.contatoCliente.create({ data: { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui Fictício", email: "rui@colegio.test", senha: hash, permissoes: { verOS: true } } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("sistema e app do colaborador", () => {
    const login = (ip: string) => entrar(handlers, "/api/auth", { email: "marina@polar.test", senha: SENHA, lembrar: "true" }, COOKIE, ip);

    it("depois do Sair, a cópia do cookie não abre mais nada; o outro aparelho da pessoa continua", async () => {
      const notebook = await login("200.1.1.1");
      const celular = await login("200.1.1.2");
      expect((await sessao(handlers, "/api/auth", notebook.cookie)).user?.email).toBe("marina@polar.test");
      expect((await sessao(handlers, "/api/auth", celular.cookie)).user?.email).toBe("marina@polar.test");

      const res = await sair(handlers, "/api/auth", notebook.cookie);
      // o cookie é apagado, como sempre: cada pedaço dele
      const apagados = linhasDe(res, COOKIE);
      expect(apagados.map((x) => x.split("=")[0]).sort()).toEqual(notebook.cookie.split("; ").map((x) => x.split("=")[0]).sort());
      for (const linha of apagados) expect(linha).toMatch(/^[^=]+=;.*(Max-Age=0|Expires=Thu, 01 Jan 1970)/i);

      // quem copiou o cookie antes do Sair (outro navegador, um proxy, o aparelho perdido) não entra mais
      expect((await sessao(handlers, "/api/auth", notebook.cookie)).user).toBeNull();
      // o celular da mesma pessoa segue
      expect((await sessao(handlers, "/api/auth", celular.cookie)).user?.email).toBe("marina@polar.test");
    });

    it("o cadastro guarda só o código do login que saiu", async () => {
      const u = await prisma.usuario.findUnique({ where: { id: "uM" }, select: { sessoesEncerradas: true } });
      expect(u.sessoesEncerradas).toHaveLength(1);
    });

    it("entrar de novo depois do Sair funciona normalmente", async () => {
      const outra = await login("200.1.1.3");
      expect((await sessao(handlers, "/api/auth", outra.cookie)).user?.email).toBe("marina@polar.test");
    });
  });

  describe("portal do cliente", () => {
    const login = (ip: string) => entrar(portalHandlers, "/api/portal-auth", { email: "rui@colegio.test", senha: SENHA }, COOKIE_PORTAL, ip);
    const tokenPortal = (token: Record<string, unknown>) => encode({ salt: COOKIE_PORTAL, secret: SEGREDO, token: { sub: "ctRui", id: "ctRui", email: "rui@colegio.test", ...token } });

    it("depois do Sair, a cópia do cookie não abre mais o portal; o outro aparelho continua", async () => {
      const a = await login("200.2.2.1");
      const b = await login("200.2.2.2");
      expect((await sessao(portalHandlers, "/api/portal-auth", a.cookie)).user?.email).toBe("rui@colegio.test");

      await sair(portalHandlers, "/api/portal-auth", a.cookie);
      expect((await sessao(portalHandlers, "/api/portal-auth", a.cookie)).user).toBeNull();
      expect((await sessao(portalHandlers, "/api/portal-auth", b.cookie)).user?.email).toBe("rui@colegio.test");
    });

    it("o cookie do login vale 7 dias, não 30", async () => {
      const { linha } = await login("200.2.2.3");
      const maxAge = Number(/Max-Age=(\d+)/i.exec(linha)?.[1] ?? NaN);
      const expira = /Expires=([^;]+)/i.exec(linha)?.[1];
      const segundos = Number.isFinite(maxAge) ? maxAge : (new Date(expira!).getTime() - Date.now()) / 1000;
      expect(segundos).toBeGreaterThan(7 * 86400 - 120);
      expect(segundos).toBeLessThanOrEqual(7 * 86400 + 5);
    });

    it("cada visita renova: a rota de sessão regrava o cookie com mais 7 dias e o mesmo login", async () => {
      const { cookie } = await login("200.2.2.4");
      const antes = await decode({ token: cookie.slice(cookie.indexOf("=") + 1), secret: SEGREDO, salt: COOKIE_PORTAL });
      const { res, user } = await sessao(portalHandlers, "/api/portal-auth", cookie);
      expect(user?.email).toBe("rui@colegio.test");
      const linha = cookieDe(res, COOKIE_PORTAL);
      expect(linha).not.toBe("");
      const depois = await decode({ token: linha.split(";")[0].slice(COOKIE_PORTAL.length + 1), secret: SEGREDO, salt: COOKIE_PORTAL });
      expect(depois?.sid).toBe(antes?.sid);
      expect(depois?.inicio).toBe(antes?.inicio);
      expect(Number(depois?.exp) - Math.floor(Date.now() / 1000)).toBeGreaterThan(7 * 86400 - 120);
    });

    it("token vencido (7 dias sem uso) não abre o portal", async () => {
      const t = await encode({ salt: COOKIE_PORTAL, secret: SEGREDO, maxAge: -60, token: { sub: "ctRui", id: "ctRui", sid: "s-velho", inicio: Date.now() - 8 * DIA } });
      expect((await sessao(portalHandlers, "/api/portal-auth", `${COOKIE_PORTAL}=${t}`)).user).toBeNull();
    });

    it("mesmo com uso, o login cai 30 dias depois de entrar", async () => {
      const velho = await tokenPortal({ sid: "s-31", inicio: Date.now() - 31 * DIA });
      expect((await sessao(portalHandlers, "/api/portal-auth", `${COOKIE_PORTAL}=${velho}`)).user).toBeNull();
      const dentro = await tokenPortal({ sid: "s-29", inicio: Date.now() - 29 * DIA });
      expect((await sessao(portalHandlers, "/api/portal-auth", `${COOKIE_PORTAL}=${dentro}`)).user?.email).toBe("rui@colegio.test");
    });

    it("sessão aberta antes desta regra (sem código nem início) continua e ganha os dois na renovação", async () => {
      const antigo = await tokenPortal({});
      const { user, res } = await sessao(portalHandlers, "/api/portal-auth", `${COOKIE_PORTAL}=${antigo}`);
      expect(user?.email).toBe("rui@colegio.test");
      const linha = cookieDe(res, COOKIE_PORTAL);
      const novo = await decode({ token: linha.split(";")[0].slice(COOKIE_PORTAL.length + 1), secret: SEGREDO, salt: COOKIE_PORTAL });
      expect(typeof novo?.sid).toBe("string");
      expect(Math.abs(Number(novo?.inicio) - Date.now())).toBeLessThan(60_000);
    });
  });
});

describe("SEG-15: a lista de logins encerrados (regra pura)", () => {
  it("guarda sem repetir e só os últimos 50", async () => {
    const { comSessaoEncerrada, sessaoFoiEncerrada, LIMITE_SESSOES_ENCERRADAS } = await import("@/lib/acesso/sessoes-encerradas");
    let lista: string[] = [];
    for (let i = 0; i < 60; i++) lista = comSessaoEncerrada(lista, `s${i}`);
    lista = comSessaoEncerrada(lista, "s59");
    expect(lista).toHaveLength(LIMITE_SESSOES_ENCERRADAS);
    expect(lista.at(-1)).toBe("s59");
    expect(sessaoFoiEncerrada(lista, "s10")).toBe(true);
    expect(sessaoFoiEncerrada(lista, "s5")).toBe(false);
    expect(sessaoFoiEncerrada(lista, null)).toBe(false); // token sem código (antigo): segue
    expect(sessaoFoiEncerrada(undefined, "s10")).toBe(false);
  });
});
