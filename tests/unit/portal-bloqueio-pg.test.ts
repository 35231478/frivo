/**
 * Bloquear e desbloquear o acesso ao portal (#607, Parte 3, item e; decisão 1 da varredura de 17/12). PostgreSQL real.
 *  - só a empresa, na aba Portal da ficha: o contato bloqueado não entra, a sessão aberta cai e o link de senha não vale;
 *  - a senha, o papel e os locais ficam, e a vaga fica livre (decisão do Edione, 18/12: o bloqueado não conta no limite);
 *  - no portal (Pessoas), o Administrador do cliente vê "Bloqueado" e não reenvia, não inativa nem troca o local;
 *  - desbloquear volta como estava e ocupa a vaga de novo; com o limite cheio, é recusado com mensagem clara;
 *  - limite 2, um ativo e um bloqueado: dá para convidar mais um (pelo portal e pela aba Portal);
 *  - revogar tira o bloqueio (a vaga já estava livre);
 *  - sem acesso não se bloqueia (409); outro cliente ou outra empresa é 404.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/portal-bloqueio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_bloqueio_${process.pid}`;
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

describe.skipIf(!URL_PG)("bloqueio do acesso ao portal pela empresa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-bloqueio-0123456789";
    process.env.NEXTAUTH_URL = "https://portal.exemplo.test";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181", portalAtivo: true, portalAutogestao: true },
      { id: "c2", empresaId: "e1", nome: "Loja Fictícia", cpfCnpj: "11222333000262", portalAtivo: true },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "11222333000343", portalAtivo: true },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
    ] });
    // Colégio: Carlos é o Administrador, Rui cuida do Sul (convidado pelo Carlos), Vera é contato sem acesso.
    // Na Loja (outro cliente), a Lia; na outra empresa, o Xavier
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", senha: "$2a$04$hash", papelPortal: "ADMINISTRADOR" },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", senha: "$2a$04$hashRui", papelPortal: "LOCAL", convidadoPorContatoId: "ctCarlos", permissoes: { verOS: true } },
      { id: "ctVera", empresaId: "e1", clienteId: "c1", nome: "Vera", email: "vera@x.test" },
      { id: "ctLia", empresaId: "e1", clienteId: "c2", nome: "Lia", email: "lia@x.test", senha: "$2a$04$hash" },
      { id: "ctXavier", empresaId: "e2", clienteId: "cX", nome: "Xavier", email: "xavier@x.test", senha: "$2a$04$hash" },
    ] });
    await prisma.contatoClienteLocal.createMany({ data: [{ empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true }] });
    // Escola (limite 2): a Dora é a Administradora, o Edu (Usuário de local) está bloqueado
    await prisma.cliente.create({ data: { id: "c3", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000424", portalAtivo: true, portalAutogestao: true, portalLimiteAcessos: 2 } });
    await prisma.unidade.create({ data: { id: "u3", empresaId: "e1", clienteId: "c3", nome: "Prédio A" } });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctDora", empresaId: "e1", clienteId: "c3", nome: "Dora", email: "dora@x.test", senha: "$2a$04$hashDora", papelPortal: "ADMINISTRADOR" },
      { id: "ctEdu", empresaId: "e1", clienteId: "c3", nome: "Edu", email: "edu@x.test", senha: "$2a$04$hashEdu", papelPortal: "LOCAL", acessoBloqueadoEm: new Date("2026-12-17T10:00:00Z") },
      { id: "ctFabi", empresaId: "e1", clienteId: "c3", nome: "Fabi", email: "fabi@x.test" },
    ] });
    await prisma.contatoClienteLocal.create({ data: { empresaId: "e1", contatoId: "ctEdu", unidadeId: "u3", padrao: true } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const req = (metodo: string) => new NextRequest("http://localhost/x", { method: metodo });
  const resp = async (res: Response) => ({ status: res.status, json: await res.json() });
  const params = (id: string, contatoId: string) => ({ params: Promise.resolve({ id, contatoId }) });
  const bloquear = async (contatoId: string, clienteId = "c1") => resp(await (await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/bloqueio/route")).POST(req("POST"), params(clienteId, contatoId)));
  const desbloquear = async (contatoId: string, clienteId = "c1") => resp(await (await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/bloqueio/route")).DELETE(req("DELETE"), params(clienteId, contatoId)));
  const usados = async (clienteId = "c1") => {
    const { GET } = await import("@/app/api/clientes/[id]/portal-acessos/route");
    return (await resp(await GET(req("GET"), { params: Promise.resolve({ id: clienteId }) }))).json.usados as number;
  };
  const json = (metodo: string, corpo: unknown) => new NextRequest("http://localhost/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const ler = (id: string) => prisma.contatoCliente.findUnique({ where: { id }, select: { senha: true, papelPortal: true, acessoBloqueadoEm: true, locaisPortal: { select: { unidadeId: true } } } });
  const sessaoDe = async (id: string) => (await import("@/lib/sessao-portal")).conferirTokenPortal({ id } as any, false);

  it("bloquear: a senha, o papel e o local ficam; a vaga fica livre; a sessão aberta cai", async () => {
    const antes = await usados();
    expect(antes).toBe(2);
    expect(await sessaoDe("ctRui")).not.toBeNull();
    const r = await bloquear("ctRui");
    expect(r.status).toBe(200);
    expect(r.json.acessoBloqueadoEm).toBeTruthy();
    expect(await ler("ctRui")).toMatchObject({ senha: "$2a$04$hashRui", papelPortal: "LOCAL", locaisPortal: [{ unidadeId: "uS" }] });
    expect((await ler("ctRui")).acessoBloqueadoEm).toBeInstanceOf(Date);
    expect(await usados()).toBe(antes - 1);
    expect(await sessaoDe("ctRui")).toBeNull();
    // bloquear de novo não troca a data
    const primeira = (await ler("ctRui")).acessoBloqueadoEm.getTime();
    await bloquear("ctRui");
    expect((await ler("ctRui")).acessoBloqueadoEm.getTime()).toBe(primeira);
  });

  it("bloqueado, o link de nova senha não sai e a empresa não gera senha nem reenvia o convite", async () => {
    const { enviarRecuperacaoPortal } = await import("@/lib/portal/recuperacao");
    envio.fn.mockClear();
    expect(await enviarRecuperacaoPortal("rui@x.test", "https://portal.exemplo.test")).toBe(0);
    expect(envio.fn).not.toHaveBeenCalled();
    const acesso = await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route");
    const gerar = await resp(await acesso.POST(req("POST"), params("c1", "ctRui")));
    expect(gerar).toMatchObject({ status: 409, json: { erro: "Este acesso está bloqueado. Desbloqueie antes de gerar uma senha." } });
    const convite = await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/convite/route");
    expect((await resp(await convite.POST(req("POST"), params("c1", "ctRui")))).status).toBe(409);
    expect((await ler("ctRui")).senha).toBe("$2a$04$hashRui");
  });

  it("no portal, o Administrador vê \"Bloqueado\" e não reenvia, não inativa nem troca o local", async () => {
    sessao.user = ADMIN;
    const lista = await resp(await (await import("@/app/api/portal/pessoas/route")).GET());
    expect(lista.json.pessoas.find((p: { id: string }) => p.id === "ctRui").situacao).toBe("BLOQUEADO");
    const id = { params: Promise.resolve({ id: "ctRui" }) };
    const msg = "A empresa bloqueou este acesso. Só a empresa desbloqueia.";
    const reenviar = await resp(await (await import("@/app/api/portal/pessoas/[id]/convite/route")).POST(req("POST"), id));
    expect(reenviar).toMatchObject({ status: 409, json: { erro: msg } });
    const pessoa = await import("@/app/api/portal/pessoas/[id]/route");
    expect(await resp(await pessoa.DELETE(req("DELETE"), id))).toMatchObject({ status: 409, json: { erro: msg } });
    const trocar = new NextRequest("http://localhost/x", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locais: ["uN"] }) });
    expect(await resp(await pessoa.PATCH(trocar, id))).toMatchObject({ status: 409, json: { erro: msg } });
    expect(await ler("ctRui")).toMatchObject({ senha: "$2a$04$hashRui", locaisPortal: [{ unidadeId: "uS" }] });
  });

  it("desbloquear volta como estava (sem convite novo): a sessão vale de novo e a vaga volta a ser ocupada", async () => {
    envio.fn.mockClear();
    const antes = await usados();
    const r = await desbloquear("ctRui");
    expect(r).toMatchObject({ status: 200, json: { acessoBloqueadoEm: null } });
    expect(await ler("ctRui")).toMatchObject({ senha: "$2a$04$hashRui", acessoBloqueadoEm: null });
    expect(envio.fn).not.toHaveBeenCalled();
    expect(await sessaoDe("ctRui")).not.toBeNull();
    expect(await usados()).toBe(antes + 1);
  });

  it("revogar um acesso bloqueado tira o bloqueio; a vaga já estava livre", async () => {
    await bloquear("ctRui");
    const antes = await usados();
    const { DELETE } = await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route");
    expect((await DELETE(req("DELETE"), params("c1", "ctRui"))).status).toBe(200);
    expect(await ler("ctRui")).toMatchObject({ senha: null, acessoBloqueadoEm: null });
    expect(await usados()).toBe(antes);
  });

  it("limite 2, um ativo e um bloqueado: dá para convidar mais um pelo portal; o seguinte esbarra no limite", async () => {
    expect(await usados("c3")).toBe(1);
    sessao.user = { ...ADMIN, id: "ctDora", name: "Dora", clienteId: "c3", clienteNome: "Escola Fictícia" };
    const { POST, GET } = await import("@/app/api/portal/pessoas/route");
    const convite = await resp(await POST(json("POST", { nome: "Gil", email: "gil@x.test", locais: ["u3"] })));
    expect(convite.status).toBe(201);
    expect(await usados("c3")).toBe(2);
    // No portal, o Edu aparece como Bloqueado e fica fora da conta dos acessos
    const lista = (await resp(await GET())).json;
    expect(lista.limite).toMatchObject({ limite: 2, usados: 2 });
    expect(lista.pessoas.find((p: { id: string }) => p.id === "ctEdu").situacao).toBe("BLOQUEADO");
    expect(lista.outros.map((o: { id: string }) => o.id)).not.toContain("ctEdu");
    const cheio = await resp(await POST(json("POST", { nome: "Hugo", email: "hugo@x.test", locais: ["u3"] })));
    expect(cheio).toMatchObject({ status: 409, json: { erro: "Todos os acessos estão em uso. Inative alguém ou peça à empresa para aumentar o limite." } });
  });

  it("com o limite cheio, desbloquear é recusado com mensagem clara; com vaga, passa", async () => {
    const r = await desbloquear("ctEdu", "c3");
    expect(r).toMatchObject({ status: 409, json: { erro: "Não foi possível desbloquear: o limite de 2 acessos está cheio. Aumente o limite ou revogue outro acesso.", limite: 2 } });
    expect((await ler("ctEdu")).acessoBloqueadoEm).toBeInstanceOf(Date);
    expect(await usados("c3")).toBe(2);
    // Aumentar o limite abre a vaga e o desbloqueio passa
    await prisma.cliente.update({ where: { id: "c3" }, data: { portalLimiteAcessos: 3 } });
    expect(await desbloquear("ctEdu", "c3")).toMatchObject({ status: 200, json: { acessoBloqueadoEm: null } });
    expect(await usados("c3")).toBe(3);
  });

  it("pela aba Portal: bloquear libera a vaga para liberar outro contato no limite cheio", async () => {
    const acesso = await import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route");
    const liberar = () => acesso.PUT(json("PUT", { email: "fabi@x.test", papel: "LOCAL", locais: ["u3"] }), params("c3", "ctFabi"));
    expect((await resp(await liberar())).status).toBe(409);
    expect((await bloquear("ctEdu", "c3")).status).toBe(200);
    expect((await liberar()).status).toBe(200);
    expect(await usados("c3")).toBe(3);
  });

  it("sem acesso não se bloqueia; contato de outro cliente ou de outra empresa é 404 e nada muda", async () => {
    expect(await bloquear("ctVera")).toMatchObject({ status: 409, json: { erro: "Este contato não tem acesso ao portal." } });
    expect((await bloquear("ctLia")).status).toBe(404);
    expect((await bloquear("ctXavier", "cX")).status).toBe(404);
    expect((await desbloquear("ctXavier", "cX")).status).toBe(404);
    expect((await ler("ctLia")).acessoBloqueadoEm).toBeNull();
    expect((await ler("ctXavier")).acessoBloqueadoEm).toBeNull();
  });
});
