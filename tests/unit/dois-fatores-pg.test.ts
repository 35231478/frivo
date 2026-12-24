/**
 * Acesso e contador, PR 1: verificação em duas etapas (2FA) com aplicativo autenticador no login do sistema.
 *
 * Parte pura: o código TOTP bate com os vetores da RFC 6238; folga de um passo para cada lado e nada além; o mesmo
 * código não entra duas vezes; o QR code leva o endereço otpauth://; códigos de recuperação.
 *
 * Parte com PostgreSQL real e o Auth.js REAL (o mesmo POST do formulário de login) e a rota real de Meu perfil:
 *  - ativar pede a senha; até confirmar o 1º código, o login segue só com a senha;
 *  - ligada: sem código o login pede o código (e não conta como erro); código errado conta; o certo entra;
 *    o mesmo código não entra de novo; o código de recuperação entra uma vez só;
 *  - códigos novos invalidam os antigos; desativar pede a senha e o login volta a pedir só a senha;
 *  - senha errada em Meu perfil para depois de 5 tentativas.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import {
  codigoDoPasso, conferirCodigo, deBase32, enderecoOtpauth, gerarCodigosRecuperacao, gerarSegredo, hashCodigoRecuperacao,
  paraBase32, passoDoInstante,
} from "@/lib/acesso/totp";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

process.env.AUTH_SECRET = "segredo-de-teste-dois-fatores-com-32-caracteres";
process.env.AUTH_URL = "http://localhost/api/auth";

describe("TOTP (RFC 6238)", () => {
  // O segredo dos vetores de teste da RFC: "12345678901234567890" (ASCII), SHA-1
  const SEGREDO_RFC = paraBase32(Buffer.from("12345678901234567890"));

  it("o código bate com os vetores da RFC 6238 (os 6 últimos números dos de 8)", () => {
    const seg = deBase32(SEGREDO_RFC)!;
    expect(SEGREDO_RFC).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(codigoDoPasso(seg, passoDoInstante(59_000), 8)).toBe("94287082");
    expect(codigoDoPasso(seg, passoDoInstante(1111111109_000), 8)).toBe("07081804");
    expect(codigoDoPasso(seg, passoDoInstante(1234567890_000), 8)).toBe("89005924");
    expect(codigoDoPasso(seg, passoDoInstante(2000000000_000), 8)).toBe("69279037");
    expect(codigoDoPasso(seg, passoDoInstante(59_000))).toBe("287082");
  });

  it("base32 vai e volta; o segredo novo tem 160 bits", () => {
    const s = gerarSegredo();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(deBase32(s)!.length).toBe(20);
    expect(paraBase32(deBase32(s.toLowerCase())!)).toBe(s);
    expect(deBase32("1!")).toBeNull();
  });

  it("aceita o passo anterior e o seguinte (relógio do celular fora 30 s), não dois passos; nada repetido", () => {
    const s = gerarSegredo();
    const seg = deBase32(s)!;
    const agora = 1_800_000_000_000;
    const p = passoDoInstante(agora);
    expect(conferirCodigo(s, codigoDoPasso(seg, p), agora)).toBe(p);
    expect(conferirCodigo(s, codigoDoPasso(seg, p - 1), agora)).toBe(p - 1);
    expect(conferirCodigo(s, codigoDoPasso(seg, p + 1), agora)).toBe(p + 1);
    expect(conferirCodigo(s, codigoDoPasso(seg, p - 2), agora)).toBeNull();
    expect(conferirCodigo(s, codigoDoPasso(seg, p + 2), agora)).toBeNull();
    // Com espaço ou traço também vale; letras e tamanho errado, não
    const c = codigoDoPasso(seg, p);
    expect(conferirCodigo(s, `${c.slice(0, 3)} ${c.slice(3)}`, agora)).toBe(p);
    expect(conferirCodigo(s, c.slice(0, 5), agora)).toBeNull();
    // O passo já aceito (e os de antes) não entram de novo
    expect(conferirCodigo(s, c, agora, p)).toBeNull();
    expect(conferirCodigo(s, codigoDoPasso(seg, p + 1), agora, p)).toBe(p + 1);
  });

  it("o QR code leva o endereço otpauth:// com o emissor e a conta", () => {
    const url = enderecoOtpauth({ emissor: "Frivo", conta: "ana@x.com", segredo: "ABC234" });
    expect(url).toBe("otpauth://totp/Frivo:ana%40x.com?secret=ABC234&issuer=Frivo&algorithm=SHA1&digits=6&period=30");
  });

  it("códigos de recuperação: 10, diferentes, no formato xxxxx-xxxxx; o hash ignora maiúscula, espaço e traço", () => {
    const cs = gerarCodigosRecuperacao();
    expect(cs).toHaveLength(10);
    expect(new Set(cs).size).toBe(10);
    for (const c of cs) expect(c).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/);
    expect(hashCodigoRecuperacao("ABCDE-FGHIJ")).toBe(hashCodigoRecuperacao(" abcde fghij "));
    expect(hashCodigoRecuperacao("abcde-fghij")).not.toBe(hashCodigoRecuperacao("abcde-fghik"));
  });
});

describe.skipIf(!URL_PG)("2FA no login e em Meu perfil (PostgreSQL real, Auth.js real)", () => {
  const banco = bancoDeTeste("teste_dois_fatores");
  let prisma: any;
  let handlers: typeof import("@/lib/auth").handlers;
  let rota: typeof import("@/app/api/perfil/dois-fatores/route");
  const SENHA = "Senha-da-ana1";
  const T0 = new Date("2027-01-10T12:00:00Z").getTime();

  beforeAll(async () => {
    prisma = await banco.subir();
    ({ handlers } = await import("@/lib/auth"));
    rota = await import("@/app/api/perfil/dois-fatores/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: await bcrypt.hash(SENHA, 4), role: "ADMIN" } });
  }, 180_000);
  afterAll(() => banco.descer());

  const errorOriginal = console.error;
  beforeEach(() => {
    // O Auth.js registra cada login recusado (CredentialsSignin): esperado aqui
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
      const t = String(a[0]);
      if ((t.includes("[auth][error]") && /CredentialsSignin/.test(t)) || (/^\s+at /.test(t) && t.includes("@auth/core")) || /\[auth\]\[(cause|details)\]/.test(t)) return;
      errorOriginal(...a);
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    sessao.atual = { user: { id: "uA", empresaId: "e1", role: "ADMIN", email: "ana@x.com" } };
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  /** O que o formulário de login faz (signIn("credentials")), com ou sem o código */
  async function entrar(o: { senha?: string; codigo?: string } = {}) {
    const c = await handlers.GET(new NextRequest("http://localhost/api/auth/csrf"));
    const { csrfToken } = await c.json();
    const cookieCsrf = c.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
    const corpo = new URLSearchParams({ email: "ana@x.com", senha: o.senha ?? SENHA, csrfToken, callbackUrl: "http://localhost/inicio" });
    if (o.codigo !== undefined) corpo.set("codigo", o.codigo);
    const res = await handlers.POST(new NextRequest("http://localhost/api/auth/callback/credentials", {
      method: "POST", body: corpo,
      headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1", cookie: cookieCsrf, "x-forwarded-for": "200.1.1.1" },
    }));
    const url = new URL((await res.json()).url);
    const temSessao = res.headers.getSetCookie().some((x) => /^authjs\.session-token(\.\d+)?=[^;]/.test(x));
    return { ok: !url.searchParams.get("error") && temSessao, code: url.searchParams.get("code") };
  }

  const postar = async (corpo: Record<string, string>) => {
    const r = await rota.POST(new NextRequest("http://localhost/api/perfil/dois-fatores", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r.status, dados: await r.json() };
  };
  const estado = async () => (await rota.GET()).json();
  /** Falhas de login que contam para o e-mail (cada falha grava uma linha por alvo: e-mail e IP) */
  const tentativasDeLogin = () => prisma.tentativaAcesso.count({ where: { tipo: "LOGIN", chave: { startsWith: "email:" } } });
  const limparTentativas = () => prisma.tentativaAcesso.deleteMany({});
  const em = (ms: number) => vi.setSystemTime(ms);

  let segredo = "";
  let codigosIniciais: string[] = [];
  const codigoEm = (ms: number) => codigoDoPasso(deBase32(segredo)!, passoDoInstante(ms));

  it("ativar pede a senha; o QR code sai, mas o login segue só com a senha até confirmar o 1º código", async () => {
    em(T0);
    expect(await estado()).toEqual({ ativo: false, ativadoEm: null, codigosRestantes: 0, exigido: false });

    const errada = await postar({ acao: "iniciar", senha: "outra" });
    expect(errada.status).toBe(400);
    expect(errada.dados.campos.senha).toBe("Senha incorreta.");

    const ini = await postar({ acao: "iniciar", senha: SENHA });
    expect(ini.status).toBe(200);
    expect(ini.dados.qrCode).toMatch(/^data:image\/png;base64,/);
    segredo = ini.dados.segredo.replace(/\s/g, "");
    expect(segredo).toMatch(/^[A-Z2-7]{32}$/);
    // No banco o segredo vai criptografado, não em texto
    const u = await prisma.usuario.findUnique({ where: { id: "uA" } });
    expect(u.totpSegredo).not.toContain(segredo);
    expect(u.totpAtivadoEm).toBeNull();

    expect((await entrar()).ok).toBe(true);
    await limparTentativas();
  });

  it("confirmar: o código errado é recusado; o certo liga e devolve 10 códigos de recuperação", async () => {
    em(T0 + 5_000);
    const errado = await postar({ acao: "confirmar", codigo: "000000" === codigoEm(T0 + 5_000) ? "111111" : "000000" });
    expect(errado.status).toBe(400);
    expect(errado.dados.campos.codigo).toMatch(/Código inválido/);

    const ok = await postar({ acao: "confirmar", codigo: codigoEm(T0 + 5_000) });
    expect(ok.status).toBe(200);
    codigosIniciais = ok.dados.codigos;
    expect(codigosIniciais).toHaveLength(10);
    expect(ok.dados.estado).toMatchObject({ ativo: true, codigosRestantes: 10 });
    // Confirmar de novo não gera outra lista
    expect((await postar({ acao: "confirmar", codigo: codigoEm(T0 + 5_000) })).status).toBe(409);
    // Já ligada: "iniciar" não troca o segredo
    expect((await postar({ acao: "iniciar", senha: SENHA })).status).toBe(409);
  });

  it("ligada: sem código o login pede o código (sem contar erro); errado conta; o certo entra; o mesmo código não entra de novo", async () => {
    await limparTentativas();
    em(T0 + 10_000);
    // O código da confirmação (mesmo passo de 30 s) não serve para entrar: já foi usado
    expect(await entrar({ codigo: codigoEm(T0 + 5_000) })).toMatchObject({ ok: false, code: "2fa-invalido" });
    await limparTentativas();

    const semCodigo = await entrar();
    expect(semCodigo).toMatchObject({ ok: false, code: "2fa" });
    expect(await tentativasDeLogin()).toBe(0);

    const senhaErrada = await entrar({ senha: "errada", codigo: codigoEm(T0 + 40_000) });
    expect(senhaErrada).toMatchObject({ ok: false, code: "credentials" });

    em(T0 + 40_000);
    const certo = codigoEm(T0 + 40_000);
    expect(await entrar({ codigo: certo === "123456" ? "654321" : "123456" })).toMatchObject({ ok: false, code: "2fa-invalido" });
    expect(await tentativasDeLogin()).toBe(2); // a senha errada e o código errado
    expect(await entrar({ codigo: certo })).toMatchObject({ ok: true });
    // O mesmo código, logo em seguida (outra pessoa olhando a tela): recusado
    expect(await entrar({ codigo: certo })).toMatchObject({ ok: false, code: "2fa-invalido" });
    em(T0 + 70_000);
    expect(await entrar({ codigo: codigoEm(T0 + 70_000) })).toMatchObject({ ok: true });
    await limparTentativas();
  });

  it("o código de recuperação entra no lugar do código do aplicativo, uma vez só", async () => {
    em(T0 + 100_000);
    const c = codigosIniciais[0];
    expect(await entrar({ codigo: ` ${c.toUpperCase().replace("-", " ")} ` })).toMatchObject({ ok: true });
    expect(await entrar({ codigo: c })).toMatchObject({ ok: false, code: "2fa-invalido" });
    expect(await estado()).toMatchObject({ ativo: true, codigosRestantes: 9 });
    await limparTentativas();
  });

  it("códigos novos (pedem a senha) e os antigos deixam de valer", async () => {
    em(T0 + 130_000);
    expect((await postar({ acao: "codigos", senha: "errada" })).status).toBe(400);
    const novos = await postar({ acao: "codigos", senha: SENHA });
    expect(novos.status).toBe(200);
    expect(novos.dados.codigos).toHaveLength(10);
    expect(novos.dados.estado.codigosRestantes).toBe(10);
    expect(await entrar({ codigo: codigosIniciais[1] })).toMatchObject({ ok: false, code: "2fa-invalido" });
    expect(await entrar({ codigo: novos.dados.codigos[0] })).toMatchObject({ ok: true });
    await limparTentativas();
    await prisma.tentativaAcesso.deleteMany({});
  });

  it("desativar pede a senha; desligada, o login volta a pedir só a senha", async () => {
    em(T0 + 160_000);
    expect((await postar({ acao: "desativar", senha: "errada" })).status).toBe(400);
    expect((await postar({ acao: "desativar", senha: SENHA })).status).toBe(200);
    expect(await estado()).toEqual({ ativo: false, ativadoEm: null, codigosRestantes: 0, exigido: false });
    const u = await prisma.usuario.findUnique({ where: { id: "uA" } });
    expect(u).toMatchObject({ totpSegredo: null, totpAtivadoEm: null, totpRecuperacao: [] });
    expect(await entrar()).toMatchObject({ ok: true });
  });

  it("senha errada em Meu perfil: depois de 5, para por 15 minutos", async () => {
    await prisma.tentativaAcesso.deleteMany({});
    em(T0 + 200_000);
    for (let i = 0; i < 5; i++) expect((await postar({ acao: "iniciar", senha: "errada" })).status).toBe(400);
    const r = await postar({ acao: "iniciar", senha: SENHA });
    expect(r.status).toBe(429);
    em(T0 + 200_000 + 16 * 60_000);
    expect((await postar({ acao: "iniciar", senha: SENHA })).status).toBe(200);
  });

  it("senha errada em paralelo não fura o limite: de 12 pedidos ao mesmo tempo, no máximo 5 conferem a senha", async () => {
    // Varredura 22/12: o limite só era conferido antes e registrado depois do bcrypt; em paralelo, todos passavam
    await prisma.tentativaAcesso.deleteMany({});
    em(T0 + 400_000);
    const rs = await Promise.all(Array.from({ length: 12 }, () => postar({ acao: "iniciar", senha: "errada" })));
    const conferidos = rs.filter((r) => r.status === 400).length;
    expect(conferidos).toBeLessThanOrEqual(5);
    expect(rs.filter((r) => r.status === 429).length).toBe(12 - conferidos);
    // só as que conferiram a senha (e erraram) ficam contando; as recusadas pelo limite não alongam a espera
    expect(await prisma.tentativaAcesso.count()).toBe(conferidos);
    await prisma.tentativaAcesso.deleteMany({});
  });

  it("senha certa não conta: 6 acertos seguidos passam (a marca da requisição sai)", async () => {
    await prisma.tentativaAcesso.deleteMany({});
    em(T0 + 600_000);
    for (let i = 0; i < 6; i++) expect([200, 409]).toContain((await postar({ acao: "iniciar", senha: SENHA })).status);
    expect(await prisma.tentativaAcesso.count()).toBe(0);
  });

  it("sem sessão: 401", async () => {
    sessao.atual = null;
    expect((await rota.GET()).status).toBe(401);
    expect((await postar({ acao: "iniciar", senha: SENHA })).status).toBe(401);
  });
});
