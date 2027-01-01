/**
 * Acessos por local (#607, item h): cada chamado guarda quem abriu. No QR sem login, o telefone e o e-mail digitados
 * vão para um campo próprio da OS (`solicitanteContato`), além da descrição de sempre. Rota real, PostgreSQL real.
 *  - sem login, com telefone e e-mail: "telefone · e-mail";
 *  - sem login, só com e-mail: o e-mail;
 *  - logado no portal (contato do mesmo cliente e do local): vazio (o contato já é conhecido);
 *  - o Usuário de outro local lendo o QR abre como sem login (#607, item j): guarda o que digitou.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/os-solicitante-contato-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_solic_contato_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("O contato de quem abriu pelo QR sem login (PostgreSQL real)", () => {
  let prisma: any;
  let ip = 0;
  const abrir = async (corpo: Record<string, unknown>) => {
    const { POST } = await import("@/app/api/qr/[token]/chamado/route");
    const req = new NextRequest("http://localhost/api/qr/tok-sc/chamado", {
      method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `10.9.0.${++ip}` },
      body: JSON.stringify({ tipo: "CHAMADO", descricao: "Split da sala 12 pingando", ...corpo }),
    });
    const r = await POST(req, { params: Promise.resolve({ token: "tok-sc" }) });
    const j = await r.json();
    expect(r.status, JSON.stringify(j)).toBe(201);
    return prisma.ordemServico.findFirst({ where: { chamadoNumero: j.chamadoNumero }, select: { solicitanteNome: true, solicitanteContato: true, descricao: true, contatoOrigemId: true } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "uGestor", empresaId: "e1", nome: "Gabi", email: "g@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181", portalAtivo: true } });
    await prisma.unidade.createMany({ data: [
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
    ] });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "uS", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX" } });
    await prisma.qrcode.create({ data: { id: "qr1", empresaId: "e1", codigo: "QR-001", equipamentoId: "eq1", tokenPublico: "tok-sc" } });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", senha: "$2a$04$hash", papelPortal: "LOCAL" },
      { id: "ctNina", empresaId: "e1", clienteId: "c1", nome: "Nina", email: "nina@x.test", senha: "$2a$04$hash", papelPortal: "LOCAL" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem login, com telefone e e-mail: os dois no campo próprio, e a descrição como sempre", async () => {
    portal.sessao = null;
    const os = await abrir({ nome: "Visitante", telefone: "(11) 97777-6666", email: "visitante@x.test" });
    expect(os.solicitanteContato).toBe("(11) 97777-6666 · visitante@x.test");
    expect(os.solicitanteNome).toBe("Visitante");
    expect(os.descricao).toContain("Telefone: (11) 97777-6666");
  });

  it("sem login, só com e-mail: o e-mail", async () => {
    portal.sessao = null;
    expect((await abrir({ nome: "Visitante", email: "so-email@x.test" })).solicitanteContato).toBe("so-email@x.test");
  });

  it("logado no portal (o Usuário daquele local): vazio, o contato já é conhecido", async () => {
    portal.sessao = { user: { id: "ctRui", name: "Rui", empresaId: "e1", clienteId: "c1", papel: "LOCAL", locais: ["uS"], permissoes: { abrirChamados: true } } };
    const os = await abrir({ nome: "Rui", telefone: "(11) 90000-0000" });
    expect(os.solicitanteContato).toBeNull();
    expect(os.contatoOrigemId).toBe("ctRui");
  });

  it("o Usuário de outro local lendo o QR abre como sem login: guarda o que ele digitou", async () => {
    portal.sessao = { user: { id: "ctNina", name: "Nina", empresaId: "e1", clienteId: "c1", papel: "LOCAL", locais: ["uN"], permissoes: { abrirChamados: true } } };
    const os = await abrir({ nome: "Nina", telefone: "(11) 95555-4444" });
    expect(os.solicitanteContato).toBe("(11) 95555-4444");
    portal.sessao = null;
  });

  it("etiqueta de equipamento inativo: o chamado é do local, sem o equipamento, e diz qual foi lido; repetir devolve o mesmo", async () => {
    portal.sessao = null;
    await prisma.equipamento.update({ where: { id: "eq1" }, data: { ativo: false, nome: "Split Sala 12", patrimonio: "TAG-12", numeroSerie: "SN-77" } });
    const os = await abrir({ nome: "Visitante", telefone: "(11) 96666-1111", descricao: "Aparelho novo fazendo barulho" });
    const gravada = () => prisma.ordemServico.findMany({ where: { descricao: os.descricao }, select: { clienteId: true, unidadeId: true, equipamentoId: true } });
    expect(await gravada()).toEqual([{ clienteId: "c1", unidadeId: "uS", equipamentoId: null }]);
    expect(os.descricao).toMatch(/\nEquipamento lido: TAG-12 · Split Sala 12 · S\/N SN-77 \(cadastro inativo\)\n\n\[Chamado via QR Code\] Solicitante: Visitante/);
    const { POST } = await import("@/app/api/qr/[token]/chamado/route");
    const de = (corpo: object) => POST(new NextRequest("http://localhost/api/qr/tok-sc/chamado", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.1.1" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ token: "tok-sc" }) });
    expect((await (await de({ tipo: "CHAMADO", nome: "Visitante", telefone: "(11) 96666-1111", descricao: "Aparelho novo fazendo barulho" })).json()).repetido).toBe(true);
    expect(await gravada()).toHaveLength(1);
    // De volta ao uso: o chamado é do equipamento, sem a linha
    await prisma.equipamento.update({ where: { id: "eq1" }, data: { ativo: true } });
    const ativa = await abrir({ nome: "Visitante", telefone: "(11) 96666-1111", descricao: "Voltou a pingar" });
    expect(ativa.descricao).not.toContain("Equipamento lido");
    expect((await prisma.ordemServico.findFirst({ where: { descricao: ativa.descricao }, select: { equipamentoId: true } })).equipamentoId).toBe("eq1");
  });
});
