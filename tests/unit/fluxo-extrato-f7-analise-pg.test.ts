/**
 * Fluxo e extrato, F7 (docs/fluxo-extrato/proposta.md, Parte 4.3), PostgreSQL real: a análise por categorias.
 *  - realizado: as receitas e despesas realizadas no período, por categoria (sem transferência nem saldo inicial);
 *  - previsto: as contas pelo vencimento e pelo valor; a cancelada fica fora;
 *  - com uma conta, só a dela; a tela e a planilha com os mesmos números; a outra empresa não aparece; sem a
 *    permissão, nada.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f7-analise-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f7_analise_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/fluxo-caixa/categorias", useSearchParams: () => new URLSearchParams(),
}));
const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const sp = (t: string) => t.replace(/ /g, " ");

describe.skipIf(!URL_PG)("F7: a análise por categorias (PostgreSQL real)", () => {
  let prisma: any;
  let fc: typeof import("@/lib/financeiro/analise-categorias-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    fc = await import("@/lib/financeiro/analise-categorias-server");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Padaria Norte", cpfCnpj: "22333444000192" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "srv", empresaId: "e1", nome: "Serviços" },
      { id: "alu", empresaId: "e1", nome: "Aluguel" },
      { id: "cat2", empresaId: "e2", nome: "Categoria da outra" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2026-11-30") },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
    const cr = (id: string, empresaId: string, valor: number, status: string, venc: string, extra: Record<string, unknown> = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, status, dataVencimento: dia(venc), ...extra } });
    await cr("r1", "e1", 600, "RECEBIDO", "2026-12-02", { valorRecebido: 600, contaBancariaId: "inter", categoriaId: "srv" });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "r1", valor: 600, data: dia("2026-12-03"), contaBancariaId: "inter" } });
    await cr("r2", "e1", 900, "A_RECEBER", "2026-12-20", { contaBancariaId: "itau", categoriaId: "srv" });
    await cr("r3", "e1", 400, "A_RECEBER", "2026-12-22", { contaBancariaId: "inter" });
    await cr("r4", "e1", 999, "CANCELADO", "2026-12-15", { categoriaId: "srv" });
    await cr("x1", "e2", 7777, "RECEBIDO", "2026-12-02", { valorRecebido: 7777, contaBancariaId: "outra", categoriaId: "cat2" });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e2", contaReceberId: "x1", valor: 7777, data: dia("2026-12-03"), contaBancariaId: "outra" } });
    await prisma.contaPagar.create({ data: {
      id: "p1", empresaId: "e1", numero: "CP-p1", fornecedor: "Imobiliária", descricao: "Aluguel", valorTotal: 250, valorPago: 250, saldoRestante: 0,
      status: "PAGO_TOTAL", dataVencimento: dia("2026-12-05"), categoriaId: "alu", contaBancariaId: "inter",
    } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "p1", valor: 250, dataPagamento: dia("2026-12-05"), contaBancariaId: "inter" } });
    await prisma.transferenciaConta.create({ data: { empresaId: "e1", contaOrigemId: "inter", contaDestinoId: "itau", data: dia("2026-12-06"), valor: 300, descricao: "Reforço" } });
    entrar();
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const pagina = async (q: Record<string, string>) => {
    const { default: Analise } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/categorias/page");
    return sp(renderToStaticMarkup(await Analise({ searchParams: Promise.resolve(q) })));
  };

  it("realizado: o que entrou e saiu no período, por categoria, sem transferência", async () => {
    const a = await fc.analiseCategoriasDaEmpresa("e1", { mes: "2026-12" }, AGORA);
    expect(a.receitas.map((i) => [i.nome, i.valor])).toEqual([["Serviços", 600]]);
    expect(a.despesas.map((i) => [i.nome, i.valor])).toEqual([["Aluguel", 250]]);
    expect([a.totalReceitas, a.totalDespesas, a.resultado, a.dias]).toEqual([600, 250, 350, { de: "2026-12-01", ate: "2026-12-31" }]);
  });

  it("previsto: as contas pelo vencimento e pelo valor; a cancelada fica fora; com uma conta, só a dela", async () => {
    const a = await fc.analiseCategoriasDaEmpresa("e1", { mes: "2026-12", lado: "previsto" }, AGORA);
    expect(a.receitas.map((i) => [i.nome, i.valor, i.percentual])).toEqual([["Serviços", 1500, 78.9], ["Sem categoria", 400, 21.1]]);
    expect(a.despesas.map((i) => [i.nome, i.valor])).toEqual([["Aluguel", 250]]);
    const itau = await fc.analiseCategoriasDaEmpresa("e1", { mes: "2026-12", lado: "previsto", contas: "itau" }, AGORA);
    expect([itau.totalReceitas, itau.totalDespesas]).toEqual([900, 0]);
  });

  it("a tela e a planilha: os mesmos números; a categoria abre o extrato; nada da outra empresa", async () => {
    const h = await pagina({ mes: "2026-12" });
    expect(h).toContain("Análise por categorias");
    expect(h).toMatch(/data-numero="resultado">.*R\$ 350,00/);
    expect(h).toContain('href="/financeiro/extrato?de=2026-12-01&amp;ate=2026-12-31&amp;categoria=srv&amp;card=RECEITAS_REALIZADAS"');
    expect(h).not.toContain("7.777");
    expect(h).not.toContain("Categoria da outra");
    const { GET } = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    const res = await GET(new NextRequest("http://x/api/financeiro/fluxo-caixa/exportar?visao=categorias&mes=2026-12"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("analise-por-categorias-2026-12-01-a-2026-12-31.csv");
    const csv = await res.text();
    expect(csv).toContain("Serviços;0,00;0,00;600,00;600,00;100,0;1");
    expect(csv).toContain("Aluguel;0,00;0,00;-250,00;-250,00;100,0;1");
    expect(csv).toContain("Receitas menos despesas;350,00");
    expect(csv).toContain("Total;0,00;0,00;600,00;600,00;100,0;1");
    expect(csv).not.toContain("7777");
  });

  it("multiempresa: a outra empresa vê só o dela", async () => {
    const a = await fc.analiseCategoriasDaEmpresa("e2", { mes: "2026-12" }, AGORA);
    expect(a.receitas.map((i) => [i.nome, i.valor])).toEqual([["Categoria da outra", 7777]]);
    entrar(permissoesTotais(), "e2");
    const h = await pagina({ mes: "2026-12" });
    expect(h).not.toContain("Serviços");
    entrar();
  });

  it("sem a permissão do Fluxo de caixa: a tela e a planilha recusam", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await expect(pagina({})).rejects.toThrow("redirect /sem-permissao");
    const { GET } = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    expect((await GET(new NextRequest("http://x/api/financeiro/fluxo-caixa/exportar?visao=categorias"))).status).toBe(403);
    entrar();
  });
});
