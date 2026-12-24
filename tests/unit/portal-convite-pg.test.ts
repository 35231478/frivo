/**
 * CLI-07 (Portal): o acesso é pelo convite, não pela chave "Portal ativo" do cliente. PostgreSQL real.
 *  - liberar o acesso de um contato manda o convite por e-mail (modelo PORTAL_CONVITE) com o link de criar a senha;
 *  - o link do convite vale VALIDADE_CONVITE_PORTAL_HORAS (a mesma do convite de usuário interno) e é de uso único;
 *    expirado, o aviso fala do convite;
 *  - "Enviar convite por e-mail" (reenvio) religa o portal de um cadastro antigo desligado;
 *  - sem e-mail configurado, o acesso fica liberado e a resposta traz o motivo (a tela oferece a senha e o WhatsApp);
 *  - a edição do cadastro do cliente não grava mais a coluna portal_ativo.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/portal-convite-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_convite_portal_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const emails = vi.hoisted(() => ({ enviados: [] as { tipo: string; para: string; variaveis: Record<string, string> }[], falha: null as string | null }));
vi.mock("@/lib/email", () => ({
  enviarEmail: vi.fn(async (_empresaId: string, p: any) => {
    if (emails.falha) return { ok: false, erro: emails.falha };
    emails.enviados.push({ tipo: p.tipo, para: p.para, variaveis: p.variaveis });
    return { ok: true };
  }),
}));
vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: null } })),
}));
vi.mock("@/lib/permissoes-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/permissoes-server")>()),
  exigirModuloNaApi: vi.fn(async () => null),
}));

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("CLI-07: convite do portal (PostgreSQL real)", () => {
  let prisma: any;
  let rec: typeof import("@/lib/portal/recuperacao");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-convite-0123456789";
    process.env.NEXTAUTH_URL = "https://app.exemplo.test";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rec = await import("@/lib/portal/recuperacao");

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Fictícia", cpfCnpj: "11222333000181" } });
    await prisma.contatoCliente.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Paula Fictícia", email: "paula@clinica.test", ativo: true } });
    await prisma.contatoCliente.create({ data: { id: "ct2", empresaId: "e1", clienteId: "c1", nome: "Rafael Fictício", email: "rafael@clinica.test", ativo: true } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const params = (contatoId: string) => ({ params: Promise.resolve({ id: "c1", contatoId }) });
  const liberar = async (contatoId: string, email: string) => {
    const { PUT } = await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route");
    const res = await PUT(new NextRequest(`http://localhost/api/clientes/c1/contatos/${contatoId}/acesso-portal`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, ativo: true, permissoes: { verOS: true } }),
    }), params(contatoId));
    return { status: res.status, json: await res.json() };
  };
  const reenviar = async (contatoId: string) => {
    const { POST } = await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/convite/route");
    const res = await POST(new NextRequest(`http://localhost/api/clientes/c1/contatos/${contatoId}/acesso-portal/convite`, { method: "POST" }), params(contatoId));
    return { status: res.status, json: await res.json() };
  };
  const tokenDoLink = (link: string) => decodeURIComponent(link.split("token=")[1]);

  it("liberar o acesso manda o convite (PORTAL_CONVITE) e liga o portal do cliente; o link cria a senha uma vez só", async () => {
    emails.enviados.length = 0;
    const r = await liberar("ct1", "paula@clinica.test");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ temAcesso: true, conviteEnviado: true, conviteErro: null, validadeConviteHoras: rec.VALIDADE_CONVITE_PORTAL_HORAS });
    expect(r.json.senhaProvisoria).toBeTruthy(); // a alternativa (WhatsApp) continua
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).portalAtivo).toBe(true);
    expect(emails.enviados).toHaveLength(1);
    const e = emails.enviados[0];
    expect(e).toMatchObject({ tipo: "PORTAL_CONVITE", para: "paula@clinica.test" });
    expect(e.variaveis.validade_convite).toBe(`${rec.VALIDADE_CONVITE_PORTAL_HORAS} horas`);
    expect(e.variaveis.link_definir_senha).toContain("https://app.exemplo.test/portal/definir-senha?token=");
    const token = tokenDoLink(e.variaveis.link_definir_senha);
    expect((await rec.definirSenhaPortal(token, "senha-da-paula-1")).ok).toBe(true);
    expect(await rec.verificarTokenPortal(token)).toEqual({ ok: false, erro: "usado" });
    const depois = await prisma.contatoCliente.findUnique({ where: { id: "ct1" } });
    expect(depois.trocarSenha).toBe(false);
  });

  it("salvar de novo um acesso que já existe não manda outro convite", async () => {
    emails.enviados.length = 0;
    const r = await liberar("ct1", "paula@clinica.test");
    expect(r.json).toMatchObject({ conviteEnviado: false, conviteErro: null, senhaProvisoria: null });
    expect(emails.enviados).toHaveLength(0);
  });

  it("o convite vale as horas do convite (não a 1 hora do Esqueci minha senha); vencido, o aviso fala do convite", async () => {
    const c = await prisma.contatoCliente.findUnique({ where: { id: "ct1" } });
    const h = 3600_000;
    const conviteDe2h = rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now() - 2 * h, true);
    expect(await rec.verificarTokenPortal(conviteDe2h)).toMatchObject({ ok: true, convite: true });
    // PC2-10: o link de recuperação não é convite (a tela diz “Criar nova senha”, e não “Criar sua senha”)
    expect(await rec.verificarTokenPortal(rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }))).toMatchObject({ ok: true, convite: false });
    const recuperacaoDe2h = rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now() - 2 * h);
    expect(await rec.verificarTokenPortal(recuperacaoDe2h)).toEqual({ ok: false, erro: "expirado" });
    const conviteVencido = rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now() - (rec.VALIDADE_CONVITE_PORTAL_HORAS + 1) * h, true);
    expect(await rec.verificarTokenPortal(conviteVencido)).toEqual({ ok: false, erro: "convite_expirado" });
    expect(rec.MENSAGEM_ERRO_TOKEN_PORTAL.convite_expirado).toContain(`${rec.VALIDADE_CONVITE_PORTAL_HORAS} horas`);
    expect(rec.aceitaNovoConvite("convite_expirado")).toBe(true); // a tela oferece "Pedir novo convite"
  });

  it("sem e-mail configurado: o acesso fica liberado e a resposta diz por que o convite não saiu", async () => {
    emails.falha = "E-mail não configurado ou inativo.";
    try {
      const r = await liberar("ct2", "rafael@clinica.test");
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ temAcesso: true, conviteEnviado: false, conviteErro: "E-mail não configurado ou inativo." });
      expect(r.json.senhaProvisoria).toBeTruthy();
      const reenvio = await reenviar("ct2");
      expect(reenvio.status).toBe(502);
      expect(reenvio.json.erro).toBe("Convite não enviado: E-mail não configurado ou inativo.");
    } finally { emails.falha = null; }
  });

  it("reenviar o convite: só para contato com acesso; religa o portal de um cadastro antigo desligado", async () => {
    await prisma.contatoCliente.create({ data: { id: "ct3", empresaId: "e1", clienteId: "c1", nome: "Sem Acesso", email: "sem@clinica.test", ativo: true } });
    expect((await reenviar("ct3")).status).toBe(400);
    await prisma.cliente.update({ where: { id: "c1" }, data: { portalAtivo: false } });
    emails.enviados.length = 0;
    const r = await reenviar("ct2");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, email: "rafael@clinica.test", validadeHoras: rec.VALIDADE_CONVITE_PORTAL_HORAS });
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).portalAtivo).toBe(true);
    expect(emails.enviados.map((e) => e.tipo)).toEqual(["PORTAL_CONVITE"]);
    expect((await rec.verificarTokenPortal(tokenDoLink(emails.enviados[0].variaveis.link_definir_senha))).ok).toBe(true);
  });

  it("Pedir novo convite: vencido ou trocado, sai outro para o mesmo e-mail; quem perdeu o acesso ou já tem senha não recebe", async () => {
    const pedir = async (token: string, ip = "10.0.0.1") => {
      const { POST } = await import("@/app/api/portal/definir-senha/novo-convite/route");
      const r = await POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ token }) }));
      return { status: r.status, json: await r.json() };
    };
    await prisma.contatoCliente.create({ data: { id: "ct9", empresaId: "e1", clienteId: "c1", nome: "Nina", email: "nina@clinica.test", ativo: true } });
    await liberar("ct9", "nina@clinica.test");
    const ler = () => prisma.contatoCliente.findUnique({ where: { id: "ct9" } });
    const convite = async (horas: number) => { const c = await ler(); return rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now() - horas * 3600_000, true); };
    const vencido = await convite(rec.VALIDADE_CONVITE_PORTAL_HORAS + 1), aberto = await convite(1);

    emails.enviados.length = 0;
    expect(await pedir(vencido)).toEqual({ status: 200, json: { ok: true, mensagem: `Novo convite enviado ao mesmo e-mail. O link vale ${rec.VALIDADE_CONVITE_PORTAL_HORAS} horas.` } });
    expect(emails.enviados.map((e) => [e.tipo, e.para])).toEqual([["PORTAL_CONVITE", "nina@clinica.test"]]);
    const novo = tokenDoLink(emails.enviados[0].variaveis.link_definir_senha);
    expect(await rec.verificarTokenPortal(novo)).toMatchObject({ ok: true, convite: true });

    // A senha provisória foi refeita antes do primeiro acesso: o link anterior diz que há outro mais novo, não "usado"
    await prisma.contatoCliente.update({ where: { id: "ct9" }, data: { senha: "$2a$04$outra" } });
    expect(await rec.verificarTokenPortal(aberto)).toEqual({ ok: false, erro: "convite_trocado" });
    expect(rec.aceitaNovoConvite("usado")).toBe(false);

    // Bloqueado, inativado e e-mail trocado na ficha: nada sai
    for (const [antes, depois] of [
      [{ acessoBloqueadoEm: new Date() }, { acessoBloqueadoEm: null }],
      [{ senha: null }, { senha: "$2a$04$outra" }],
      [{ email: "outra@clinica.test" }, { email: "nina@clinica.test" }],
    ]) {
      await prisma.contatoCliente.update({ where: { id: "ct9" }, data: antes });
      expect((await pedir(vencido, "10.0.0.2")).status).toBe(409);
      await prisma.contatoCliente.update({ where: { id: "ct9" }, data: depois });
    }
    // Link de "Esqueci minha senha" e link adulterado não pedem convite
    const c = await ler();
    expect((await pedir(rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }), "10.0.0.3")).status).toBe(400);
    expect((await pedir(`${vencido}x`, "10.0.0.3")).status).toBe(400);
    expect(emails.enviados).toHaveLength(1);

    // O limite por e-mail é o do "Esqueci minha senha": 3 por hora
    expect((await pedir(vencido, "10.0.0.4")).status).toBe(200);
    expect((await pedir(vencido, "10.0.0.5")).status).toBe(200);
    expect((await pedir(vencido, "10.0.0.6")).status).toBe(429);
    // Já criou a senha: entra com ela
    await prisma.contatoCliente.update({ where: { id: "ct9" }, data: { trocarSenha: false } });
    const r = await pedir(vencido, "10.0.0.7");
    expect([r.status, r.json.erro]).toEqual([409, expect.stringContaining("já foi criada")]);
  });

  it("a edição do cadastro do cliente não grava portal_ativo (a chave saiu da tela e do schema)", async () => {
    const { clienteSchema } = await import("@/lib/validations");
    expect(Object.keys(clienteSchema.shape)).not.toContain("portalAtivo");
    const p = clienteSchema.safeParse({ tipoPessoa: "PJ", nome: "Clínica Fictícia", cpfCnpj: "11222333000181", portalAtivo: false });
    if (p.success) expect(p.data).not.toHaveProperty("portalAtivo");
  });
});
