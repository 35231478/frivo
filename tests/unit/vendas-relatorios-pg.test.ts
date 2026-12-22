/**
 * Frente E, itens 7 e 10 — Vendas por cliente (maiores clientes e sem comprar há mais tempo) e Vendas por vendedor,
 * Prisma real, PostgreSQL real. Os números conferidos contra os registros gravados (hoje = 21/12/2026):
 *  - a venda é a receita pela competência (a mesma da DRE): a receita avulsa com retenção vale o bruto da nota; o
 *    parcelado conta uma vez; a cancelada, a da outra empresa e as fora do período ficam de fora;
 *  - o vendedor: o da fatura, o do orçamento, o do contrato (também o contrato da fatura); sem nenhum, "Sem vendedor";
 *  - sem comprar: a última compra em todo o histórico (a futura não conta), o cliente que nunca comprou, o inativo fora,
 *    a faixa "há mais de N dias";
 *  - as páginas e o Exportar (PDF, planilha, CSV); sem a permissão do Contas a receber, 403 e sem-permissão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/vendas-relatorios-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_vendas_rel_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Vendas por cliente e por vendedor (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
  const receber = (p: Record<string, unknown> & { cliente: string; valor: number; comp: string }) => {
    n += 1;
    const { cliente, comp, ...resto } = p;
    return prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: cliente, numero: `CR-${n}`, descricao: `Venda ${n}`, status: "A_RECEBER",
      dataVencimento: dia(comp), dataCompetencia: dia(comp), ...resto,
    } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e1", nome: "Bruno Vendas", email: "bruno@x.com", senha: "x", role: "OPERADOR" },
      { id: "uC", empresaId: "e1", nome: "Carla Lima", email: "carla@x.com", senha: "x", role: "OPERADOR" },
      { id: "uZ", empresaId: "e2", nome: "Zé", email: "ze@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Hotel Fictício", cpfCnpj: "22.222.222/0001-22" },
      { id: "c3", empresaId: "e1", nome: "Condomínio Exemplo", cpfCnpj: "44.444.444/0001-44" },
      { id: "c4", empresaId: "e1", nome: "Loja Nova", cpfCnpj: "55.555.555/0001-55" },
      { id: "c5", empresaId: "e1", nome: "Antigo Inativo", cpfCnpj: "66.666.666/0001-66", ativo: false },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c3", numero: "101", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-01"), vendedorId: "uA" } });
    await prisma.medicao.createMany({ data: [
      { id: "m1", empresaId: "e1", clienteId: "c1", numero: "FAT-1", tokenPublico: "tok-m1", vendedorId: "uB" },
      { id: "m2", empresaId: "e1", clienteId: "c3", contratoId: "k1", numero: "FAT-2", tokenPublico: "tok-m2" },
    ] });
    await prisma.orcamento.create({ data: {
      id: "o1", empresaId: "e1", codigo: "ORC-001", tokenPublico: "tok-o1", nome: "Proposta", clienteId: "c2", criadoPorId: "uA", vendedorId: "uC",
      status: "APROVADO", totalGeral: 1500,
    } });

    // Indústria: a receita avulsa com 5% de ISS retido (a conta 1.900, a nota 2.000) e a fatura do Bruno
    await receber({ cliente: "c1", valor: 1900, comp: "2026-03-10", valorBruto: 2000, valorRetencoes: 100, retIssAliquota: 5 });
    await receber({ cliente: "c1", valor: 3000, comp: "2026-06-15", medicaoId: "m1", status: "RECEBIDO", valorRecebido: 3000 });
    await receber({ cliente: "c1", valor: 800, comp: "2025-12-15", status: "RECEBIDO", valorRecebido: 800 }); // ano passado
    await receber({ cliente: "c1", valor: 9999, comp: "2026-05-01", status: "CANCELADO" });
    // Hotel: a venda do orçamento da Carla; o parcelado (1.200 em 2 x 600) conta uma vez; a venda de 2027
    await receber({ cliente: "c2", valor: 1500, comp: "2026-09-01", orcamentoId: "o1" });
    const lanc = await receber({ cliente: "c2", valor: 1200, comp: "2026-10-10", status: "PARCELADO" });
    await receber({ cliente: "c2", valor: 600, comp: "2026-10-10", lancamentoId: lanc.id });
    await receber({ cliente: "c2", valor: 600, comp: "2026-11-10", lancamentoId: lanc.id });
    await receber({ cliente: "c2", valor: 700, comp: "2027-01-10" });
    // Condomínio: a mensalidade do contrato da Ana; a fatura do contrato (sem vendedor na fatura) é da Ana também
    await receber({ cliente: "c3", valor: 1000, comp: "2026-11-01", contratoId: "k1" });
    await receber({ cliente: "c3", valor: 500, comp: "2026-12-01", medicaoId: "m2" });
    // A outra empresa
    await prisma.contaReceber.create({ data: { empresaId: "e2", clienteId: "c9", numero: "X-1", descricao: "Outra", valor: 5555, status: "A_RECEBER", dataCompetencia: dia("2026-06-01"), dataVencimento: dia("2026-06-01") } });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("os maiores clientes do ano: o bruto da nota, o parcelado uma vez, a parte e a parte acumulada", async () => {
    const { vendasClientesDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await vendasClientesDaEmpresa("e1", {}, AGORA);
    expect(r.periodo.rotulo).toContain("2026");
    expect(r.maiores!.linhas.map((l) => [l.nome, l.vendas, l.valor, l.ticket, l.percentual, l.acumulado, l.ultima])).toEqual([
      ["Indústria Exemplo", 2, 5000, 2500, 54.3, 54.3, "2026-06-15"],
      ["Hotel Fictício", 2, 2700, 1350, 29.3, 83.7, "2026-10-10"],
      ["Condomínio Exemplo", 2, 1500, 750, 16.3, 100, "2026-12-01"],
    ]);
    expect(r.maiores!.total).toEqual({ vendas: 6, valor: 9200, clientes: 3, ticket: 1533.33 });
    // O mês de junho: só a fatura do Bruno
    const junho = await vendasClientesDaEmpresa("e1", { mes: "2026-06" }, AGORA);
    expect(junho.maiores!.linhas.map((l) => [l.nome, l.valor])).toEqual([["Indústria Exemplo", 3000]]);
    // Todo o período: entram 2025 e 2027
    const todos = await vendasClientesDaEmpresa("e1", { periodo: "todos" }, AGORA);
    expect(todos.maiores!.total.valor).toBe(10700);
  });

  it("sem comprar: a última compra no histórico, quem nunca comprou no fim, o inativo fora, a faixa", async () => {
    const { vendasClientesDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await vendasClientesDaEmpresa("e1", { visao: "sem-comprar" }, AGORA);
    expect(r.semComprar!.linhas.map((l) => [l.nome, l.ultima, l.dias, l.vendas, l.valor])).toEqual([
      ["Indústria Exemplo", "2026-06-15", 189, 3, 5800],
      ["Hotel Fictício", "2026-10-10", 72, 2, 2700],
      ["Condomínio Exemplo", "2026-12-01", 20, 2, 1500],
      ["Loja Nova", null, null, 0, 0],
    ]);
    expect(r.semComprar!.resumo).toEqual({ ativos: 4, nunca: 1, mais90: 1, ate30: 1 });
    const mais90 = await vendasClientesDaEmpresa("e1", { visao: "sem-comprar", sem: "90" }, AGORA);
    expect(mais90.minimo).toBe(90);
    expect(mais90.semComprar!.linhas.map((l) => l.nome)).toEqual(["Indústria Exemplo", "Loja Nova"]);
  });

  it("por vendedor: a fatura, o orçamento, o contrato e o contrato da fatura; Sem vendedor no fim", async () => {
    const { vendasVendedoresDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await vendasVendedoresDaEmpresa("e1", {}, AGORA);
    expect(r.linhas.map((l) => [l.nome, l.vendas, l.clientes, l.valor, l.ticket, l.percentual])).toEqual([
      ["Bruno Vendas", 1, 1, 3000, 3000, 32.6],
      ["Ana Souza", 2, 1, 1500, 750, 16.3],
      ["Carla Lima", 1, 1, 1500, 1500, 16.3],
      ["Sem vendedor", 2, 2, 3200, 1600, 34.8],
    ]);
    expect(r.total).toEqual({ vendas: 6, valor: 9200, clientes: 3, ticket: 1533.33 });
  });

  it("as páginas e o Exportar: PDF, planilha e CSV; sem o Contas a receber, 403 e sem-permissão", async () => {
    entrar();
    const { default: PaginaClientes } = await import("@/app/(dashboard)/financeiro/relatorios/vendas-clientes/page");
    const { default: PaginaVendedores } = await import("@/app/(dashboard)/financeiro/relatorios/vendas-vendedores/page");
    const h = renderToStaticMarkup(await PaginaClientes({ searchParams: Promise.resolve({ de: "2026-01-01", ate: "2026-12-31" }) }));
    expect(h).toContain("data-relatorio-vendas-clientes=\"maiores\"");
    expect(h).toContain("Indústria Exemplo");
    expect(h).not.toContain("Cliente da outra");
    expect(renderToStaticMarkup(await PaginaClientes({ searchParams: Promise.resolve({ visao: "sem-comprar" }) }))).toContain("Nunca comprou");
    expect(renderToStaticMarkup(await PaginaVendedores({ searchParams: Promise.resolve({ de: "2026-01-01", ate: "2026-12-31" }) }))).toContain("Bruno Vendas");

    const { GET: getClientes } = await import("@/app/api/financeiro/relatorios/vendas-clientes/route");
    const { GET: getVendedores } = await import("@/app/api/financeiro/relatorios/vendas-vendedores/route");
    const req = (rota: string, q: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/${rota}?${q}`);

    const csv = await getClientes(req("vendas-clientes", "formato=csv&de=2026-01-01&ate=2026-12-31"));
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-disposition")).toContain("vendas-por-cliente-2026.csv");
    const texto = await csv.text();
    expect(texto).toContain("Indústria Exemplo");
    expect(texto).toMatch(/5\.?000,00/);
    expect(texto).not.toContain("Cliente da outra");
    const sem = await getClientes(req("vendas-clientes", "formato=csv&visao=sem-comprar&sem=90"));
    expect(sem.headers.get("content-disposition")).toContain("clientes-sem-comprar-90-dias.csv");
    expect(await sem.text()).toContain("Nunca comprou");
    const csvV = await getVendedores(req("vendas-vendedores", "formato=csv&mes=2026-06"));
    expect(csvV.headers.get("content-disposition")).toContain("vendas-por-vendedor-2026-06.csv");
    expect(await csvV.text()).toContain("Bruno Vendas");
    for (const f of ["pdf", "xlsx"]) {
      expect((await getClientes(req("vendas-clientes", `formato=${f}`))).status).toBe(200);
      expect((await getClientes(req("vendas-clientes", `formato=${f}&visao=sem-comprar`))).status).toBe(200);
      expect((await getVendedores(req("vendas-vendedores", `formato=${f}`))).status).toBe(200);
    }

    // Só o Contas a pagar: as duas fecham
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await getClientes(req("vendas-clientes", "formato=csv"))).status).toBe(403);
    expect((await getVendedores(req("vendas-vendedores", "formato=csv"))).status).toBe(403);
    await expect(PaginaClientes({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    await expect(PaginaVendedores({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    sessao.atual = null;
    expect((await getVendedores(req("vendas-vendedores", "formato=csv"))).status).toBe(401);
    entrar();
  });
});
