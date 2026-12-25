/**
 * TROCA DO E-MAIL DE LOGIN (Configurações › Usuários): rotas reais com Prisma num PostgreSQL real (dados fictícios, duas
 * empresas). Prova:
 *  - o login só muda depois do botão do link mandado ao NOVO e-mail; o link não volta para quem pediu e é de uso único;
 *  - as travas: o próprio, quem tem mais acesso, o login do app com ficha, inativo, e-mail igual, e-mail em uso (no pedido e
 *    na confirmação), sem Configurações › gerenciar, outra empresa;
 *  - e-mail que não sai: nada muda e o pedido anterior continua valendo; cancelar, substituir, expirar;
 *  - quem ainda não criou a senha: muda na hora, o convite antigo morre e sai outro para o e-mail certo;
 *  - a ficha do colaborador acompanha o login; pedido, cancelamento e confirmação ficam no Histórico.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/troca-email-login-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_troca_email_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
process.env.AUTH_SECRET = "segredo-de-teste-troca-email-32-caracteres!!";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const email = vi.hoisted(() => ({ ok: true, enviados: [] as any[] }));
vi.mock("@/lib/email", () => ({
  enviarEmail: vi.fn(async (_e: string, p: any) => { if (email.ok) email.enviados.push({ empresaId: _e, ...p }); return email.ok ? { ok: true } : { ok: false, erro: "E-mail não configurado ou inativo." }; }),
}));

const logar = (id: string, empresaId: string, role = "ADMIN", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } };
};
const GESTOR = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });

let ip = 0;
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost:3000/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.1.0.${ip}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const pedir = (id: string, novo: string) => chamar("usuarios/[id]/email", "POST", { id }, { email: novo });
const cancelar = (id: string) => chamar("usuarios/[id]/email", "DELETE", { id });
const abrir = (token: string) => chamar("publico/confirmar-email", "GET", {}, undefined, `?token=${encodeURIComponent(token)}`);
const confirmar = (token: string) => chamar("publico/confirmar-email", "POST", {}, { token });
const tokenEnviado = () => new URL(email.enviados.at(-1).variaveis.link_confirmar_email).searchParams.get("token")!;

describe.skipIf(!URL_PG)("Trocar o e-mail de login (PostgreSQL real)", () => {
  let prisma: any;
  const emailDe = async (id: string) => (await prisma.usuario.findUnique({ where: { id }, select: { email: true } })).email;
  const historico = async () => (await prisma.empresaEvento.findMany({ where: { tipo: "TRILHA_ACESSO" }, orderBy: { criadoEm: "asc" }, select: { usuarioId: true, detalhe: true, empresaId: true } }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "eA", nome: "Clima Fictícia A", nomeFantasia: "Clima A", cnpj: "11111111000111", email: "a@ficticio.test" },
      { id: "eB", nome: "Frio Fictício B", nomeFantasia: "Frio B", cnpj: "22222222000122", email: "b@ficticio.test" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pFin", empresaId: "eA", nome: "Financeiro", tipo: "FINANCEIRO", permissoes: PRESETS.FINANCEIRO as any },
      { id: "pGes", empresaId: "eA", nome: "Gestor", tipo: "PERSONALIZADO", permissoes: GESTOR as any },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    email.ok = true; email.enviados = []; ip++; logar("uAna", "eA");
    await prisma.empresaEvento.deleteMany(); await prisma.tentativaAcesso.deleteMany(); await prisma.usuario.deleteMany(); await prisma.tecnico.deleteMany();
    const senha = await bcrypt.hash("Senha-antiga-1", 4), entrou = { senha, ultimoAcesso: new Date() };
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "eA", nome: "Ana Fictícia", email: "ana@ficticio.test", role: "ADMIN", ...entrou },
      { id: "uVera", empresaId: "eA", nome: "Vera Fictícia", email: "vera@ficticio.test", role: "OPERADOR", perfilAcessoId: "pFin", ...entrou },
      { id: "uGil", empresaId: "eA", nome: "Gil Fictício", email: "gil@ficticio.test", role: "OPERADOR", perfilAcessoId: "pGes", ...entrou },
      { id: "uDono", empresaId: "eA", nome: "Dono Fictício", email: "dono@ficticio.test", role: "SUPER_ADMIN", ...entrou },
      { id: "uTec", empresaId: "eA", nome: "Téo Fictício", email: "teo@ficticio.test", role: "TECNICO", ...entrou },
      { id: "uBeto", empresaId: "eB", nome: "Beto Fictício", email: "beto@ficticio.test", role: "ADMIN", ...entrou },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tTeo", empresaId: "eA", nome: "Téo Fictício", cpf: "1", telefone: "11999990001", email: "teo@ficticio.test" },
      { id: "tVera", empresaId: "eA", nome: "Vera Fictícia", cpf: "2", telefone: "11999990002", email: "Vera@ficticio.test" },
    ] });
  });

  it("só muda depois da confirmação pelo novo e-mail; uso único; a ficha acompanha; tudo no Histórico", async () => {
    const r = await pedir("uVera", "  Vera.Nova@Ficticio.test ");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ pendente: { email: "vera.nova@ficticio.test", expiraEm: expect.any(String) } });
    expect(email.enviados).toEqual([expect.objectContaining({ empresaId: "eA", tipo: "TROCA_EMAIL_LOGIN", para: "vera.nova@ficticio.test" })]);
    const token = tokenEnviado();
    // O link só chega pelo e-mail; no banco, nem ele
    expect(JSON.stringify(r.json)).not.toContain(token);
    expect(JSON.stringify(await prisma.trocaEmailLogin.findMany())).not.toContain(token);
    expect(await emailDe("uVera")).toBe("vera@ficticio.test");

    const lista = await chamar("cadastros/[entidade]", "GET", { entidade: "usuarios" }, undefined, "?pagina=1");
    const daVera = lista.json.itens.find((u: any) => u.id === "uVera");
    expect(daVera).toMatchObject({ email: "vera@ficticio.test", trocaEmail: { email: "vera.nova@ficticio.test" } });
    expect(JSON.stringify(lista.json)).not.toMatch(/tokenHash|token_hash/);

    // Abrir o link não troca nada (o antivírus do e-mail abre sozinho)
    expect((await abrir(token)).json).toEqual({ nome: "Vera Fictícia", email: "vera.nova@ficticio.test", empresa: "Clima A" });
    expect(await emailDe("uVera")).toBe("vera@ficticio.test");

    const senhaAntes = (await prisma.usuario.findUnique({ where: { id: "uVera" } })).senha;
    sessao.atual = null;
    const [a, b] = await Promise.all([confirmar(token), confirmar(token)]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
    expect((await confirmar(token)).json.erro).toMatch(/já foi confirmado/);
    const vera = await prisma.usuario.findUnique({ where: { id: "uVera" } });
    expect(vera).toMatchObject({ email: "vera.nova@ficticio.test", senha: senhaAntes, role: "OPERADOR", perfilAcessoId: "pFin" });
    expect((await prisma.tecnico.findUnique({ where: { id: "tVera" } })).email).toBe("vera.nova@ficticio.test");
    expect((await historico()).map((h: any) => [h.usuarioId, h.detalhe])).toEqual([
      ["uAna", expect.stringMatching(/Pediu a troca do e-mail de login de.*Vera Fictícia[\s\S]*vera@ficticio\.test → vera\.nova@ficticio\.test/)],
      ["uVera", expect.stringMatching(/Confirmou o novo e-mail de login de.*Vera Fictícia[\s\S]*vera@ficticio\.test → vera\.nova@ficticio\.test[\s\S]*ficha do colaborador/)],
    ]);
  });

  it("as travas: o próprio, quem tem mais acesso, o login do app, inativo, e-mail igual, inválido e em uso", async () => {
    expect(await pedir("uAna", "x@ficticio.test")).toMatchObject({ status: 400, json: { campos: { email: expect.stringMatching(/Meu perfil/) } } });
    expect(await pedir("uDono", "x@ficticio.test")).toMatchObject({ status: 403, json: { campos: { email: expect.stringMatching(/Meu perfil/) } } });
    expect(await pedir("uTec", "x@ficticio.test")).toMatchObject({ status: 409, json: { campos: { email: expect.stringMatching(/ficha do colaborador/) } } });
    expect(await pedir("uVera", "VERA@ficticio.test")).toMatchObject({ status: 400, json: { campos: { email: expect.stringMatching(/já é o e-mail/) } } });
    expect(await pedir("uVera", "sem-arroba")).toMatchObject({ status: 400, json: { campos: { email: expect.any(String) } } });
    // Único no Frivo inteiro: o login é de outra empresa
    expect(await pedir("uVera", "Beto@ficticio.test")).toMatchObject({ status: 409, json: { campos: { email: expect.stringMatching(/já é login/) } } });
    await prisma.usuario.update({ where: { id: "uVera" }, data: { ativo: false } });
    expect(await pedir("uVera", "x@ficticio.test")).toMatchObject({ status: 409, json: { campos: { email: expect.stringMatching(/Reative/) } } });
    await prisma.usuario.update({ where: { id: "uVera" }, data: { ativo: true } });

    // Gestor de Configurações sem ser administrador: não mexe em quem tem mais acesso
    logar("uGil", "eA", "OPERADOR", GESTOR);
    for (const id of ["uAna", "uVera"]) {
      expect(await pedir(id, "x@ficticio.test")).toMatchObject({ status: 403, json: { erro: expect.stringMatching(/além/) } });
      expect((await cancelar(id)).status).toBe(403);
    }
    logar("uVera", "eA", "OPERADOR", PRESETS.FINANCEIRO as Permissoes);
    expect((await pedir("uGil", "x@ficticio.test")).status).toBe(403);
    // Outra empresa: não encontra, nem para cancelar
    logar("uBeto", "eB");
    expect((await pedir("uVera", "x@ficticio.test")).status).toBe(404);
    expect((await cancelar("uVera")).status).toBe(404);
    sessao.atual = null;
    expect((await pedir("uVera", "x@ficticio.test")).status).toBe(401);
    expect(email.enviados).toEqual([]);
    expect(await prisma.trocaEmailLogin.count()).toBe(0);
  });

  it("login do app sem ficha de colaborador: a troca é por aqui", async () => {
    await prisma.tecnico.delete({ where: { id: "tTeo" } });
    expect((await pedir("uTec", "teo.novo@ficticio.test")).status).toBe(200);
    expect((await confirmar(tokenEnviado())).status).toBe(200);
    expect(await emailDe("uTec")).toBe("teo.novo@ficticio.test");
  });

  it("e-mail que não sai: recusa no campo, nada muda, e o pedido anterior continua valendo", async () => {
    await pedir("uVera", "primeiro@ficticio.test");
    const primeiro = tokenEnviado();
    email.ok = false;
    expect(await pedir("uVera", "segundo@ficticio.test")).toMatchObject({ status: 409, json: { campos: { email: expect.stringMatching(/não enviada.*não configurado/) } } });
    expect(await historico()).toHaveLength(1);
    expect((await abrir(primeiro)).status).toBe(200);
  });

  it("um link valendo por vez: o novo substitui, reenviar também; cancelar encerra; vencido não troca", async () => {
    await pedir("uVera", "um@ficticio.test"); const um = tokenEnviado();
    await pedir("uVera", "dois@ficticio.test"); const dois = tokenEnviado();
    expect((await confirmar(um)).json.erro).toMatch(/substituído/);
    await pedir("uVera", "dois@ficticio.test"); const reenviado = tokenEnviado();
    expect((await abrir(dois)).status).toBe(400);
    expect((await historico()).at(-1).detalhe).toMatch(/Reenviou a confirmação/);
    expect((await cancelar("uVera")).json).toEqual({ pendente: null });
    expect((await confirmar(reenviado)).status).toBe(400);
    expect((await cancelar("uVera")).status).toBe(409);
    expect((await historico()).at(-1).detalhe).toMatch(/Cancelou a troca[\s\S]*dois@ficticio\.test/);

    await pedir("uVera", "tres@ficticio.test");
    await prisma.trocaEmailLogin.updateMany({ where: { encerradoEm: null }, data: { expiraEm: new Date(Date.now() - 1000) } });
    expect((await confirmar(tokenEnviado())).json.erro).toMatch(/expirou/);
    expect(await emailDe("uVera")).toBe("vera@ficticio.test");
  });

  it("na confirmação: e-mail usado por outro login, login inativo ou e-mail já trocado em Meu perfil não passam", async () => {
    await pedir("uVera", "disputado@ficticio.test"); const t = tokenEnviado();
    await prisma.usuario.update({ where: { id: "uBeto" }, data: { email: "Disputado@ficticio.test" } });
    expect((await confirmar(t)).json.erro).toMatch(/já é login/);
    await prisma.usuario.update({ where: { id: "uBeto" }, data: { email: "beto@ficticio.test" } });
    await prisma.usuario.update({ where: { id: "uVera" }, data: { ativo: false } });
    expect((await confirmar(t)).status).toBe(400);
    await prisma.usuario.update({ where: { id: "uVera" }, data: { ativo: true, email: "vera.perfil@ficticio.test" } });
    expect((await confirmar(t)).status).toBe(400);
    expect(await emailDe("uVera")).toBe("vera.perfil@ficticio.test");
    // O pedido que não vale mais some da lista
    const lista = await chamar("cadastros/[entidade]", "GET", { entidade: "usuarios" }, undefined, "?pagina=1");
    expect(lista.json.itens.find((u: any) => u.id === "uVera").trocaEmail).toBeNull();
  });

  it("varrer links: passou do limite por IP, nem o link bom é conferido", async () => {
    await pedir("uVera", "vera.nova@ficticio.test");
    for (let i = 0; i < 20; i++) expect((await abrir("x".repeat(43))).status).toBe(400);
    expect((await confirmar(tokenEnviado())).status).toBe(429);
  });

  it("quem ainda não criou a senha: muda na hora, o convite antigo morre e sai outro para o e-mail certo", async () => {
    const criado = await chamar("cadastros/[entidade]", "POST", { entidade: "usuarios" }, { nome: "Nina Fictícia", email: "nina.errado@ficticio.test", perfilAcessoId: "pFin" });
    const id = criado.json.id, antigo = new URL(criado.json.convite.link).searchParams.get("token")!;
    const r = await pedir(id, "nina@ficticio.test");
    expect(r).toMatchObject({ status: 200, json: { email: "nina@ficticio.test", convite: { emailEnviado: true, link: expect.stringContaining("/definir-senha?token=") } } });
    expect(await emailDe(id)).toBe("nina@ficticio.test");
    expect(email.enviados.at(-1)).toMatchObject({ tipo: "CONVITE_USUARIO", para: "nina@ficticio.test" });
    const definir = (token: string) => chamar("publico/definir-senha", "GET", {}, undefined, `?token=${encodeURIComponent(token)}`);
    expect((await definir(antigo)).json.erro).toMatch(/substituído/);
    expect((await definir(new URL(r.json.convite.link).searchParams.get("token")!)).json).toMatchObject({ email: "nina@ficticio.test" });
    expect(await prisma.trocaEmailLogin.count()).toBe(0);
    expect((await historico()).at(-1)).toMatchObject({ usuarioId: "uAna", detalhe: expect.stringMatching(/Trocou o e-mail de login de.*Nina[\s\S]*nina\.errado@ficticio\.test → nina@ficticio\.test/) });
  });
});
