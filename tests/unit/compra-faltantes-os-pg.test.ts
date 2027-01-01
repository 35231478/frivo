/**
 * OS › Movimentações › "Solicitar compra" abre com o que falta: rota e Prisma reais num PostgreSQL real.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/compra-faltantes-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_faltantes_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const logar = (permissoes: Permissoes, empresaId = "e1", id = "u1") => { sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes } }; };

describe.skipIf(!URL_PG)("Solicitar compra pela OS: o que falta (PostgreSQL real)", () => {
  let prisma: any, esquecerModulos: (e?: string) => void;
  let n = 0;
  const get = async (id = "os1") => {
    const { GET } = await import("@/app/api/ordens/[id]/compra-faltantes/route");
    const r = await GET(new NextRequest(`http://localhost/api/ordens/${id}/compra-faltantes`), { params: Promise.resolve({ id }) });
    const texto = await r.text(); return { status: r.status, json: JSON.parse(texto), texto };
  };
  const pedir = async () => (await get()).json.faltantes.map((f: any) => [f.produtoId, f.aSolicitar]);
  const material = (produtoId: string | null, quantidade: number, extra: Record<string, unknown> = {}) => prisma.osMaterial.create({ data: { ordemServicoId: "os1", osItemId: "i1", produtoId, descricao: produtoId ?? "Suporte sob medida", comportamento: "INCLUSO_NO_SERVICO", quantidade, valorVendaUnit: 0, ...extra } });
  const pedido = (produtoId: string, quantidade: number, extra: Record<string, unknown> = {}) => prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: `PCI-${++n}`, solicitanteId: "u1", ordemServicoId: "os1", itens: { create: [{ produtoId, descricao: produtoId, quantidade, unidade: "un" }] }, ...extra } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "22101333000111" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Instalação" } });
    await prisma.osItemOrcamento.create({ data: { id: "i1", ordemServicoId: "os1", tipo: "SERVICO", descricao: "Instalação", quantidade: 1, valorUnitario: 800, valorTotal: 800 } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "j@x.test" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO" } });
    const p = (id: string, saldo: number, extra = {}) => prisma.produto.create({ data: { id, empresaId: "e1", nome: id, unidade: "un", valorPadrao: 50, saldo, ...extra } });
    await p("tubo", 2); await p("gas", 12); await p("capacitor", 0); await p("fita", 0, { controlaEstoque: false });
  }, 120_000);
  beforeEach(async () => {
    await prisma.pedidoCompraInterno.deleteMany(); await prisma.atividadeMaterial.deleteMany(); await prisma.osMaterial.deleteMany();
    logar(permissoesTotais());
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("traz só a peça que o estoque não cobre, na quantidade que falta e sem custo", async () => {
    await material("tubo", 3.5); await material("tubo", 1); await material("gas", 3); await material("fita", 5); await material(null, 1);
    const r = await get();
    expect(r.json.faltantes.map((f: any) => [f.produtoId, f.falta, f.aSolicitar])).toEqual([["tubo", 2.5, 2.5]]);
    expect(r.texto).not.toMatch(/custo|valor/i);
  });
  it("a peça separada, consumida ou já lançada no app não é pedida de novo", async () => {
    await material("capacitor", 4, { quantidadeSeparada: 1, estadoSeparacao: "SEPARADO" });
    expect(await pedir()).toEqual([["capacitor", 3]]);
    await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: "os1", atividadeId: "a1", produtoId: "capacitor", descricao: "capacitor", unidade: "un", quantidade: 2, clientId: "a" } });
    expect(await pedir()).toEqual([["capacitor", 1]]);
    await prisma.osMaterial.updateMany({ data: { quantidadeSeparada: 0, quantidadeConsumida: 2, estadoSeparacao: "CONSUMIDO" } }); // previu 4, usou 2: fechado
    expect(await pedir()).toEqual([]);
  });
  it("o que já está em pedido aberto da OS sai da conta; recebido e cancelado, não contam", async () => {
    await material("capacitor", 5);
    await pedido("capacitor", 2);
    const [f] = (await get()).json.faltantes;
    expect([f.falta, f.solicitado, f.aSolicitar, f.pedidos.map((p: any) => p.numero)]).toEqual([5, 2, 3, [`PCI-${n}`]]);
    await pedido("capacitor", 9, { status: "CANCELADO" }); await pedido("capacitor", 9, { ordemServicoId: null });
    expect(await pedir()).toEqual([["capacitor", 3]]);
    await pedido("capacitor", 3);
    expect(await pedir()).toEqual([["capacitor", 0]]);
  });
  it("sem sessão, sem permissão, outra empresa e módulo desligado", async () => {
    await material("capacitor", 1);
    sessao.atual = null; expect((await get()).status).toBe(401);
    logar(montarPermissoes({ clientes: ["visualizar"] })); expect((await get()).status).toBe(403);
    logar(permissoesTotais(), "e2", "u2"); expect((await get()).status).toBe(404);
    logar(permissoesTotais());
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "compras", ativo: false } }); esquecerModulos();
    expect((await get()).json).toEqual({ faltantes: [] });
  });
});
