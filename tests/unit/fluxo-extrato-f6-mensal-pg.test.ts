/**
 * Fluxo e extrato, F6 (docs/fluxo-extrato/proposta.md, Parte 4.2), PostgreSQL real: o fluxo de caixa mensal.
 *  - previsto: as contas pela data de vencimento e pelo valor, pagas ou não; a cancelada, a perda e o lançamento
 *    parcelado ficam fora (as parcelas entram);
 *  - realizado: o dinheiro, pela data dele; o saldo realizado de dezembro é o das contas hoje;
 *  - com uma conta, só o dela (o previsto pela conta da receita ou da despesa);
 *  - a tela e a planilha com os mesmos números; a outra empresa não aparece; sem a permissão, nada.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f6-mensal-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f6_mensal_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/fluxo-caixa", useSearchParams: () => new URLSearchParams(),
}));
const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const sp = (t: string) => t.replace(/ /g, " ");

describe.skipIf(!URL_PG)("F6: o fluxo de caixa mensal (PostgreSQL real)", () => {
  let prisma: any;
  let fc: typeof import("@/lib/financeiro/fluxo-caixa-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    fc = await import("@/lib/financeiro/fluxo-caixa-server");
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
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2025-12-31") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2025-12-31") },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 9000, saldoInicialEm: dia("2025-12-31") },
    ] });
    const cr = (id: string, empresaId: string, valor: number, status: string, venc: string, extra: Record<string, unknown> = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, status, dataVencimento: dia(venc), ...extra } });
    await cr("r1", "e1", 300, "RECEBIDO", "2026-01-10", { valorRecebido: 300, contaBancariaId: "inter", categoriaId: "srv" });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "r1", valor: 300, data: dia("2026-01-12"), contaBancariaId: "inter" } });
    await cr("r2", "e1", 900, "A_RECEBER", "2026-12-20", { contaBancariaId: "inter", categoriaId: "srv" });
    await cr("r3", "e1", 500, "CANCELADO", "2026-03-01");
    await cr("r4", "e1", 200, "PERDA", "2026-04-01");
    await cr("lanc", "e1", 1000, "PARCELADO", "2026-05-01");
    await cr("pa1", "e1", 500, "A_RECEBER", "2026-05-01", { lancamentoId: "lanc", parcelaNumero: 1, parcelaTotal: 2 });
    await cr("pa2", "e1", 500, "A_RECEBER", "2026-06-01", { lancamentoId: "lanc", parcelaNumero: 2, parcelaTotal: 2 });
    await cr("x1", "e2", 7777, "A_RECEBER", "2026-12-20", { contaBancariaId: "outra", categoriaId: "cat2" });
    await prisma.contaPagar.create({ data: {
      id: "p1", empresaId: "e1", numero: "CP-p1", fornecedor: "Imobiliária", descricao: "Aluguel", valorTotal: 250, valorPago: 250, saldoRestante: 0,
      status: "PAGO_TOTAL", dataVencimento: dia("2026-02-10"), categoriaId: "alu", contaBancariaId: "itau",
    } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "p1", valor: 250, dataPagamento: dia("2026-02-15"), contaBancariaId: "itau" } });
    await prisma.contaPagar.create({ data: { id: "p2", empresaId: "e1", numero: "CP-p2", fornecedor: "X", descricao: "Cancelada", valorTotal: 999, saldoRestante: 999, status: "CANCELADO", dataVencimento: dia("2026-02-01") } });
    await prisma.transferenciaConta.create({ data: { empresaId: "e1", contaOrigemId: "inter", contaDestinoId: "itau", data: dia("2026-03-09"), valor: 200, descricao: "Reforço" } });
    entrar();
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const pagina = async (q: Record<string, string>) => {
    const { default: Fluxo } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");
    return sp(renderToStaticMarkup(await Fluxo({ searchParams: Promise.resolve(q) })));
  };

  it("previsto pelo vencimento e pelo valor; cancelada, perda e lançamento parcelado fora; realizado pela data do dinheiro", async () => {
    const m = await fc.fluxoMensalDaEmpresa("e1", { visao: "mensal", ano: "2026" }, AGORA);
    const rec = m.meses.map((x) => [x.recebimentos.previsto, x.recebimentos.realizado]);
    expect(rec).toEqual([[300, 300], [0, 0], [0, 0], [0, 0], [500, 0], [500, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [900, 0]]);
    expect(m.meses[1].pagamentos).toEqual({ previsto: 250, realizado: 250 });
    expect(m.total.pagamentos).toEqual({ previsto: 250, realizado: 250 });
    expect([m.meses[2].transferenciasEntrada, m.meses[2].transferenciasSaida]).toEqual([200, 200]);
    expect(m.categoriasRecebimento).toEqual(["Serviços", "Sem categoria"]);
    expect(m.categoriasPagamento).toEqual(["Aluguel"]);
    expect(m.meses[0].recebimentosPorCategoria["Serviços"]).toEqual({ previsto: 300, realizado: 300 });
  });

  it("o saldo: parte do saldo real do fim do ano anterior; o realizado de dezembro é o das contas hoje", async () => {
    const m = await fc.fluxoMensalDaEmpresa("e1", { ano: "2026" }, AGORA);
    expect(m.meses[0].saldoAnterior).toEqual({ previsto: 1500, realizado: 1500 });
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    expect(m.meses[11].saldoFinal.realizado).toBe((await saldosDaEmpresa("e1", AGORA)).total);
    expect(m.meses[11].saldoFinal).toEqual({ previsto: 1500 + 300 + 500 + 500 + 900 - 250, realizado: 1550 });
  });

  it("com uma conta, só a dela (o previsto pela conta da receita ou da despesa)", async () => {
    const m = await fc.fluxoMensalDaEmpresa("e1", { ano: "2026", contas: "itau" }, AGORA);
    expect([m.total.recebimentos, m.total.pagamentos]).toEqual([{ previsto: 0, realizado: 0 }, { previsto: 250, realizado: 250 }]);
    expect([m.total.transferenciasEntrada, m.total.transferenciasSaida]).toEqual([200, 0]);
    expect([m.meses[0].saldoAnterior.realizado, m.meses[11].saldoFinal.realizado]).toEqual([500, 450]);
  });

  it("a tela e a planilha: os mesmos números; o diário tem o par Diário | Mensal", async () => {
    entrar();
    const h = await pagina({ visao: "mensal", ano: "2026" });
    expect(h).toContain("Fluxo de caixa mensal");
    expect(h).toMatch(/data-linha-mensal="recebimentos"/);
    // O valor leva à lista com o mesmo total: o previsto a receber a Contas a receber; o realizado, ao Extrato (#1713)
    expect(h).toMatch(/data-mes="2026-12" data-lado="previsto"><a[^>]*href="\/financeiro\/contas-receber\?[^"]*"[^>]*>900,00</);
    expect(h).toMatch(/data-mes="total" data-lado="realizado"[^>]*><a[^>]*href="\/financeiro\/extrato\?[^"]*"[^>]*>300,00</);
    expect(h).not.toContain("7.777");
    expect(await pagina({ mes: "2026-12" })).toContain('data-visao="mensal"');

    const { GET } = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    const res = await GET(new NextRequest("http://x/api/financeiro/fluxo-caixa/exportar?visao=mensal&ano=2026"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("fluxo-de-caixa-mensal-2026.csv");
    const csv = await res.text();
    expect(csv).toContain("Categoria;jan/2026 Previsto;jan/2026 Realizado");
    expect(csv).toMatch(/Total de recebimentos;300,00;300,00;/);
    expect(csv).toMatch(/  Serviços;300,00;300,00;/);
    expect(csv).toMatch(/Total de pagamentos;0,00;0,00;-250,00;-250,00;/);
    expect(csv).not.toContain("7777");
  });

  it("multiempresa: a outra empresa vê só o dela", async () => {
    const m = await fc.fluxoMensalDaEmpresa("e2", { ano: "2026" }, AGORA);
    expect([m.total.recebimentos.previsto, m.total.pagamentos.previsto, m.categoriasRecebimento]).toEqual([7777, 0, ["Categoria da outra"]]);
    entrar(permissoesTotais(), "e2");
    const h = await pagina({ visao: "mensal", ano: "2026" });
    expect(h).not.toContain("Serviços");
    expect(h).not.toContain("Inter PJ");
    entrar();
  });

  it("sem a permissão do Fluxo de caixa: a tela e a planilha recusam", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await expect(pagina({ visao: "mensal" })).rejects.toThrow("redirect /sem-permissao");
    const { GET } = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    expect((await GET(new NextRequest("http://x/api/financeiro/fluxo-caixa/exportar?visao=mensal"))).status).toBe(403);
    entrar();
  });
});
