/**
 * O histórico do acesso (#607, item e): cada ação no acesso, pela ficha do cliente ou pelo portal, deixa uma linha com
 * quem fez, o que mudou e quando. Gravar sem mudar nada não deixa linha; sem a tabela, o acesso funciona do mesmo jeito.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-historico-acesso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_acesso_historico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const envio = vi.hoisted(() => ({ fn: vi.fn(async () => ({ ok: true } as { ok: boolean; erro?: string })) }));
const sessao = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
vi.mock("@/lib/email", () => ({ enviarEmail: envio.fn }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", name: "Marina", empresaId: "e1", role: "ADMIN", permissoes: null } })) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => (sessao.user ? { user: sessao.user } : null)) }));
vi.mock("@/lib/permissoes-server", async (orig) => ({ ...(await orig<typeof import("@/lib/permissoes-server")>()), exigirModuloNaApi: vi.fn(async () => null) }));
vi.mock("@/lib/modulos/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/modulos/servidor")>()), temModulo: vi.fn(async () => true) }));

vi.setConfig({ testTimeout: 60_000 });

const ADMIN = { id: "ctCarlos", name: "Carlos", empresaId: "e1", clienteId: "c1", clienteNome: "Colégio Fictício", papel: "ADMINISTRADOR", locais: [], permissoes: { verOS: true }, trocarSenha: false };

describe.skipIf(!URL_PG)("Histórico do acesso ao portal (PostgreSQL real)", () => {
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
    await prisma.cliente.update({ where: { id: "c1" }, data: { portalLimiteAcessos: 20 } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const json = (metodo: string, corpo?: unknown, url = "http://localhost/x") => new NextRequest(url, corpo === undefined ? { method: metodo } : { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const ctx = (contatoId: string) => ({ params: Promise.resolve({ id: "c1", contatoId }) });
  const pessoa = (id: string) => ({ params: Promise.resolve({ id }) });
  const acesso = () => import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route");
  const bloqueio = () => import("@/app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/bloqueio/route");
  const historico = async (id = "c1", antes?: string) => {
    const { GET } = await import("@/app/api/clientes/[id]/portal-acessos/historico/route");
    const r = await GET(json("GET", undefined, `http://localhost/x${antes ? `?antes=${antes}` : ""}`), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };
  /** Roda a ação e devolve só as linhas novas, da mais antiga para a mais nova */
  const linhasDe = async (acao: () => Promise<Response>, status = 200) => {
    const antes = await prisma.acessoPortalEvento.count();
    expect((await acao()).status).toBe(status);
    const novas = (await prisma.acessoPortalEvento.count()) - antes;
    return novas ? (await historico()).json.eventos.slice(0, novas).reverse().map((e: any) => [e.texto, e.contato, e.detalhe, e.quem]) : [];
  };

  it("pela ficha: liberar, trocar os locais, as permissões e o papel, bloquear e revogar, com o nome de quem fez", async () => {
    const { PUT, DELETE } = await acesso();
    const put = (corpo: unknown) => () => PUT(json("PUT", corpo), ctx("ctVera"));
    const local = { email: "vera@x.test", permissoes: { verOS: true }, papel: "LOCAL", locais: ["uN"] };
    expect(await linhasDe(put(local))).toEqual([
      ["Acesso liberado", "Vera", "Usuário de local · Unidade Norte", "por Marina"],
      ["Convite enviado", "Vera", "vera@x.test", "por Marina"],
    ]);
    expect(await linhasDe(put(local))).toEqual([]); // gravar sem mudar nada não deixa linha
    expect(await linhasDe(put({ ...local, permissoes: { verOS: true, verDocumentos: true }, locais: ["uN", "uS"], localPadrao: "uS" }))).toEqual([
      ["Locais trocados", "Vera", "Usuário de local · Unidade Sul, Unidade Norte", "por Marina"],
      ["Permissões trocadas", "Vera", null, "por Marina"],
    ]);
    const { POST: bloquear, DELETE: desbloquear } = await bloqueio();
    expect(await linhasDe(() => bloquear(json("POST"), ctx("ctVera")))).toEqual([["Acesso bloqueado", "Vera", null, "por Marina"]]);
    expect(await linhasDe(() => bloquear(json("POST"), ctx("ctVera")))).toEqual([]);
    expect(await linhasDe(() => desbloquear(json("DELETE"), ctx("ctVera")))).toEqual([["Acesso desbloqueado", "Vera", null, "por Marina"]]);
    expect(await linhasDe(() => DELETE(json("DELETE"), ctx("ctVera")))).toEqual([["Acesso inativado", "Vera", null, "por Marina"]]);
    expect(await linhasDe(() => DELETE(json("DELETE"), ctx("ctVera")))).toEqual([]);
    expect((await linhasDe(put(local)))[0]).toEqual(["Acesso reativado", "Vera", "Usuário de local · Unidade Norte", "por Marina"]);
  });

  it("trocar o Administrador deixa a linha de cada um", async () => {
    const { PUT } = await acesso();
    const linhas = await linhasDe(() => PUT(json("PUT", { email: "paula@x.test", permissoes: { verOS: true }, papel: "ADMINISTRADOR", administradorAnterior: "LOCAL" }), ctx("ctPaula")));
    expect(linhas.slice(0, 2)).toEqual([
      ["Papel trocado", "Carlos", expect.stringContaining("Usuário de local · "), "por Marina"],
      ["Papel trocado", "Paula", "Administrador · todos os locais", "por Marina"],
    ]);
    await prisma.contatoCliente.update({ where: { id: "ctPaula" }, data: { papelPortal: null } });
    await prisma.contatoCliente.update({ where: { id: "ctCarlos" }, data: { papelPortal: "ADMINISTRADOR" } });
  });

  it("o limite e a autogestão entram quando mudam", async () => {
    const { PATCH } = await import("@/app/api/clientes/[id]/portal-acessos/route");
    const patch = (corpo: unknown) => () => PATCH(json("PATCH", corpo), { params: Promise.resolve({ id: "c1" }) });
    expect(await linhasDe(patch({ limite: 10 }))).toEqual([["Limite de acessos trocado", null, "10", "por Marina"]]);
    expect(await linhasDe(patch({ limite: 10 }))).toEqual([]);
    expect(await linhasDe(patch({ autogestao: true }))).toEqual([["Convites pelo Administrador do cliente", null, "Ligado", "por Marina"]]);
  });

  it("pelo portal: convidar, criar a senha, trocar os locais, inativar e reativar, com quem fez", async () => {
    sessao.user = ADMIN;
    const { POST: convidar } = await import("@/app/api/portal/pessoas/route");
    const { PATCH: trocar, DELETE: inativar } = await import("@/app/api/portal/pessoas/[id]/route");
    const { POST: reenviar } = await import("@/app/api/portal/pessoas/[id]/convite/route");
    expect(await linhasDe(() => convidar(json("POST", { nome: "Ana", email: "ana@x.test", locais: ["uN"] })), 201)).toEqual([
      ["Convite enviado", "Ana", "Usuário de local · Unidade Norte", "por Carlos, pelo portal"],
    ]);
    const ana = await prisma.contatoCliente.findFirst({ where: { email: "ana@x.test" } });
    const { gerarTokenSenhaPortal, definirSenhaPortal } = await import("@/lib/portal/recuperacao");
    const criar = async (senha: string) => { const c = await prisma.contatoCliente.findUnique({ where: { id: ana.id } }); expect((await definirSenhaPortal(gerarTokenSenhaPortal(c), senha)).ok).toBe(true); return new Response(); };
    expect(await linhasDe(() => criar("Senha@Forte123"))).toEqual([["Senha criada pelo contato", "Ana", null, "pelo próprio contato"]]);
    expect(await linhasDe(() => criar("Outra@Forte456"))).toEqual([]); // esqueceu a senha: não é evento do acesso
    expect(await linhasDe(() => trocar(json("PATCH", { locais: ["uS"] }), pessoa(ana.id)))).toEqual([["Locais trocados", "Ana", "Usuário de local · Unidade Sul", "por Carlos, pelo portal"]]);
    expect(await linhasDe(() => trocar(json("PATCH", { locais: ["uS"] }), pessoa(ana.id)))).toEqual([]);
    expect(await linhasDe(() => inativar(json("DELETE"), pessoa(ana.id)))).toEqual([["Acesso inativado", "Ana", null, "por Carlos, pelo portal"]]);
    expect(await linhasDe(() => reenviar(json("POST"), pessoa(ana.id)))).toEqual([["Acesso reativado", "Ana", "Usuário de local · Unidade Sul", "por Carlos, pelo portal"]]);
    expect(await linhasDe(() => reenviar(json("POST"), pessoa(ana.id)))).toEqual([["Convite reenviado", "Ana", "ana@x.test", "por Carlos, pelo portal"]]);
  });

  it("vem em partes, da mais nova para a mais antiga; o cliente de outra empresa é 404 e o de outro cliente não aparece", async () => {
    await prisma.acessoPortalEvento.createMany({ data: Array.from({ length: 25 }, (_, i) => ({ empresaId: "e1", clienteId: "c2", contatoNome: `P${i}`, acao: "LIBEROU", criadoEm: new Date(Date.UTC(2026, 0, 1, 0, i)) })) });
    const um = (await historico("c2")).json;
    expect([um.eventos.length, um.mais, um.eventos[0].contato]).toEqual([20, true, "P24"]);
    const dois = (await historico("c2", um.eventos.at(-1).id)).json;
    expect([dois.eventos.length, dois.mais, dois.eventos.at(-1).contato]).toEqual([5, false, "P0"]);
    expect((await historico("cX")).status).toBe(404);
    expect((await historico()).json.eventos.some((e: any) => /^P[0-9]/.test(e.contato ?? ""))).toBe(false);
  });

  it("sem a tabela (SQL não rodado), revogar continua valendo", async () => {
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".acessos_portal_eventos RENAME TO acessos_portal_eventos_fora`);
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { DELETE } = await acesso();
    expect((await DELETE(json("DELETE"), ctx("ctRui"))).status).toBe(200);
    expect((await prisma.contatoCliente.findUnique({ where: { id: "ctRui" } })).senha).toBeNull();
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
