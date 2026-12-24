/**
 * O CLIENTE QUE TAMBÉM É FORNECEDOR, pelas rotas reais num PostgreSQL real: a receber e a pagar separados na mesma ficha,
 * os valores só para quem vê o financeiro, e o fornecedor ligado que acompanha o cadastro.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/cliente-e-fornecedor-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { etiquetasDoTopo, sinaisDoCliente } from "@/lib/clientes/cabecalho";
import { hojeDiaCivil } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_clifor_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (sem: [string, string][] = []) => {
  const p = permissoesTotais() as any;
  for (const [m, a] of sem) p[m] = { ...p[m], [a]: false };
  sessao.atual = { user: { id: "u1", name: "Ana Teste", email: "u1@x.test", empresaId: "e1", role: "OPERADOR", permissoes: p as Permissoes } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: "c1" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe("topo da ficha: as etiquetas e os dois lados do dinheiro", () => {
  const base = { clienteId: "c1", ativo: true, valorEmAtraso: 0, totalProximos30Dias: 100, contratosAtivos: 0 };
  it("só cliente não mostra etiqueta; com fornecedor, mostra as duas", () => {
    expect(etiquetasDoTopo({ cliente: true, fornecedor: false })).toEqual([]);
    expect(etiquetasDoTopo({ cliente: true, fornecedor: true })).toEqual(["Cliente", "Fornecedor"]);
    expect(etiquetasDoTopo({ cliente: false, fornecedor: true })).toEqual(["Fornecedor"]);
  });
  it("a pagar é um sinal à parte: nunca desconta do a receber", () => {
    const s = sinaisDoCliente({ ...base, etiquetas: ["Cliente", "Fornecedor"], aPagar: { fornecedorId: "f1", vencido: 30, proximos30Dias: 70 } });
    expect(s.map((x) => x.rotulo.replace(/\s/g, " "))).toEqual(["Cliente e fornecedor", "A receber em 30 dias · R$ 100,00", "A pagar vencido · R$ 30,00", "A pagar em 30 dias · R$ 70,00"]);
    expect(s[2].href).toBe("/financeiro/contas-pagar?fornecedorId=f1&periodo=todos&card=VENCIDO");
    expect(sinaisDoCliente({ ...base, aPagar: null }).map((x) => x.id)).toEqual(["aReceber"]);
  });
});

describe.skipIf(!URL_PG)("cliente e fornecedor (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const base = { empresaId: "e1" };
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u1", ...base, nome: "Ana Teste", email: "a@ficticio.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", ...base, nome: "Peças Teste Ltda", nomeFantasia: "Peças Teste", cpfCnpj: "11222333000181", telefone: "(62) 3201-1000", email: "a@pecas.test" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", ...base, nome: "Peças Teste Ltda", documento: "11222333000181", telefone: "(62) 3201-1000", email: "compras@pecas.test", clienteId: "c1" },
      { id: "f2", ...base, nome: "Outro", documento: "45997418000153" },
    ] });
    const dia = (n: number) => hojeDiaCivil(new Date(), n);
    const pagar = (id: string, valorTotal: number, saldo: number, d: number, extra = {}) => ({ id, ...base, numero: id, fornecedor: "Peças Teste Ltda", fornecedorId: "f1", descricao: "Compra", valorTotal, saldoRestante: saldo, valorPago: valorTotal - saldo, dataVencimento: dia(d), ...extra });
    await prisma.contaPagar.createMany({ data: [
      pagar("p1", 100, 40, -5, { status: "PAGO_PARCIAL" }), pagar("p2", 70, 70, 0), pagar("p3", 30, 30, 30), pagar("p4", 999, 999, 31),
      pagar("p5", 500, 0, -9, { status: "PAGO_TOTAL" }), pagar("p6", 500, 500, -9, { status: "CANCELADO" }), pagar("p7", 800, 800, -9, { fornecedorId: "f2" }),
    ] });
    await prisma.contaReceber.create({ data: { id: "r1", ...base, numero: "R1", descricao: "Parcela", clienteId: "c1", valor: 200, dataVencimento: dia(-3) } });
    logar();
  }, 90_000);
  afterAll(async () => { if (prisma) { await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma.$disconnect(); } });

  it("o resumo traz os dois lados separados; hoje ainda não é vencido, e o pago em parte entra pelo saldo", async () => {
    const { json } = await chamar("clientes/[id]/resumo", "GET");
    expect(json).toMatchObject({ etiquetas: ["Cliente", "Fornecedor"], financeiro: { valorEmAtraso: 200 }, aPagar: { fornecedorId: "f1", vencido: 40, proximos30Dias: 100 } });
  });
  it("sem ver o financeiro, nenhum valor do a pagar sai", async () => {
    logar([["financeiro", "visualizar"]]);
    expect((await chamar("clientes/[id]/resumo", "GET")).json.aPagar).toBeNull();
    logar();
  });
  it("mudar o cadastro leva ao fornecedor só o que estava igual", async () => {
    expect((await chamar("clientes/[id]", "PATCH", { telefone: "(62) 3201-2000", email: "novo@pecas.test" })).status).toBe(200);
    // O e-mail do fornecedor era outro, de propósito: fica
    expect(await prisma.fornecedor.findUnique({ where: { id: "f1" } })).toMatchObject({ telefone: "(62) 3201-2000", email: "compras@pecas.test", nome: "Peças Teste Ltda" });
    const r = await chamar("clientes/[id]", "PUT", { tipoPessoa: "JURIDICA", nome: "Peças Novo Nome Ltda", nomeFantasia: "Peças Novo", cpfCnpj: "11222333000262", telefone: "(62) 3201-2000", email: "novo@pecas.test", statusFinanceiro: "ADIMPLENTE", ativo: true });
    expect([r.status, r.json?.erro]).toEqual([200, undefined]);
    expect(await prisma.fornecedor.findUnique({ where: { id: "f1" } })).toMatchObject({ nome: "Peças Novo Nome Ltda", documento: "11222333000262" });
    expect(await prisma.contaPagar.findUnique({ where: { id: "p1" } })).toMatchObject({ fornecedor: "Peças Teste Ltda" });
  });
  it("fornecedor sem CPF/CNPJ que ganha a etiqueta Cliente não vira estrangeiro; com país de fora, sim", async () => {
    const { dadosDoClienteDoFornecedor } = await import("@/lib/clientes/perfis-server");
    const f = { nome: "Peças", documento: null, telefone: null, email: null };
    expect(dadosDoClienteDoFornecedor("e1", f).tipoPessoa).toBe("JURIDICA");
    expect(dadosDoClienteDoFornecedor("e1", { ...f, pais: "Brasil" }).tipoPessoa).toBe("JURIDICA");
    expect(dadosDoClienteDoFornecedor("e1", { ...f, pais: "Portugal" }).tipoPessoa).toBe("ESTRANGEIRA");
  });
});
