/**
 * Frente E, itens 5 e 13 — Análise por centros de custo e Gráfico de receitas e despesas por categoria, Prisma real,
 * PostgreSQL real. Os números conferidos contra os registros gravados:
 *  - centros: as receitas, as despesas, o saldo e a margem de cada centro em março e abril, com o rateio; o inativo
 *    entra; sem centro vai para "Sem centro de custo"; cancelada e outra empresa ficam fora; o saldo de cada centro é
 *    o resultado líquido da DRE por centro de custo do mesmo período; o filtro de centro; o ano sem período;
 *  - categorias: o realizado do extrato mês a mês por categoria; o total de cada categoria é o da Análise por
 *    categorias (realizado e previsto);
 *  - a página e o Exportar (PDF, planilha, CSV) com a permissão do Fluxo de caixa; sem ela, 403 e sem-permissão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/centros-categorias-pg
 */
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_centros_cat_${process.pid}`;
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
const MAR_ABR = { de: "2026-03-01", ate: "2026-04-30" };

describe.skipIf(!URL_PG)("Análise por centros de custo e gráfico por categoria (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);

  async function receber(p: { valor: number; categoriaId?: string; centroCustoId?: string | null; dia: string; empresaId?: string }) {
    n += 1;
    return prisma.contaReceber.create({ data: {
      empresaId: p.empresaId ?? "e1", clienteId: p.empresaId === "e2" ? "c9" : "c1", numero: `CR-${n}`, descricao: `Receita ${n}`, valor: p.valor,
      status: "A_RECEBER", categoriaId: p.categoriaId ?? "catServ", centroCustoId: p.centroCustoId ?? null,
      dataCompetencia: dia(p.dia), dataVencimento: dia(p.dia),
    } });
  }
  async function pagar(p: { valor: number; categoriaId: string; centroCustoId?: string | null; dia: string; status?: string }) {
    n += 1;
    return prisma.contaPagar.create({ data: {
      empresaId: "e1", numero: `CP-${n}`, fornecedor: "Distribuidora Fictícia", descricao: `Despesa ${n}`,
      valorTotal: p.valor, saldoRestante: p.valor, status: p.status ?? "PENDENTE", categoriaId: p.categoriaId, centroCustoId: p.centroCustoId ?? null,
      dataCompetencia: dia(p.dia), dataVencimento: dia(p.dia),
    } });
  }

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
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g402", empresaId: "e1", nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
      { id: "g404", empresaId: "e1", nome: "Despesas administrativas", tipo: "DESPESA", grupo: true, codigo: "4.04" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catServ", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" },
      { id: "catInst", empresaId: "e1", nome: "Instalação", tipo: "RECEITA", grupoId: "g301" },
      { id: "catMat", empresaId: "e1", nome: "Materiais aplicados", tipo: "DESPESA", grupoId: "g402" },
      { id: "catMO", empresaId: "e1", nome: "Mão de obra terceirizada", tipo: "DESPESA", grupoId: "g402" },
      { id: "catAdm", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA", grupoId: "g404" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "ccA", empresaId: "e1", nome: "Obra Alfa" },
      { id: "ccB", empresaId: "e1", nome: "Obra Beta" },
      { id: "ccC", empresaId: "e1", nome: "Obra Gama", ativo: false },
      { id: "ccVazio", empresaId: "e1", nome: "Obra sem movimento" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "itau", empresaId: "e1", nome: "Banco Exemplo", saldoInicial: 0, saldoInicialEm: dia("2026-01-01") } });

    const r1 = await receber({ valor: 10000, centroCustoId: "ccA", dia: "2026-03-10" });
    const r2 = await receber({ valor: 6000, centroCustoId: "ccB", dia: "2026-03-11", categoriaId: "catInst" });
    await receber({ valor: 1000, dia: "2026-03-12" }); // sem centro
    await receber({ valor: 4000, centroCustoId: "ccA", dia: "2026-04-08" });
    // Com rateio: Manutenção 1.800 (Alfa 1.200, Beta 600), Instalação 1.200 (Beta)
    const cr = await receber({ valor: 3000, centroCustoId: "ccA", dia: "2026-03-20" });
    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    await gravarRateio(prisma, { empresaId: "e1", contaId: cr.id, linhas: normalizarRateio([
      { categoriaId: "catServ", valor: 1800, percentual: 0, centros: [{ centroCustoId: "ccA", valor: 1200, percentual: 0 }, { centroCustoId: "ccB", valor: 600, percentual: 0 }] },
      { categoriaId: "catInst", valor: 1200, percentual: 0, centros: [{ centroCustoId: "ccB", valor: 1200, percentual: 0 }] },
    ], 3000) });
    const p1 = await pagar({ valor: 4000, categoriaId: "catMat", centroCustoId: "ccA", dia: "2026-03-15" });
    await pagar({ valor: 1000, categoriaId: "catMO", centroCustoId: "ccB", dia: "2026-04-10" });
    await pagar({ valor: 500, categoriaId: "catAdm", dia: "2026-03-25" }); // sem centro
    await pagar({ valor: 700, categoriaId: "catMat", centroCustoId: "ccC", dia: "2026-04-20" }); // centro inativo
    // Fora: cancelada e outra empresa
    await pagar({ valor: 9999, categoriaId: "catMat", centroCustoId: "ccA", dia: "2026-03-15", status: "CANCELADO" });
    await receber({ valor: 5555, empresaId: "e2", dia: "2026-03-10", categoriaId: undefined as any });

    // O realizado (extrato): 10.000 recebidos em 15/03, 6.000 em 05/04; 4.000 pagos em 20/03
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: r1.id, origem: "MANUAL", valor: 10000, data: dia("2026-03-15"), contaBancariaId: "itau", formaPagamento: "PIX" } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: r2.id, origem: "MANUAL", valor: 6000, data: dia("2026-04-05"), contaBancariaId: "itau", formaPagamento: "PIX" } });
    await prisma.contaReceber.updateMany({ where: { id: { in: [r1.id, r2.id] } }, data: { status: "RECEBIDO" } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: p1.id, valor: 4000, dataPagamento: dia("2026-03-20"), contaBancariaId: "itau", formaPagamento: "PIX" } });
    await prisma.contaPagar.update({ where: { id: p1.id }, data: { status: "PAGO_TOTAL", saldoRestante: 0 } });
    entrar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("centros: receitas, despesas, saldo e margem de cada um, com o rateio; o saldo mês a mês", async () => {
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const a = await analiseCentrosDaEmpresa("e1", MAR_ABR, AGORA);
    expect(a.linhas.map((l) => [l.nome, l.ativo, l.receitas, l.despesas, l.saldo, l.margem, l.saldoMes])).toEqual([
      ["Obra Alfa", true, 15200, 4000, 11200, 73.7, [7200, 4000]],
      ["Obra Beta", true, 7800, 1000, 6800, 87.2, [7800, -1000]],
      ["Obra Gama", false, 0, 700, -700, null, [0, -700]],
      ["Sem centro de custo", true, 1000, 500, 500, 50, [500, 0]],
    ]);
    expect(a.total).toEqual({ receitas: 24000, despesas: 6200, saldo: 17800, margem: 74.2 });
    expect(a.meses.map((m) => [m.rotulo, m.receitas, m.despesas, m.saldo])).toEqual([["mar/2026", 20000, 4500, 15500], ["abr/2026", 4000, 1700, 2300]]);
    expect(a.comRateio).toBe(1);
  });

  it("o saldo de cada centro é o resultado líquido da DRE por centro de custo do mesmo período", async () => {
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const a = await analiseCentrosDaEmpresa("e1", MAR_ABR, AGORA);
    const d = await dreCentrosDaEmpresa("e1", MAR_ABR, AGORA);
    expect(d.colunas.map((c: any) => c.nome)).toEqual(a.linhas.map((l) => l.nome));
    expect(d.resumo.map((r: any) => r.resultadoLiquido)).toEqual([...a.linhas.map((l) => l.saldo), a.total.saldo]);
  });

  it("o filtro de centro; centro de outra empresa vale como todos; sem período, o ano de hoje", async () => {
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const b = await analiseCentrosDaEmpresa("e1", { ...MAR_ABR, centro: "ccB" }, AGORA);
    const pilula = b.filtros.find((f) => f.id === "centro")!;
    expect(pilula.marcados).toEqual(["ccB"]);
    expect(b.linhas.map((l) => l.nome)).toEqual(["Obra Beta"]);
    expect(b.total.saldo).toBe(6800);
    expect(pilula.opcoes).toHaveLength(4);
    expect((await analiseCentrosDaEmpresa("e1", { ...MAR_ABR, centro: "nao-existe" }, AGORA)).linhas).toHaveLength(4);
    const ano = await analiseCentrosDaEmpresa("e1", {}, AGORA);
    expect(ano.periodo.tipo).toBe("ano");
    expect(ano.meses).toHaveLength(12);
    expect(ano.total).toEqual({ receitas: 24000, despesas: 6200, saldo: 17800, margem: 74.2 });
  });

  it("lançamentos por categoria e centro: os mesmos valores da Análise, a conta com rateio em partes, os filtros", async () => {
    const { analiseCentrosDaEmpresa, lancamentosCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const a = await analiseCentrosDaEmpresa("e1", MAR_ABR, AGORA);
    const l = await lancamentosCentrosDaEmpresa("e1", MAR_ABR, { exportar: true }, AGORA);
    expect(l.total).toEqual({ lancamentos: 11, rateados: 3, receitas: 24000, despesas: 6200, saldo: 17800 });
    // A soma de cada centro é o saldo dele na Análise (e na DRE por centro de custo)
    const porCentro = new Map<string, number>();
    for (const g of l.grupos) porCentro.set(g.centro, Math.round(((porCentro.get(g.centro) ?? 0) + g.saldo) * 100) / 100);
    expect([...porCentro.entries()]).toEqual(a.linhas.map((x) => [x.nome, x.saldo]));
    // A conta de 3.000 com rateio: três partes, com o valor inteiro ao lado
    expect(l.linhas.filter((x) => x.rateado).map((x) => [x.centro, x.categoria, x.valor, x.valorConta])).toEqual([
      ["Obra Alfa", "Manutenção", 1200, 3000], ["Obra Beta", "Instalação", 1200, 3000], ["Obra Beta", "Manutenção", 600, 3000],
    ]);
    expect(l.grupos.map((g) => [g.centro, g.categoria, g.lancamentos, g.saldo])).toEqual([
      ["Obra Alfa", "Manutenção", 3, 15200], ["Obra Alfa", "Materiais aplicados", 1, -4000],
      ["Obra Beta", "Instalação", 2, 7200], ["Obra Beta", "Manutenção", 1, 600], ["Obra Beta", "Mão de obra terceirizada", 1, -1000],
      ["Obra Gama", "Materiais aplicados", 1, -700],
      ["Sem centro de custo", "Aluguel", 1, -500], ["Sem centro de custo", "Manutenção", 1, 1000],
    ]);
    expect(l.linhas.every((x) => x.href && x.descricao)).toBe(true);
    // Os filtros: o centro (e "sem"), a categoria dentro dele, o tipo; o centro de outra empresa vale como todos
    const beta = await lancamentosCentrosDaEmpresa("e1", { ...MAR_ABR, centro: "ccB" }, {}, AGORA);
    expect([beta.pilulas.find((f) => f.id === "centro")!.marcados, beta.total.saldo, [...new Set(beta.linhas.map((x) => x.categoria))]]).toEqual([["ccB"], 6800, ["Instalação", "Manutenção", "Mão de obra terceirizada"]]);
    expect((await lancamentosCentrosDaEmpresa("e1", { ...MAR_ABR, centro: "ccB", categoria: "catInst" }, {}, AGORA)).total.receitas).toBe(7200);
    expect((await lancamentosCentrosDaEmpresa("e1", { ...MAR_ABR, centro: "sem" }, {}, AGORA)).total).toMatchObject({ receitas: 1000, despesas: 500 });
    expect((await lancamentosCentrosDaEmpresa("e1", { ...MAR_ABR, tipo: "despesas" }, {}, AGORA)).total).toMatchObject({ lancamentos: 4, receitas: 0, despesas: 6200 });
    expect((await lancamentosCentrosDaEmpresa("e1", { ...MAR_ABR, centro: "nao-existe" }, {}, AGORA)).total.saldo).toBe(17800);
    // A paginação: a página que não existe volta para a última com linhas; o total fica
    const p2 = await lancamentosCentrosDaEmpresa("e1", { ...MAR_ABR, por: "25", pagina: "2" }, {}, AGORA);
    expect([p2.linhas.length, p2.linhasTotal, p2.pagina, p2.porPagina]).toEqual([11, 11, 1, 25]);
  });

  it("categorias: o realizado mês a mês por categoria; o total de cada uma é o da Análise por categorias", async () => {
    const { categoriasMensalDaEmpresa } = await import("@/lib/financeiro/categorias-mensal-server");
    const { analiseCategoriasDaEmpresa } = await import("@/lib/financeiro/analise-categorias-server");
    const r = await categoriasMensalDaEmpresa("e1", MAR_ABR, AGORA);
    expect(r.linhas.map((l) => [l.nome, l.valores, l.total, l.percentual])).toEqual([
      ["Manutenção", [10000, 0], 10000, 62.5], ["Instalação", [0, 6000], 6000, 37.5],
    ]);
    expect(r.meses.map((m) => m.total)).toEqual([10000, 6000]);
    const d = await categoriasMensalDaEmpresa("e1", { ...MAR_ABR, tipo: "despesas" }, AGORA);
    expect(d.linhas.map((l) => [l.nome, l.valores])).toEqual([["Materiais aplicados", [4000, 0]]]);
    for (const base of ["baixa", "vencimento", "competencia"]) {
      const sp = { ...MAR_ABR, base };
      const a = await analiseCategoriasDaEmpresa("e1", sp, AGORA);
      for (const tipo of ["receitas", "despesas"] as const) {
        const c = await categoriasMensalDaEmpresa("e1", { ...sp, tipo }, AGORA);
        const itens = tipo === "receitas" ? a.receitas : a.despesas;
        expect(c.linhas.map((l) => [l.nome, l.total])).toEqual(itens.map((i) => [i.nome, i.valor]));
        expect(c.total).toBe(tipo === "receitas" ? a.totalReceitas : a.totalDespesas);
      }
    }
  });

  it("as páginas e o Exportar: PDF, planilha e CSV; 403 e sem-permissão sem o Fluxo de caixa", async () => {
    // "Este ano" é o ano dos lançamentos do teste (2026): com o relógio real, falharia a partir de janeiro
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    onTestFinished(() => { vi.useRealTimers(); });
    const { default: PaginaCentros } = await import("@/app/(dashboard)/financeiro/relatorios/analise-centros/page");
    const { default: PaginaCat } = await import("@/app/(dashboard)/financeiro/relatorios/categorias-mensal/page");
    const h = renderToStaticMarkup(await PaginaCentros({ searchParams: Promise.resolve(MAR_ABR) }));
    expect(h).toContain("data-grafico-mensal=\"linhas\"");
    expect(h).toContain("Obra Alfa");
    const hc = renderToStaticMarkup(await PaginaCat({ searchParams: Promise.resolve(MAR_ABR) }));
    expect(hc).toContain("data-grafico-mensal=\"empilhadas\"");
    expect(hc).toContain("Manutenção");

    const { GET: getCentros } = await import("@/app/api/financeiro/relatorios/analise-centros/route");
    const { GET: getCat } = await import("@/app/api/financeiro/relatorios/categorias-mensal/route");
    const csv = await getCentros(new NextRequest("http://localhost/api/financeiro/relatorios/analise-centros?formato=csv&de=2026-03-01&ate=2026-04-30"));
    expect(csv.status).toBe(200);
    const texto = await csv.text();
    expect(texto).toContain("Obra Beta");
    expect(texto).toMatch(/11\.?200,00/);
    expect(csv.headers.get("content-disposition")).toContain("centros-de-custo-2026-03-01-a-2026-04-30");
    // A visão dos lançamentos: a página e o Exportar
    const hl = renderToStaticMarkup(await PaginaCentros({ searchParams: Promise.resolve({ ...MAR_ABR, visao: "lancamentos" }) }));
    expect(hl).toContain("data-relatorio-centros-lancamentos");
    expect(hl).toContain("Mão de obra terceirizada");
    const csvL = await getCentros(new NextRequest("http://localhost/api/financeiro/relatorios/analise-centros?formato=csv&visao=lancamentos&de=2026-03-01&ate=2026-04-30&centro=ccB"));
    expect(csvL.headers.get("content-disposition")).toContain("lancamentos-por-centro-de-custo-2026-03-01-a-2026-04-30");
    const tl = await csvL.text();
    expect(tl).toContain("Valor da conta");
    expect(tl).not.toContain("Obra Alfa");
    expect((await getCentros(new NextRequest("http://localhost/api/financeiro/relatorios/analise-centros?formato=pdf&visao=lancamentos"))).status).toBe(200);
    const csvCat = await getCat(new NextRequest("http://localhost/api/financeiro/relatorios/categorias-mensal?formato=csv&periodo=ano&tipo=despesas"));
    expect(await csvCat.text()).toContain("Materiais aplicados");
    expect(csvCat.headers.get("content-disposition")).toContain("despesas-por-categoria-2026");
    for (const f of ["pdf", "xlsx"]) {
      expect((await getCentros(new NextRequest(`http://localhost/api/financeiro/relatorios/analise-centros?formato=${f}`))).status).toBe(200);
      expect((await getCat(new NextRequest(`http://localhost/api/financeiro/relatorios/categorias-mensal?formato=${f}`))).status).toBe(200);
    }
    entrar(montarPermissoes({ financeiro: ["contasReceber"] }));
    expect((await getCentros(new NextRequest("http://localhost/api/financeiro/relatorios/analise-centros?formato=csv"))).status).toBe(403);
    expect((await getCat(new NextRequest("http://localhost/api/financeiro/relatorios/categorias-mensal?formato=csv"))).status).toBe(403);
    await expect(PaginaCentros({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    await expect(PaginaCat({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    entrar();
  });
});
