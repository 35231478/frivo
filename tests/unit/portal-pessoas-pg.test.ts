/**
 * Pessoas no portal (#607, item c; PC2-16 e PC2-17): o Administrador do cliente convida, reenvia, inativa e troca os
 * locais dos Usuários de local. PostgreSQL real.
 *  - só o Administrador, e só com a autogestão ligada pela empresa (Usuário de local, contato sem papel: 403);
 *  - o convite: local do próprio cliente, e-mail livre no portal, dentro do limite; papel LOCAL sem o financeiro;
 *    o link é o de criar a senha (o mesmo do convite da ficha) e volta para mandar pelo WhatsApp;
 *  - inativar devolve a vaga; reativar volta a ocupar; quem já criou a senha não recebe convite;
 *  - só os Usuários de local do próprio cliente: o Administrador, o contato sem papel e o de outro cliente são 404.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/portal-pessoas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_pessoas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const envio = vi.hoisted(() => ({ fn: vi.fn(async () => ({ ok: true } as { ok: boolean; erro?: string })) }));
const sessao = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
vi.mock("@/lib/email", () => ({ enviarEmail: envio.fn }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: null } })) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => (sessao.user ? { user: sessao.user } : null)) }));
vi.mock("@/lib/permissoes-server", async (orig) => ({ ...(await orig<typeof import("@/lib/permissoes-server")>()), exigirModuloNaApi: vi.fn(async () => null) }));
vi.mock("@/lib/modulos/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/modulos/servidor")>()), temModulo: vi.fn(async () => true) }));

vi.setConfig({ testTimeout: 60_000 });

const ADMIN = { id: "ctCarlos", name: "Carlos", empresaId: "e1", clienteId: "c1", clienteNome: "Colégio Fictício", papel: "ADMINISTRADOR", locais: [], permissoes: { verOS: true }, trocarSenha: false };

describe.skipIf(!URL_PG)("Pessoas no portal: o Administrador do cliente gerencia os Usuários de local (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-pessoas-0123456789";
    process.env.NEXTAUTH_URL = "https://portal.exemplo.test";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Loja Fictícia", cpfCnpj: "11222333000262", portalAtivo: true },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "11222333000343", portalAtivo: true, portalAutogestao: true },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
      { id: "uVelha", empresaId: "e1", clienteId: "c1", nome: "Unidade fechada", ativo: false },
      { id: "uLoja", empresaId: "e1", clienteId: "c2", nome: "Loja Centro" },
    ] });
    // Colégio: Carlos é o Administrador, Rui cuida do Sul, Paula ainda sem papel; Vera é contato sem acesso.
    // Na Loja (outro cliente), a Lia cuida do Centro
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", senha: "$2a$04$hash", papelPortal: "ADMINISTRADOR" },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", senha: "$2a$04$hash", papelPortal: "LOCAL" },
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@x.test", senha: "$2a$04$hash" },
      { id: "ctVera", empresaId: "e1", clienteId: "c1", nome: "Vera", email: "vera@x.test", whatsapp: "11988887777" },
      { id: "ctLia", empresaId: "e1", clienteId: "c2", nome: "Lia", email: "lia@x.test", senha: "$2a$04$hash", papelPortal: "LOCAL" },
    ] });
    await prisma.contatoClienteLocal.createMany({ data: [
      { empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true },
      { empresaId: "e1", contatoId: "ctLia", unidadeId: "uLoja", padrao: true },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const json = (metodo: string, corpo?: unknown) => new NextRequest("http://localhost/x", corpo === undefined ? { method: metodo } : { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const resp = async (res: Response) => ({ status: res.status, json: await res.json() });
  const lista = async () => resp(await (await import("@/app/api/portal/pessoas/route")).GET());
  const convidar = async (corpo: Record<string, unknown>) => resp(await (await import("@/app/api/portal/pessoas/route")).POST(json("POST", corpo)));
  const trocarLocais = async (id: string, corpo: unknown) => resp(await (await import("@/app/api/portal/pessoas/[id]/route")).PATCH(json("PATCH", corpo), { params: Promise.resolve({ id }) }));
  const inativar = async (id: string) => resp(await (await import("@/app/api/portal/pessoas/[id]/route")).DELETE(json("DELETE"), { params: Promise.resolve({ id }) }));
  const reenviar = async (id: string) => resp(await (await import("@/app/api/portal/pessoas/[id]/convite/route")).POST(json("POST"), { params: Promise.resolve({ id }) }));
  const autogestao = async (v: boolean, clienteId = "c1") => {
    const { PATCH } = await import("@/app/api/clientes/[id]/portal-acessos/route");
    return resp(await PATCH(json("PATCH", { autogestao: v }), { params: Promise.resolve({ id: clienteId }) }));
  };
  const ler = (id: string) => prisma.contatoCliente.findUnique({ where: { id }, select: { papelPortal: true, senha: true, trocarSenha: true, permissoes: true, convidadoPorContatoId: true, locaisPortal: { select: { unidadeId: true, padrao: true }, orderBy: { unidadeId: "asc" } } } });

  it("sem a autogestão ligada pela empresa, nem o Administrador vê Pessoas (403); a página também não", async () => {
    sessao.user = ADMIN;
    expect((await lista()).status).toBe(403);
    expect((await convidar({ nome: "Ana", email: "ana@x.test", locais: ["uN"] })).status).toBe(403);
    const { podeGerirPessoas } = await import("@/lib/portal/pessoas-server");
    expect(await podeGerirPessoas(ADMIN as any)).toBe(false);
  });

  it("a empresa liga a autogestão na aba Portal; desligada é o padrão; outra empresa é 404", async () => {
    const { GET } = await import("@/app/api/clientes/[id]/portal-acessos/route");
    expect((await resp(await GET(json("GET"), { params: Promise.resolve({ id: "c1" }) }))).json.autogestao).toBe(false);
    expect((await autogestao(true)).json).toMatchObject({ autogestao: true, usados: 3 });
    expect((await autogestao(false, "cX")).status).toBe(404);
    expect((await prisma.cliente.findUnique({ where: { id: "cX" } })).portalAutogestao).toBe(true);
    // a troca da autogestão não mexe no limite da ficha
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).portalLimiteAcessos).toBeNull();
  });

  it("só o Administrador: Usuário de local, contato sem papel e senha provisória não trocada recebem 403; sem sessão, 401", async () => {
    sessao.user = { ...ADMIN, id: "ctRui", papel: "LOCAL", locais: ["uS"] };
    expect((await lista()).status).toBe(403);
    expect((await inativar("ctRui")).status).toBe(403);
    sessao.user = { ...ADMIN, id: "ctPaula", papel: null };
    expect((await lista()).status).toBe(403);
    sessao.user = { ...ADMIN, trocarSenha: true };
    expect((await lista()).status).toBe(403);
    sessao.user = null;
    expect((await lista()).status).toBe(401);
    sessao.user = ADMIN;
  });

  it("a lista traz só os Usuários de local deste cliente, com os locais e o limite", async () => {
    const r = await lista();
    expect(r.status).toBe(200);
    expect(r.json.pessoas.map((p: any) => [p.nome, p.situacao, p.locais.map((l: any) => l.nome)])).toEqual([["Rui", "ATIVO", ["Unidade Sul"]]]);
    expect(r.json.locais.map((l: any) => l.id)).toEqual(["uN", "uS"]);
    expect(r.json.limite).toMatchObject({ limite: 3, usados: 3 });
    // A conta fecha (revisão do #990): os outros acessos que contam aparecem à parte, o Administrador primeiro;
    // a Vera (contato sem acesso) não conta e não aparece
    expect(r.json.outros).toEqual([
      { id: "ctCarlos", nome: "Carlos", administrador: true, situacao: "ATIVO" },
      { id: "ctPaula", nome: "Paula", administrador: false, situacao: "ATIVO" },
    ]);
    const contam = r.json.pessoas.filter((p: any) => !["INATIVO", "BLOQUEADO"].includes(p.situacao)).length + r.json.outros.length;
    expect(contam).toBe(r.json.limite.usados);
    expect(JSON.stringify(r.json)).not.toContain("$2a$");
  });

  it("convidar: o limite vale (3 de 3); com vaga, o convite sai com o link de criar a senha", async () => {
    const cheio = await convidar({ nome: "Ana", email: "ana@x.test", locais: ["uN"] });
    expect(cheio.status).toBe(409);
    expect(cheio.json.erro).toBe("Todos os acessos estão em uso. Inative alguém ou peça à empresa para aumentar o limite.");
    await prisma.cliente.update({ where: { id: "c1" }, data: { portalLimiteAcessos: 5 } });

    envio.fn.mockClear();
    const r = await convidar({ nome: "Ana Souza", email: "ana@x.test", whatsapp: "11977776666", locais: ["uS", "uN"], localPadrao: "uN" });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ conviteEnviado: true, conviteErro: null, validadeConviteHoras: 72 });
    expect(r.json.pessoa).toMatchObject({ nome: "Ana Souza", email: "ana@x.test", situacao: "CONVITE" });
    expect(r.json.link).toMatch(/^https:\/\/portal\.exemplo\.test\/portal\/definir-senha\?token=/);
    expect(envio.fn).toHaveBeenCalledTimes(1);
    expect((envio.fn.mock.calls[0] as any[])[1]).toMatchObject({ tipo: "PORTAL_CONVITE", para: "ana@x.test" });

    const ana = await prisma.contatoCliente.findFirst({ where: { email: "ana@x.test" } });
    expect(ana).toMatchObject({ empresaId: "e1", clienteId: "c1", papelPortal: "LOCAL", trocarSenha: true, convidadoPorContatoId: "ctCarlos", whatsapp: "11977776666" });
    expect(ana.senha).toMatch(/^\$2/);
    expect(ana.permissoes).toEqual({ verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true });
    expect((await ler(ana.id)).locaisPortal).toEqual([{ unidadeId: "uN", padrao: true }, { unidadeId: "uS", padrao: false }]);

    // o link do convite é aceito pela tela de criar a senha
    const { verificarTokenPortal } = await import("@/lib/portal/recuperacao");
    const token = decodeURIComponent(r.json.link.split("token=")[1]);
    expect(await verificarTokenPortal(token)).toMatchObject({ ok: true, convite: true, contato: { id: ana.id } });
  });

  it("convidar recusa o local de outro cliente ou fechado, o e-mail já com acesso e o do Administrador", async () => {
    expect((await convidar({ nome: "Bia", email: "bia@x.test", locais: ["uLoja"] })).json).toMatchObject({ campo: "locais" });
    expect((await convidar({ nome: "Bia", email: "bia@x.test", locais: ["uVelha"] })).status).toBe(400);
    expect((await convidar({ nome: "Bia", email: "bia@x.test", locais: [] })).status).toBe(400);
    expect((await convidar({ nome: "Paula", email: "PAULA@x.test", locais: ["uN"] })).status).toBe(409);
    expect((await convidar({ nome: "Lia", email: "lia@x.test", locais: ["uN"] })).status).toBe(409); // acesso de outro cliente
    expect((await convidar({ nome: "Carlos", email: "carlos@x.test", locais: ["uN"] })).status).toBe(409);
    expect(await prisma.contatoCliente.count({ where: { email: "bia@x.test" } })).toBe(0);
  });

  it("o contato do cliente sem acesso, no mesmo e-mail, é aproveitado (sem cadastro duplicado)", async () => {
    const r = await convidar({ nome: "Vera Lima", email: "vera@x.test", locais: ["uS"] });
    expect(r.status).toBe(201);
    expect(r.json.pessoa.id).toBe("ctVera");
    expect(await prisma.contatoCliente.count({ where: { email: "vera@x.test" } })).toBe(1);
    expect((await ler("ctVera")).papelPortal).toBe("LOCAL");
  });

  it("o e-mail não saiu: o convite fica, com o motivo e o link para o WhatsApp", async () => {
    envio.fn.mockResolvedValueOnce({ ok: false, erro: "E-mail da empresa não configurado." });
    const r = await reenviar("ctVera");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ conviteEnviado: false, conviteErro: "E-mail da empresa não configurado." });
    expect(r.json.link).toContain("/portal/definir-senha?token=");
  });

  it("inativar devolve a vaga; reativar ocupa de novo; quem já criou a senha não recebe convite", async () => {
    expect((await lista()).json.limite.usados).toBe(5);
    const r = await inativar("ctRui");
    expect(r.status).toBe(200);
    expect(r.json.pessoa.situacao).toBe("INATIVO");
    const rui = await ler("ctRui");
    expect([rui.senha, rui.papelPortal, rui.locaisPortal]).toEqual([null, "LOCAL", [{ unidadeId: "uS", padrao: true }]]);
    expect((await lista()).json.limite.usados).toBe(4);
    // o inativo continua na lista, mas fora da conta
    const depois = (await lista()).json;
    expect(depois.pessoas.filter((p: any) => !["INATIVO", "BLOQUEADO"].includes(p.situacao)).length + depois.outros.length).toBe(depois.limite.usados);

    expect((await reenviar("ctRui")).json.pessoa.situacao).toBe("CONVITE");
    expect((await ler("ctRui")).trocarSenha).toBe(true);
    expect((await lista()).json.limite.usados).toBe(5);
    // cheio: reativar outro é recusado
    await inativar("ctVera");
    await prisma.cliente.update({ where: { id: "c1" }, data: { portalLimiteAcessos: 4 } });
    expect((await reenviar("ctVera")).status).toBe(409);

    await prisma.contatoCliente.update({ where: { id: "ctRui" }, data: { trocarSenha: false } });
    expect((await reenviar("ctRui")).status).toBe(409);
  });

  it("trocar os locais: só os deste cliente, com o padrão", async () => {
    const r = await trocarLocais("ctRui", { locais: ["uN", "uS"], localPadrao: "uS" });
    expect(r.status).toBe(200);
    expect((await ler("ctRui")).locaisPortal).toEqual([{ unidadeId: "uN", padrao: false }, { unidadeId: "uS", padrao: true }]);
    expect((await trocarLocais("ctRui", { locais: ["uLoja"] })).status).toBe(400);
    expect((await trocarLocais("ctRui", { locais: [] })).status).toBe(400);
    expect((await ler("ctRui")).locaisPortal).toHaveLength(2);
  });

  it("só os Usuários de local do próprio cliente: o Administrador, o sem papel e o de outro cliente são 404", async () => {
    for (const id of ["ctCarlos", "ctPaula", "ctLia", "naoExiste"]) {
      expect((await inativar(id)).status).toBe(404);
      expect((await reenviar(id)).status).toBe(404);
      expect((await trocarLocais(id, { locais: ["uN"] })).status).toBe(404);
    }
    expect((await ler("ctLia")).senha).not.toBeNull();
    expect((await ler("ctCarlos")).senha).not.toBeNull();
    // o Administrador de outra empresa, com a autogestão ligada lá, não alcança este cliente
    sessao.user = { ...ADMIN, id: "ctX", empresaId: "e2", clienteId: "cX" };
    expect((await lista()).json.pessoas).toEqual([]);
    expect((await inativar("ctRui")).status).toBe(404);
    sessao.user = ADMIN;
  });

  it("desligar a autogestão não tira ninguém: só o Administrador deixa de ver Pessoas", async () => {
    const antes = await prisma.contatoCliente.count({ where: { clienteId: "c1", senha: { not: null } } });
    await autogestao(false);
    expect((await lista()).status).toBe(403);
    expect(await prisma.contatoCliente.count({ where: { clienteId: "c1", senha: { not: null } } })).toBe(antes);
  });
});
