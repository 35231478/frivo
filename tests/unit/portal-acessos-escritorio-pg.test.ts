/**
 * Acessos por local (#607, PR 3; PC2-16): o escritório dá o papel, os locais e o limite na aba Portal da ficha do
 * cliente. PostgreSQL real.
 *  - salvar sem mexer no papel deixa o contato de hoje como está (sem papel, todos os locais);
 *  - Usuário de local: só locais do cliente, com o padrão; sem local válido, recusa;
 *  - um Administrador por cliente: o atual passa a Usuário de local (todos os locais) ou tem o acesso revogado;
 *  - o limite: padrão = locais ativos + 1; só vale com número na ficha ou alguém com papel; revogar devolve a vaga;
 *    baixar o limite não tira o acesso de ninguém; a senha provisória também respeita o limite;
 *  - a chave "Enviar pedido de compra" agora é gravada (antes sumia ao salvar);
 *  - tudo por empresa: o cliente de outra empresa responde 404.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/portal-acessos-escritorio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_escritorio_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.mock("@/lib/email", () => ({ enviarEmail: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: null } })) }));
vi.mock("@/lib/permissoes-server", async (orig) => ({ ...(await orig<typeof import("@/lib/permissoes-server")>()), exigirModuloNaApi: vi.fn(async () => null) }));

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("acessos por local: papel, locais e limite pelo escritório (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-escritorio-0123456789";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Loja Fictícia", cpfCnpj: "11222333000262" },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
      { id: "uVelha", empresaId: "e1", clienteId: "c1", nome: "Unidade fechada", ativo: false },
      { id: "uLoja", empresaId: "e1", clienteId: "c2", nome: "Loja Centro" },
    ] });
    // Colégio: Carlos e Paula já têm acesso (sem papel, como todos hoje); Rui e Vera ainda não
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", senha: "$2a$04$hash", permissoes: { verOS: true, verFinanceiro: true } },
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@x.test", senha: "$2a$04$hash", permissoes: { verOS: true } },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test" },
      { id: "ctVera", empresaId: "e1", clienteId: "c1", nome: "Vera", email: "vera@x.test" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const rota = () => import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route");
  const salvar = async (contatoId: string, corpo: Record<string, unknown>, clienteId = "c1") => {
    const { PUT } = await rota();
    const res = await PUT(new NextRequest("http://localhost/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true, permissoes: { verOS: true }, ...corpo }) }),
      { params: Promise.resolve({ id: clienteId, contatoId }) });
    return { status: res.status, json: await res.json() };
  };
  const limite = async (metodo: "GET" | "PATCH", corpo?: unknown, clienteId = "c1") => {
    const m = await import("@/app/api/clientes/[id]/portal-acessos/route");
    const req = new NextRequest("http://localhost/x", metodo === "PATCH" ? { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : undefined);
    const res = await m[metodo](req, { params: Promise.resolve({ id: clienteId }) });
    return { status: res.status, json: await res.json() };
  };
  const ler = (id: string) => prisma.contatoCliente.findUnique({ where: { id }, select: { papelPortal: true, senha: true, permissoes: true, locaisPortal: { select: { unidadeId: true, padrao: true }, orderBy: { unidadeId: "asc" } } } });

  it("a aba Portal: padrão = locais ativos + 1, e o limite ainda não vale (ninguém tem papel)", async () => {
    const r = await limite("GET");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ limite: 3, limiteDaFicha: null, limitePadrao: 3, usados: 2, valendo: false });
    expect(r.json.locais.map((l: any) => l.nome)).toEqual(["Unidade Norte", "Unidade Sul"]);
  });

  it("salvar sem mexer no papel deixa o contato de hoje sem papel; a chave do pedido de compra agora fica gravada", async () => {
    const r = await salvar("ctPaula", { email: "paula@x.test", permissoes: { verOS: true, enviarPedidoCompra: true } });
    expect(r.status).toBe(200);
    const p = await ler("ctPaula");
    expect(p.papelPortal).toBeNull();
    expect(p.locaisPortal).toEqual([]);
    expect(p.permissoes.enviarPedidoCompra).toBe(true);
  });

  it("Usuário de local: só os locais ativos do cliente; o padrão vem da escolha ou é o primeiro", async () => {
    expect((await salvar("ctPaula", { email: "paula@x.test", papel: "LOCAL", locais: ["uLoja", "uVelha"] })).status).toBe(400);
    const r = await salvar("ctPaula", { email: "paula@x.test", papel: "LOCAL", locais: ["uS", "uN", "uLoja"], localPadrao: "uN" });
    expect(r.status).toBe(200);
    expect(r.json.papelPortal).toBe("LOCAL");
    expect((await ler("ctPaula")).locaisPortal).toEqual([{ unidadeId: "uN", padrao: true }, { unidadeId: "uS", padrao: false }]);
    await salvar("ctPaula", { email: "paula@x.test", papel: "LOCAL", locais: ["uS"], localPadrao: "uN" });
    expect((await ler("ctPaula")).locaisPortal).toEqual([{ unidadeId: "uS", padrao: true }]);
  });

  it("com alguém com papel, o limite passa a valer: o Rui entra (3 de 3) e a Vera não", async () => {
    expect((await limite("GET")).json).toMatchObject({ usados: 2, valendo: true });
    expect((await salvar("ctRui", { email: "rui@x.test", papel: "LOCAL", locais: ["uS"] })).status).toBe(200);
    const vera = await salvar("ctVera", { email: "vera@x.test" });
    expect(vera.status).toBe(409);
    expect(vera.json.erro).toBe("Limite de 3 acessos atingido. Revogue um acesso ou aumente o limite nesta aba.");
    expect((await ler("ctVera")).senha).toBeNull();
    // a senha provisória (plano B) também respeita o limite
    const { POST } = await rota();
    const res = await POST(new NextRequest("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id: "c1", contatoId: "ctVera" }) });
    expect(res.status).toBe(409);
  });

  it("revogar devolve a vaga; aumentar o limite também; baixar não tira o acesso de ninguém", async () => {
    const { DELETE } = await rota();
    await DELETE(new NextRequest("http://localhost/x", { method: "DELETE" }), { params: Promise.resolve({ id: "c1", contatoId: "ctRui" }) });
    expect((await limite("GET")).json.usados).toBe(2);
    expect((await salvar("ctVera", { email: "vera@x.test" })).status).toBe(200);
    expect((await salvar("ctRui", { email: "rui@x.test" })).status).toBe(409);
    expect((await limite("PATCH", { limite: 4 })).json).toMatchObject({ limite: 4, limiteDaFicha: 4, usados: 3 });
    expect((await salvar("ctRui", { email: "rui@x.test" })).status).toBe(200);
    expect((await ler("ctRui")).papelPortal).toBe("LOCAL"); // o papel fica guardado ao revogar
    expect((await limite("PATCH", { limite: 1 })).json).toMatchObject({ limite: 1, usados: 4 });
    expect(await prisma.contatoCliente.count({ where: { clienteId: "c1", senha: { not: null } } })).toBe(4);
    expect((await limite("PATCH", { limite: 0 })).status).toBe(400);
    expect((await limite("PATCH", { limite: null })).json).toMatchObject({ limite: 3, limiteDaFicha: null });
  });

  it("um Administrador por cliente: o atual passa a Usuário de local (todos os locais) ou tem o acesso revogado", async () => {
    expect((await salvar("ctCarlos", { email: "carlos@x.test", papel: "ADMINISTRADOR" })).status).toBe(200);
    expect((await ler("ctCarlos")).locaisPortal).toEqual([]);
    const pedido = await salvar("ctPaula", { email: "paula@x.test", papel: "ADMINISTRADOR" });
    expect(pedido.status).toBe(409);
    expect(pedido.json.administradorAtual).toEqual({ id: "ctCarlos", nome: "Carlos" });
    expect((await ler("ctPaula")).papelPortal).toBe("LOCAL"); // nada mudou

    const troca = await salvar("ctPaula", { email: "paula@x.test", papel: "ADMINISTRADOR", administradorAnterior: "LOCAL" });
    expect(troca.status).toBe(200);
    expect((await ler("ctPaula")).papelPortal).toBe("ADMINISTRADOR");
    expect((await ler("ctPaula")).locaisPortal).toEqual([]);
    const carlos = await ler("ctCarlos");
    expect([carlos.papelPortal, carlos.senha]).toEqual(["LOCAL", "$2a$04$hash"]);
    expect(carlos.locaisPortal.map((l: any) => l.unidadeId)).toEqual(["uN", "uS"]);

    expect((await salvar("ctCarlos", { email: "carlos@x.test", papel: "ADMINISTRADOR", administradorAnterior: "REVOGAR" })).status).toBe(200);
    const paula = await ler("ctPaula");
    expect([paula.papelPortal, paula.senha]).toEqual([null, null]);
    expect((await ler("ctCarlos")).papelPortal).toBe("ADMINISTRADOR");
  });

  it("por empresa: cliente e contato de outra empresa respondem 404, e o local de outro cliente não entra", async () => {
    expect((await limite("GET", undefined, "cX")).status).toBe(404);
    expect((await limite("PATCH", { limite: 9 }, "cX")).status).toBe(404);
    expect((await prisma.cliente.findUnique({ where: { id: "cX" } })).portalLimiteAcessos).toBeNull();
    expect((await salvar("ctRui", { email: "rui@x.test", papel: "LOCAL", locais: ["uLoja"] })).status).toBe(400);
    expect((await salvar("ctRui", { email: "rui@x.test" }, "c2")).status).toBe(404);
  });

  it("a lista de contatos da aba traz o papel e os locais", async () => {
    const { GET } = await import("@/app/api/clientes/[id]/contatos/route");
    const lista = await (await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id: "c1" }) })).json();
    const rui = lista.find((c: any) => c.id === "ctRui");
    expect(rui).toMatchObject({ papelPortal: "LOCAL", locaisPortal: [{ unidadeId: "uS", padrao: true }], temAcesso: true });
    expect(rui.senha).toBeUndefined();
  });

  it("caçada P4-2: reativar o contato só devolve o acesso ao portal se couber (Administrador único, limite e e-mail)", async () => {
    await prisma.cliente.createMany({ data: [
      { id: "cP1", empresaId: "e1", nome: "Cliente P4 adm", cpfCnpj: "11222333000424", portalAtivo: true },
      { id: "cP2", empresaId: "e1", nome: "Cliente P4 limite", cpfCnpj: "11222333000505", portalAtivo: true, portalLimiteAcessos: 1 },
      { id: "cP3", empresaId: "e1", nome: "Cliente P4 livre", cpfCnpj: "11222333000696", portalAtivo: true },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      // cP1: Ana era a Administradora, foi inativada, e Bruno virou o Administrador
      { id: "ctAna", empresaId: "e1", clienteId: "cP1", nome: "Ana P4", email: "ana.p4@x.test", senha: "$2a$04$hash", papelPortal: "ADMINISTRADOR", ativo: false },
      { id: "ctBruno", empresaId: "e1", clienteId: "cP1", nome: "Bruno P4", email: "bruno.p4@x.test", senha: "$2a$04$hash", papelPortal: "ADMINISTRADOR" },
      // cP2: limite 1, ocupado por Dora; Caio foi inativado com acesso
      { id: "ctCaio", empresaId: "e1", clienteId: "cP2", nome: "Caio P4", email: "caio.p4@x.test", senha: "$2a$04$hash", ativo: false },
      { id: "ctDora", empresaId: "e1", clienteId: "cP2", nome: "Dora P4", email: "dora.p4@x.test", senha: "$2a$04$hash" },
      // cP3: Edu inativado com acesso, sem nada no caminho; Fábio inativado e o e-mail dele virou o acesso de outro contato
      { id: "ctEdu", empresaId: "e1", clienteId: "cP3", nome: "Edu P4", email: "edu.p4@x.test", senha: "$2a$04$hash", ativo: false },
      { id: "ctFabio", empresaId: "e1", clienteId: "cP3", nome: "Fábio P4", email: "fabio.p4@x.test", senha: "$2a$04$hash", ativo: false },
      { id: "ctFabio2", empresaId: "e1", clienteId: "c2", nome: "Fábio na loja", email: "FABIO.P4@x.test", senha: "$2a$04$hash" },
    ] });
    const { PATCH } = await import("@/app/api/clientes/[id]/contatos/[contatoId]/route");
    const reativar = async (clienteId: string, contatoId: string) => {
      const res = await PATCH(new NextRequest("http://localhost/x", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true }) }),
        { params: Promise.resolve({ id: clienteId, contatoId }) });
      return { status: res.status, json: await res.json() };
    };
    const situacao = (id: string) => prisma.contatoCliente.findUnique({ where: { id }, select: { ativo: true, senha: true } });

    const ana = await reativar("cP1", "ctAna");
    expect(ana.status).toBe(200);
    expect(ana.json.aviso).toContain("Bruno P4 é o Administrador deste cliente");
    expect(await situacao("ctAna")).toEqual({ ativo: true, senha: null });

    const caio = await reativar("cP2", "ctCaio");
    expect(caio.json.aviso).toContain("o limite de acessos do cliente está cheio");
    expect(await situacao("ctCaio")).toEqual({ ativo: true, senha: null });

    const fabio = await reativar("cP3", "ctFabio");
    expect(fabio.json.aviso).toContain("o e-mail dele já é o acesso de outro contato");
    expect(await situacao("ctFabio")).toEqual({ ativo: true, senha: null });

    // sem nada no caminho, o acesso volta como estava
    const edu = await reativar("cP3", "ctEdu");
    expect(edu.json.aviso).toBeUndefined();
    expect(await situacao("ctEdu")).toEqual({ ativo: true, senha: "$2a$04$hash" });
  });
});
