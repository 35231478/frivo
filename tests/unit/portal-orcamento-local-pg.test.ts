/**
 * Acessos por local (#607, item f; PC2-17): o orçamento do local e quem aprovou pelo portal. PostgreSQL real.
 *  - "Aprovar orçamento do local" nasce desligado: o Usuário de local não recebe orçamento para aprovar no Início;
 *  - ligado: recebe os ENVIADOS dos locais dele (nunca o de outro local, nem o sem local, nem o de outro cliente);
 *  - quem não tem papel e o Administrador: como sempre foi;
 *  - o link público aprova com ou sem login; com o login de um contato do mesmo cliente, o acesso fica anotado;
 *    com a sessão de outro cliente, ou de um contato inativo, não;
 *  - a chave da aba Portal só muda o cliente da própria empresa.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/portal-orcamento-local-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_orc_local_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: null } })) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => (sessao.user ? { user: sessao.user } : null)) }));
vi.mock("@/lib/permissoes-server", async (orig) => ({ ...(await orig<typeof import("@/lib/permissoes-server")>()), exigirModuloNaApi: vi.fn(async () => null) }));
// O que a aprovação dispara depois (aviso, comissão, OS e conta): fora deste teste
vi.mock("@/lib/push/eventos", () => ({ agendarPush: vi.fn(), notificarRespostaOrcamento: vi.fn() }));
vi.mock("@/lib/orcamentos/ciclo-server", () => ({ registrarEvento: vi.fn(async () => {}), avisarResponsavel: vi.fn(async () => {}) }));
vi.mock("@/lib/comissoes/servidor", () => ({ comissoesNaAprovacao: vi.fn(async () => {}) }));
vi.mock("@/lib/orcamentos/aprovado-server", () => ({ aoAprovarOrcamento: vi.fn(async () => ({ os: { feito: "nao" }, cobranca: { feito: "nao" } })) }));

vi.setConfig({ testTimeout: 60_000 });

const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg";
const contato = (id: string, papel: "ADMINISTRADOR" | "LOCAL" | null, locais: string[] = [], clienteId = "c1") => ({ id, empresaId: "e1", clienteId, papel, locais });

describe.skipIf(!URL_PG)("Orçamento do local e quem aprovou pelo portal (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Marina", email: "m@x.test", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Loja Fictícia", cpfCnpj: "11222333000262", portalAtivo: true },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "11222333000343", portalAtivo: true },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
      { id: "uLoja", empresaId: "e1", clienteId: "c2", nome: "Loja Centro" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", senha: "$2a$04$hash", papelPortal: "ADMINISTRADOR" },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", senha: "$2a$04$hash", papelPortal: "LOCAL" },
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@x.test", senha: "$2a$04$hash" },
      { id: "ctInativo", empresaId: "e1", clienteId: "c1", nome: "Ex-zelador", email: "ex@x.test", senha: "$2a$04$hash", ativo: false },
      { id: "ctLia", empresaId: "e1", clienteId: "c2", nome: "Lia", email: "lia@x.test", senha: "$2a$04$hash", papelPortal: "LOCAL" },
    ] });
    await prisma.contatoClienteLocal.createMany({ data: [
      { empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true },
      { empresaId: "e1", contatoId: "ctLia", unidadeId: "uLoja", padrao: true },
    ] });
    const orc = (id: string, clienteId: string, unidadeId: string | null, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", codigo: id.toUpperCase(), nome: `Orçamento ${id}`, clienteId, unidadeId, criadoPorId: "u1", tokenPublico: `tok-${id}`, status: "ENVIADO", ...extra });
    await prisma.orcamento.createMany({ data: [
      orc("oSul", "c1", "uS"), orc("oNorte", "c1", "uN"), orc("oSemLocal", "c1", null), orc("oPaula", "c1", "uN", { contatoClienteId: "ctPaula" }),
      orc("oLoja", "c2", "uLoja"), orc("oRascunho", "c1", "uS", { status: "RASCUNHO" }),
      orc("oLink1", "c1", "uS"), orc("oLink2", "c1", "uS"), orc("oLink3", "c1", "uS"), orc("oLink4", "c1", "uS"),
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const json = (metodo: string, corpo?: unknown) => new NextRequest("http://localhost/x", corpo === undefined ? { method: metodo } : { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const resp = async (res: Response) => ({ status: res.status, json: await res.json() });
  const chave = async (clienteId: string, corpo?: unknown) => {
    const rota = await import("@/app/api/clientes/[id]/portal-orcamento-local/route");
    const params = { params: Promise.resolve({ id: clienteId }) };
    return resp(corpo === undefined ? await rota.GET(json("GET"), params) : await rota.PATCH(json("PATCH", corpo), params));
  };
  const oferecidos = async (u: ReturnType<typeof contato>, verValores: boolean) => {
    const { orcamentosQueOContatoAprova } = await import("@/lib/portal/orcamento-local-server");
    const where = await orcamentosQueOContatoAprova(u, verValores);
    if (!where) return null;
    return (await prisma.orcamento.findMany({ where, select: { id: true }, orderBy: { id: "asc" } })).map((o: { id: string }) => o.id);
  };
  const aprovar = async (token: string) => {
    const { POST } = await import("@/app/api/publico/orcamentos/[token]/aprovar/route");
    const r = await POST(json("POST", { nome: "Quem Aprova", cpf: "529.982.247-25", assinaturaUrl: ASSINATURA }), { params: Promise.resolve({ token }) });
    const o = await prisma.orcamento.findUnique({ where: { tokenPublico: token }, select: { status: true, aprovadoPorContatoId: true } });
    return { http: r.status, ...o };
  };

  it("nasce desligado: o Usuário de local não recebe orçamento para aprovar", async () => {
    expect(await chave("c1")).toEqual({ status: 200, json: { ligado: false } });
    expect(await oferecidos(contato("ctRui", "LOCAL", ["uS"]), false)).toBeNull();
    // mesmo com "ver valores" marcado no cadastro, o papel manda
    expect(await oferecidos(contato("ctRui", "LOCAL", ["uS"]), true)).toBeNull();
  });

  it("quem não tem papel e o Administrador: como sempre foi", async () => {
    expect(await oferecidos(contato("ctCarlos", "ADMINISTRADOR"), true)).toEqual(["oLink1", "oLink2", "oLink3", "oLink4", "oNorte", "oPaula", "oSemLocal", "oSul"]);
    expect(await oferecidos(contato("ctPaula", null), false)).toEqual(["oPaula"]);
  });

  it("ligado: o Usuário de local recebe só os ENVIADOS dos locais dele", async () => {
    expect(await chave("c1", { ligado: true })).toEqual({ status: 200, json: { ligado: true } });
    expect(await oferecidos(contato("ctRui", "LOCAL", ["uS"]), false)).toEqual(["oLink1", "oLink2", "oLink3", "oLink4", "oSul"]);
    // sem local, nenhum; e o de outro cliente continua com a chave do cliente dele (desligada)
    expect(await oferecidos(contato("ctRui", "LOCAL", []), false)).toEqual([]);
    expect(await oferecidos(contato("ctLia", "LOCAL", ["uLoja"], "c2"), false)).toBeNull();
  });

  it("a chave da aba Portal: só o cliente da própria empresa; valor inválido é 400", async () => {
    expect((await chave("cX", { ligado: true })).status).toBe(404);
    expect((await chave("cX")).status).toBe(404);
    expect((await chave("c1", { ligado: "sim" })).status).toBe(400);
    expect((await prisma.cliente.findUnique({ where: { id: "cX" } })).portalLocalAprovaOrcamento).toBe(false);
  });

  it("o link aprova sem login, como sempre, sem acesso anotado", async () => {
    sessao.user = null;
    expect(await aprovar("tok-oLink1")).toEqual({ http: 200, status: "APROVADO", aprovadoPorContatoId: null });
  });

  it("com o login de um contato do mesmo cliente, o acesso fica anotado", async () => {
    sessao.user = { ...contato("ctRui", "LOCAL", ["uS"]), name: "Rui" };
    expect(await aprovar("tok-oLink2")).toEqual({ http: 200, status: "APROVADO", aprovadoPorContatoId: "ctRui" });
  });

  it("com a sessão de outro cliente, ou de um contato inativo, aprova e não anota", async () => {
    sessao.user = { ...contato("ctLia", "LOCAL", ["uLoja"], "c2"), name: "Lia" };
    expect(await aprovar("tok-oLink3")).toEqual({ http: 200, status: "APROVADO", aprovadoPorContatoId: null });
    sessao.user = { ...contato("ctInativo", null), name: "Ex-zelador" };
    expect(await aprovar("tok-oLink4")).toEqual({ http: 200, status: "APROVADO", aprovadoPorContatoId: null });
    sessao.user = null;
  });
});
