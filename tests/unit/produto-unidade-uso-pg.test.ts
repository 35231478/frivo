/**
 * ESTOQUE-CONTAGEM (parte 2) — unidade de uso do produto pelas rotas reais com o Prisma real num PostgreSQL real.
 * Contas à mão: tubo de cobre 1/4, 1 m = 0,123 kg → kit com 3 m = 0,369 kg; 2 kits = 0,738 kg = 6 m.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/produto-unidade-uso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_unidade_uso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const api = (entidade: string) => (metodo: string, corpo?: unknown, id?: string) => id
  ? chamar(() => import("@/app/api/cadastros/[entidade]/[id]/route"), metodo, { entidade, id }, corpo)
  : chamar(() => import("@/app/api/cadastros/[entidade]/route"), metodo, { entidade }, corpo);

describe.skipIf(!URL_PG)("Unidade de uso do produto (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let tuboId = "";
  it("cadastro: cria com unidade de uso e fator; recusa no campo o incompleto; editar confere o que vale depois", async () => {
    const produtos = api("produtos");
    expect((await produtos("POST", { nome: "Tubo sem fator", unidade: "kg", unidadeUso: "m" })).json.campos).toEqual({ fatorUso: "Informe o fator: quanto vale 1 unidade de uso na unidade de estoque." });
    expect((await produtos("POST", { nome: "Tubo em m", unidade: "m", unidadeUso: "m", fatorUso: "1" })).status).toBe(400);
    const r = await produtos("POST", { nome: "Tubo de cobre 1/4", unidade: "kg", unidadeUso: "m", fatorUso: "0,123" });
    expect(r.status).toBeLessThan(300);
    tuboId = r.json.id;
    expect(await prisma.produto.findUnique({ where: { id: tuboId }, select: { unidadeUso: true, fatorUso: true } })).toMatchObject({ unidadeUso: "m" });
    expect(Number((await prisma.produto.findUnique({ where: { id: tuboId } })).fatorUso)).toBe(0.123);
    // Editar só a unidade de estoque para "m" deixaria uso = estoque: recusado
    expect((await produtos("PUT", { unidade: "m" }, tuboId)).status).toBe(400);
    // Tirar a unidade de uso pede tirar os dois
    expect((await produtos("PUT", { unidadeUso: "" }, tuboId)).json.campos).toEqual({ unidadeUso: "Escolha a unidade de uso (ou apague o fator)." });
    expect((await produtos("PUT", { nome: "Tubo de cobre 1/4\"" }, tuboId)).status).toBe(200);
    // Produto sem unidade de uso: como sempre
    expect((await produtos("POST", { nome: "Fita aluminizada", unidade: "un" })).status).toBeLessThan(300);
  });

  it("kit e serviço gravam em kg; o orçamento materializa em kg e mostra os dois; a separação mostra os dois", async () => {
    // O editor do kit digita 3 m e manda 0,369 kg (components/estoque/quantidade-uso)
    const kit = await api("kits-material")("POST", { nome: "Kit linha 3 m", itens: [{ produtoId: tuboId, quantidade: "0.369" }] });
    expect(kit.status).toBeLessThan(300);
    const serv = await prisma.servico.create({ data: { empresaId: "e1", codigo: "INST01", nome: "Instalação split", valorPadrao: 500, materiais: { create: [{ kitId: kit.json.id, quantidade: 2 }] } } });
    const { materiaisPadraoDoServico } = await import("@/lib/orcamentos/materiais-server");
    const ms = await materiaisPadraoDoServico("e1", serv.id, null);
    expect(ms!.map((m) => [m.descricao, m.quantidade, m.quantidadePadrao, m.unidade])).toEqual([['Tubo de cobre 1/4"', 0.738, 0.738, "kg"]]);
    const { textoQuantidade } = await import("@/lib/estoque/unidade-uso");
    const p = await prisma.produto.findUnique({ where: { id: tuboId } });
    expect(textoQuantidade(ms![0].quantidade, { unidade: p.unidade, unidadeUso: p.unidadeUso, fatorUso: p.fatorUso })).toBe("6 m · 0,738 kg");

    // OS com o material: a separação mostra "6 m · 0,738 kg" e separa em kg
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Instalação" } });
    await prisma.osItemOrcamento.create({ data: { id: "it1", ordemServicoId: "os1", tipo: "SERVICO", descricao: "Instalação split", quantidade: 1, valorUnitario: 500, valorTotal: 500, materiais: { create: [{ ordemServicoId: "os1", produtoId: tuboId, descricao: "Tubo de cobre 1/4", unidade: "kg", comportamento: "INCLUSO_NO_SERVICO", quantidade: 0.738, quantidadePadrao: 0.738, valorVendaUnit: 0 }] } } });
    const { separacaoDaOs } = await import("@/lib/estoque/separacao-server") as any;
    const tela = await separacaoDaOs("e1", "os1");
    expect(tela.materiais.map((m: any) => [m.quantidade, m.unidade, m.necessarioEmUso])).toEqual([[0.738, "kg", "6 m · 0,738 kg"]]);
  });
});
