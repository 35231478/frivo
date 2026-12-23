/**
 * Acesso e contador, PR 2: a verificação em duas etapas exigida pelo perfil e o administrador zerando o 2FA, em
 * PostgreSQL real, com o Auth.js REAL (o POST do formulário de login e a leitura da sessão) e as rotas reais.
 *
 *  - quem tem um perfil que exige e não ligou entra só com a senha, e o cookie sai marcado (o middleware leva à ativação);
 *  - quem já estava logado sem a marca: ligar a exigência encerra a sessão (o middleware só lê o cookie);
 *  - ligar o 2FA regrava o cookie desta sessão sem a marca; desligar é recusado enquanto o perfil exigir;
 *  - o administrador vê se está ligada e zera (perdeu o celular), com as travas do Acesso: mesma empresa, não a
 *    própria, sem acessos além dos dele; a pessoa volta a precisar ligar;
 *  - a exigência saiu do perfil: a marca sai do cookie (sem encerrar a sessão).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { decode } from "next-auth/jwt";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { codigoDoPasso, deBase32, passoDoInstante } from "@/lib/acesso/totp";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { linhaDaSessao } from "./helpers/cookie-da-resposta";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const SEGREDO = "segredo-de-teste-2fa-exigido-pg-com-32-caracteres";
process.env.AUTH_SECRET = SEGREDO;
process.env.AUTH_URL = "http://localhost/api/auth";
const COOKIE = "authjs.session-token";
const SENHA = "Senha-do-bruno1";
const PERMS = montarPermissoes({ financeiro: ["visualizar", "contasReceber"], ordens: ["visualizar"] });
const GERENTE = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar"] });

describe.skipIf(!URL_PG)("2FA exigido pelo perfil e zerado pelo administrador (PostgreSQL real, Auth.js real)", () => {
  const banco = bancoDeTeste("teste_2fa_exigido");
  let prisma: any;
  let handlers: typeof import("@/lib/auth").handlers;
  let rota2fa: typeof import("@/app/api/perfil/dois-fatores/route");
  let rotaAcesso: typeof import("@/app/api/usuarios/[id]/acesso/route");
  let motivoDoToken: typeof import("@/lib/sessao-ativa").motivoDoToken;

  beforeAll(async () => {
    prisma = await banco.subir();
    ({ handlers } = await import("@/lib/auth"));
    rota2fa = await import("@/app/api/perfil/dois-fatores/route");
    rotaAcesso = await import("@/app/api/usuarios/[id]/acesso/route");
    ({ motivoDoToken } = await import("@/lib/sessao-ativa"));
    const hash = await bcrypt.hash(SENHA, 4);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pExige", empresaId: "e1", nome: "Financeiro", tipo: "FINANCEIRO", cor: "#8B5CF6", permissoes: PERMS, exigirDoisFatores: true },
      { id: "pComum", empresaId: "e1", nome: "Operação", tipo: "PERSONALIZADO", cor: "#8B5CF6", permissoes: PERMS },
      { id: "pGerente", empresaId: "e1", nome: "Gerente", tipo: "PERSONALIZADO", cor: "#8B5CF6", permissoes: GERENTE },
      { id: "pOutra", empresaId: "e2", nome: "Financeiro", tipo: "FINANCEIRO", cor: "#8B5CF6", permissoes: PERMS, exigirDoisFatores: true },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Ana Admin", email: "ana@x.com", senha: hash, role: "ADMIN" },
      { id: "uB", empresaId: "e1", nome: "Bruno", email: "bruno@x.com", senha: hash, role: "OPERADOR", perfilAcessoId: "pExige" },
      { id: "uC", empresaId: "e1", nome: "Carla", email: "carla@x.com", senha: hash, role: "OPERADOR", perfilAcessoId: "pComum" },
      { id: "uG", empresaId: "e1", nome: "Gil", email: "gil@x.com", senha: hash, role: "OPERADOR", perfilAcessoId: "pGerente" },
      { id: "uO", empresaId: "e2", nome: "Olga", email: "olga@x.com", senha: hash, role: "OPERADOR", perfilAcessoId: "pOutra" },
    ] });
  }, 180_000);
  afterAll(() => banco.descer());

  const errorOriginal = console.error;
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
      const t = String(a[0]);
      if ((t.includes("[auth][error]") && /CredentialsSignin/.test(t)) || (/^\s+at /.test(t) && t.includes("@auth/core")) || /\[auth\]\[(cause|details)\]/.test(t)) return;
      errorOriginal(...a);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const lerToken = async (valor: string | undefined) => (valor ? ((await decode({ salt: COOKIE, secret: SEGREDO, token: valor })) as any) : null);
  const valorDoCookie = (res: Response) => linhaDaSessao(res, COOKIE).slice(COOKIE.length + 1).split(";")[0] || undefined;

  /** O formulário de login (signIn("credentials")) */
  async function entrar(email: string, codigo?: string) {
    const c = await handlers.GET(new NextRequest("http://localhost/api/auth/csrf"));
    const { csrfToken } = await c.json();
    const cookieCsrf = c.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
    const corpo = new URLSearchParams({ email, senha: SENHA, csrfToken, callbackUrl: "http://localhost/inicio" });
    if (codigo !== undefined) corpo.set("codigo", codigo);
    const res = await handlers.POST(new NextRequest("http://localhost/api/auth/callback/credentials", {
      method: "POST", body: corpo,
      headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1", cookie: cookieCsrf, "x-forwarded-for": "200.1.1.2" },
    }));
    const url = new URL((await res.json()).url);
    return { erro: url.searchParams.get("code"), token: await lerToken(valorDoCookie(res)), cookie: valorDoCookie(res) };
  }

  async function lerSessao(cookie: string) {
    const res = await handlers.GET(new NextRequest("http://localhost/api/auth/session", { headers: { cookie: `${COOKIE}=${cookie}` } }));
    return { sessao: await res.json(), token: await lerToken(valorDoCookie(res)) };
  }

  const comoQuem = (id: string, extra: Record<string, unknown> = {}) => {
    sessao.atual = { user: { id, empresaId: "e1", role: "OPERADOR", email: `${id}@x.com`, permissoes: PERMS, ...extra } };
  };
  const post2fa = async (corpo: Record<string, string>, cookie?: string) => {
    const r = await rota2fa.POST(new NextRequest("http://localhost/api/perfil/dois-fatores", {
      method: "POST", body: JSON.stringify(corpo), headers: cookie ? { cookie: `${COOKIE}=${cookie}` } : {},
    }));
    return { status: r.status, dados: await r.json(), token: await lerToken(valorDoCookie(r)), cookie: valorDoCookie(r) };
  };
  const acesso = async (id: string, metodo: "GET" | "POST", corpo?: unknown) => {
    const req = new NextRequest(`http://localhost/api/usuarios/${id}/acesso`, metodo === "POST" ? { method: "POST", body: JSON.stringify(corpo) } : {});
    const r = metodo === "GET" ? await rotaAcesso.GET(req, { params: Promise.resolve({ id }) }) : await rotaAcesso.POST(req, { params: Promise.resolve({ id }) });
    return { status: r.status, dados: await r.json() };
  };

  /** Liga o 2FA de alguém pelas rotas reais; devolve o cookie regravado */
  async function ligar(id: string, cookie: string) {
    comoQuem(id, { ativarDoisFatores: true });
    const ini = await post2fa({ acao: "iniciar", senha: SENHA });
    expect(ini.status).toBe(200);
    const segredo = ini.dados.segredo.replace(/\s/g, "");
    const conf = await post2fa({ acao: "confirmar", codigo: codigoDoPasso(deBase32(segredo)!, passoDoInstante(Date.now())) }, cookie);
    expect(conf.status).toBe(200);
    return { conf, segredo };
  }

  let cookieDoBruno = "";

  it("o perfil exige e a pessoa não ligou: entra só com a senha e o cookie sai marcado para a ativação", async () => {
    const r = await entrar("bruno@x.com");
    expect(r.erro).toBeNull();
    expect(r.token.ativarDoisFatores).toBe(true);
    cookieDoBruno = r.cookie!;
    // A sessão lida de novo continua marcada (e válida)
    const s = await lerSessao(cookieDoBruno);
    expect(s.sessao.user.ativarDoisFatores).toBe(true);
    // Quem tem perfil sem exigência entra sem a marca
    expect((await entrar("carla@x.com")).token.ativarDoisFatores ?? false).toBe(false);
  });

  it("o estado diz que é exigida; ligar regrava o cookie desta sessão sem a marca; desligar é recusado", async () => {
    comoQuem("uB", { ativarDoisFatores: true });
    expect(await (await rota2fa.GET()).json()).toMatchObject({ ativo: false, exigido: true });
    const { conf } = await ligar("uB", cookieDoBruno);
    expect(conf.token?.ativarDoisFatores).toBe(false);
    cookieDoBruno = conf.cookie!;
    const s = await lerSessao(cookieDoBruno);
    expect(s.sessao.user.ativarDoisFatores).toBe(false);

    comoQuem("uB");
    const des = await post2fa({ acao: "desativar", senha: SENHA });
    expect(des.status).toBe(403);
    expect(des.dados.erro).toMatch(/exige a verificação em duas etapas/);
    expect(await prisma.usuario.findUnique({ where: { id: "uB" }, select: { totpAtivadoEm: true } })).toMatchObject({ totpAtivadoEm: expect.any(Date) });
  });

  it("quem estava logado sem a marca: o perfil passa a exigir e a sessão acaba (motivo para o login)", async () => {
    const { cookie } = await entrar("carla@x.com");
    expect((await lerSessao(cookie!)).sessao.user.id).toBe("uC");
    await prisma.perfilAcesso.update({ where: { id: "pComum" }, data: { exigirDoisFatores: true } });
    expect((await lerSessao(cookie!)).sessao ?? null).toBeNull();
    expect(await motivoDoToken(await lerToken(cookie))).toBe("dois-fatores");
    // Entrando de novo: a marca vem, a sessão vale
    const novo = await entrar("carla@x.com");
    expect(novo.token.ativarDoisFatores).toBe(true);
    expect((await lerSessao(novo.cookie!)).sessao.user.ativarDoisFatores).toBe(true);
  });

  it("a exigência sai do perfil: a marca sai do cookie, sem encerrar a sessão", async () => {
    const { cookie } = await entrar("carla@x.com");
    await prisma.perfilAcesso.update({ where: { id: "pComum" }, data: { exigirDoisFatores: false } });
    const s = await lerSessao(cookie!);
    expect(s.sessao.user.id).toBe("uC");
    expect(s.sessao.user.ativarDoisFatores).toBe(false);
    expect(s.token?.ativarDoisFatores).toBe(false);
  });

  it("o perfil inativo não exige", async () => {
    await prisma.perfilAcesso.update({ where: { id: "pOutra" }, data: { ativo: false } });
    expect((await entrar("olga@x.com")).token.ativarDoisFatores ?? false).toBe(false);
    await prisma.perfilAcesso.update({ where: { id: "pOutra" }, data: { ativo: true } });
  });

  it("o administrador vê o 2FA (nunca o segredo) e zera; a pessoa volta a precisar ligar e a sessão dela acaba", async () => {
    sessao.atual = { user: { id: "uAdm", empresaId: "e1", role: "ADMIN", email: "ana@x.com", permissoes: permissoesTotais() } };
    const visto = await acesso("uB", "GET");
    expect(visto.status).toBe(200);
    expect(visto.dados.doisFatores).toEqual({ ativo: true, exigido: true, ativadoEm: expect.any(String), zerado: null });
    expect(JSON.stringify(visto.dados)).not.toMatch(/totp|segredo|recupera/i);

    // Ligada, o login sem o código certo não cria sessão
    expect((await entrar("bruno@x.com", "000000")).cookie).toBeUndefined();

    const zerou = await acesso("uB", "POST", { acao: "zerar-2fa" });
    expect(zerou.status).toBe(200);
    expect(zerou.dados.doisFatores).toEqual({ ativo: false, ativadoEm: null, exigido: true, zerado: { em: expect.any(String), por: "Ana Admin" } });
    const u = await prisma.usuario.findUnique({ where: { id: "uB" } });
    // O registro de quem zerou e quando
    expect(u.doisFatoresZeradoPorId).toBe("uAdm");
    expect(Date.now() - u.doisFatoresZeradoEm.getTime()).toBeLessThan(60_000);
    expect(u.totpSegredo).toBeNull();
    expect(u.totpAtivadoEm).toBeNull();
    expect(u.totpRecuperacao).toEqual([]);

    // De novo: já desligada
    expect((await acesso("uB", "POST", { acao: "zerar-2fa" })).status).toBe(409);
    // O cookie de antes (sem a marca) não vale mais; entrando só com a senha, vai para a ativação
    expect((await lerSessao(cookieDoBruno)).sessao ?? null).toBeNull();
    expect((await entrar("bruno@x.com")).token.ativarDoisFatores).toBe(true);
  });

  it("as travas: outra empresa, a própria pessoa, sem permissão e acessos além dos de quem pede", async () => {
    // Liga o 2FA da Carla (perfil sem exigência) para ter o que zerar
    const { cookie } = await entrar("carla@x.com");
    await ligar("uC", cookie!);

    sessao.atual = { user: { id: "uAdm", empresaId: "e2", role: "ADMIN", email: "ana@x.com", permissoes: permissoesTotais() } };
    expect((await acesso("uC", "POST", { acao: "zerar-2fa" })).status).toBe(404);

    sessao.atual = { user: { id: "uC", empresaId: "e1", role: "ADMIN", email: "carla@x.com", permissoes: permissoesTotais() } };
    expect((await acesso("uC", "POST", { acao: "zerar-2fa" })).status).toBe(400);

    comoQuem("uB");
    expect((await acesso("uC", "POST", { acao: "zerar-2fa" })).status).toBe(403);

    // Gil gerencia Configurações, mas a Carla tem Ordens, que ele não tem
    sessao.atual = { user: { id: "uG", empresaId: "e1", role: "OPERADOR", email: "gil@x.com", permissoes: GERENTE } };
    expect((await acesso("uC", "POST", { acao: "zerar-2fa" })).status).toBe(403);

    expect(await prisma.usuario.findUnique({ where: { id: "uC" }, select: { totpAtivadoEm: true } })).toMatchObject({ totpAtivadoEm: expect.any(Date) });

    // O administrador da empresa zera; o perfil não exige: a pessoa entra só com a senha, sem a marca
    sessao.atual = { user: { id: "uAdm", empresaId: "e1", role: "ADMIN", email: "ana@x.com", permissoes: permissoesTotais() } };
    expect((await acesso("uC", "POST", { acao: "zerar-2fa" })).dados.doisFatores).toMatchObject({ ativo: false, ativadoEm: null, exigido: false });
    const depois = await entrar("carla@x.com");
    expect(depois.erro).toBeNull();
    expect(depois.token.ativarDoisFatores ?? false).toBe(false);
  });
});
