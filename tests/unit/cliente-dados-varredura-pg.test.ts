/**
 * Varredura do operacional, Clientes (aba Dados), contra PostgreSQL real: salvar o cadastro pela rota de verdade
 *  - não apaga o contato de compras (CLI-01);
 *  - não mexe em "Boleto único mensal" nem em "Reembolsa as despesas de campo", que saíram da tela em 07/12 (as
 *    colunas ficam, sem UPDATE);
 *  - grava o Segmento escolhido e limpa com "Sem segmento" (CLI-04);
 *  - não tira a tabela de preços ligada ao cliente (anotação 07/12, C4: a tela não manda mais tabelaPrecoId).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/cliente-dados-varredura-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cli_dados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("cliente: salvar a aba Dados (PostgreSQL real)", () => {
  let prisma: any;

  async function editarCliente(id: string, corpo: unknown) {
    const mod = await import("@/app/api/clientes/[id]/route");
    const res = await mod.PUT(new NextRequest(`http://localhost/api/clientes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  async function criarCliente(corpo: unknown) {
    const mod = await import("@/app/api/clientes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/clientes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/clientes/route"), import("@/app/api/clientes/[id]/route")]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Fictícia", cnpj: "12345678000190", email: "e1@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    await prisma.tabelaPreco.create({ data: { id: "tab1", empresaId: "e1", nome: "Mercados" } });
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", tabelaPrecoId: "tab1", nome: "Mercado Fictício Ltda", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA", segmento: "COMERCIO",
      exigePcAntesNf: true, comprasNome: "Rita Compras", comprasEmail: "compras@mercado.exemplo", comprasTelefone: "1133334444",
      boletoUnicoMensal: true, reembolsaDespesas: true, agrupaAdicionais: true,
    } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000); // o db push passa de 10 s com o CI cheio (o prazo dos outros testes PG)

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  // O que a tela manda agora ao salvar (sem boletoUnicoMensal e sem reembolsaDespesas)
  const doFormulario = (extra: Record<string, unknown> = {}) => ({
    tipoPessoa: "JURIDICA", nome: "Mercado Fictício Ltda", cpfCnpj: "11222333000181", statusFinanceiro: "ADIMPLENTE", ativo: true,
    segmento: "COMERCIO", comprasNome: "Rita Compras", comprasEmail: "compras@mercado.exemplo", comprasTelefone: "1133334444",
    exigePcAntesNf: true, exigePedidoExecutar: false, pedidoLembretesAtivo: true, agrupaAdicionais: true,
    emailsFaturamento: [], portalAtivo: false, ...extra,
  });

  it("salvar não tira a tabela de preços ligada ao cliente (a tabela é escolhida só em Tabelas de preços)", async () => {
    expect((await editarCliente("c1", doFormulario())).status).toBe(200);
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).tabelaPrecoId).toBe("tab1");
  });

  it("salvar mantém o contato de compras, o Boleto único mensal e o Reembolsa gravados", async () => {
    const r = await editarCliente("c1", doFormulario());
    expect(r.status).toBe(200);
    const c = await prisma.cliente.findUnique({ where: { id: "c1" } });
    expect([c.comprasNome, c.comprasEmail, c.comprasTelefone]).toEqual(["Rita Compras", "compras@mercado.exemplo", "1133334444"]);
    expect([c.boletoUnicoMensal, c.reembolsaDespesas, c.agrupaAdicionais]).toEqual([true, true, true]);
  });

  it("grava o Segmento escolhido e limpa com \"Sem segmento\"", async () => {
    expect((await editarCliente("c1", doFormulario({ segmento: "SAUDE" }))).status).toBe(200);
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).segmento).toBe("SAUDE");
    expect((await editarCliente("c1", doFormulario({ segmento: "" }))).status).toBe(200);
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).segmento).toBeNull();
  });

  it("cliente novo sem os dois campos nasce com o padrão de fábrica (desligados)", async () => {
    const r = await criarCliente({ tipoPessoa: "JURIDICA", nome: "Clínica Fictícia", cpfCnpj: "11444777000161", segmento: "SAUDE" });
    expect(r.status).toBe(201);
    const c = await prisma.cliente.findFirst({ where: { nome: "Clínica Fictícia" } });
    expect([c.boletoUnicoMensal, c.reembolsaDespesas, c.segmento]).toEqual([false, false, "SAUDE"]);
  });
});
