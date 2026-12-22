/**
 * Fluxo e extrato, F8 (docs/fluxo-extrato/proposta.md, Parte 5), PostgreSQL real: a Visão de competência.
 *  - a receita na competência (sem ela, no vencimento); o lançamento parcelado uma vez só, com o valor cheio;
 *  - a renegociação não soma de novo (vale a cobrança original); a cancelada e a excluída ficam fora;
 *  - a despesa da repetição no mês dela, mesmo vencendo no outro;
 *  - a tela, a planilha e o Imprimir com os mesmos números; a outra empresa não aparece; sem a permissão, nada.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f8-competencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f8_competencia_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/competencia", useSearchParams: () => new URLSearchParams(),
}));
const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const sp = (t: string) => t.replace(/ /g, " ");

describe.skipIf(!URL_PG)("F8: a Visão de competência (PostgreSQL real)", () => {
  let prisma: any;
  let cs: typeof import("@/lib/financeiro/competencia-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    cs = await import("@/lib/financeiro/competencia-server");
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
    const cr = (id: string, empresaId: string, valor: number, status: string, venc: string, extra: Record<string, unknown> = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, status, dataVencimento: dia(venc), ...extra } });
    await cr("r1", "e1", 300, "A_RECEBER", "2026-12-10", { dataCompetencia: dia("2026-11-28") });
    await cr("r2", "e1", 500, "A_RECEBER", "2026-12-15");
    await cr("lp", "e1", 900, "PARCELADO", "2026-12-05", { parcelaTotal: 3 });
    for (const [n, v] of [[1, "2026-12-05"], [2, "2027-01-05"], [3, "2027-02-05"]] as const) {
      await cr(`lp${n}`, "e1", 300, "A_RECEBER", v, { lancamentoId: "lp", parcelaNumero: n, parcelaTotal: 3 });
    }
    await cr("rn", "e1", 420, "A_RECEBER", "2026-12-20");
    await cr("og", "e1", 400, "RENEGOCIADO", "2026-12-02", { renegociadaEmId: "rn" });
    await cr("cx", "e1", 777, "CANCELADO", "2026-12-12");
    await cr("ex", "e1", 666, "A_RECEBER", "2026-12-12", { excluidaEm: dia("2026-12-03") });
    await cr("x1", "e2", 7777, "A_RECEBER", "2026-12-12");

    await prisma.contaPagarRecorrencia.create({ data: {
      id: "rc", empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária", diaVencimento: 5, valor: 250, inicioAno: 2026, inicioMes: 11,
    } });
    const cp = (id: string, valor: number, status: string, venc: string, extra: Record<string, unknown> = {}) =>
      prisma.contaPagar.create({ data: {
        id, empresaId: "e1", numero: `CP-${id}`, fornecedor: "Imobiliária", descricao: `Despesa ${id}`, valorTotal: valor, saldoRestante: valor,
        status, dataVencimento: dia(venc), ...extra,
      } });
    await cp("p1", 250, "PENDENTE", "2026-12-05", { recorrenciaId: "rc", refAno: 2026, refMes: 11 });
    await cp("p2", 250, "PENDENTE", "2027-01-05", { recorrenciaId: "rc", refAno: 2026, refMes: 12 });
    await cp("p3", 100, "PENDENTE", "2026-12-20", { fornecedor: "Energia Sul" });
    await cp("pc", 999, "CANCELADO", "2026-12-20");
    entrar();
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const pagina = async (q: Record<string, string>) => {
    const { default: Competencia } = await import("@/app/(dashboard)/financeiro/competencia/page");
    return sp(renderToStaticMarkup(await Competencia({ searchParams: Promise.resolve(q) })));
  };

  it("dezembro: a competência de cada um; o parcelado uma vez; a renegociação não soma de novo; a repetição no mês dela", async () => {
    const c = await cs.competenciaDaEmpresa("e1", { mes: "2026-12" }, AGORA);
    expect(c.visiveis.map((l) => [l.id, l.dia, l.valor, l.condicao, l.repeticao])).toEqual([
      ["cr-og", "2026-12-02", 400, "1x", false],
      ["cr-lp", "2026-12-05", 900, "3x", false],
      ["cp-p2", "2026-12-05", 250, "1x", true],
      ["cr-r2", "2026-12-15", 500, "1x", false],
      ["cp-p3", "2026-12-20", 100, "1x", false],
    ]);
    expect(c.totais).toEqual({ receitas: { v: 1800, q: 3 }, despesas: { v: -350, q: 2 }, total: { v: 1450, q: 5 } });
  });

  it("novembro: a receita com competência em novembro e a despesa da repetição de novembro, que vence em dezembro", async () => {
    const c = await cs.competenciaDaEmpresa("e1", { mes: "2026-11" }, AGORA);
    expect(c.visiveis.map((l) => [l.id, l.dia])).toEqual([["cp-p1", "2026-11-05"], ["cr-r1", "2026-11-28"]]);
  });

  it("a tela, a planilha e o Imprimir: os mesmos números; nada da outra empresa", async () => {
    const h = await pagina({ mes: "2026-12" });
    expect(h).toContain("Competência");
    expect(h).toMatch(/data-total-periodo="true">R\$ 1\.450,00|data-total-periodo="">R\$ 1\.450,00/);
    expect(h).toContain('data-linha-competencia="cr-lp"');
    expect(h).not.toContain("7.777");
    const { GET } = await import("@/app/api/financeiro/competencia/exportar/route");
    const res = await GET(new NextRequest("http://x/api/financeiro/competencia/exportar?mes=2026-12"));
    expect(res.status).toBe(200);
    const csv = await res.text();
    expect(csv).toContain('"05/12/2026";"Lançamento financeiro";"Conta lp";"Hospital Santa Clara";"";"";"3x";"900,00";"CR-lp";""');
    expect(csv).toContain('"1x (repetição)";"-250,00"');
    expect(csv).not.toContain("7777");
    const { default: Imprimir } = await import("@/app/(dashboard)/financeiro/competencia/imprimir/page");
    const papel = sp(renderToStaticMarkup(await Imprimir({ searchParams: Promise.resolve({ mes: "2026-12" }) })));
    expect(papel).toContain("R$ 1.450,00");
    expect(papel).toContain("1x (repetição)");
  });

  it("multiempresa: a outra empresa vê só o dela", async () => {
    const c = await cs.competenciaDaEmpresa("e2", { mes: "2026-12" }, AGORA);
    expect(c.visiveis.map((l) => l.id)).toEqual(["cr-x1"]);
    entrar(permissoesTotais(), "e2");
    const h = await pagina({ mes: "2026-12" });
    expect(h).not.toContain("Hospital Santa Clara");
    entrar();
  });

  it("sem a permissão do Fluxo de caixa: a tela, o Imprimir e a planilha recusam", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await expect(pagina({})).rejects.toThrow("redirect /sem-permissao");
    const { default: Imprimir } = await import("@/app/(dashboard)/financeiro/competencia/imprimir/page");
    await expect(Imprimir({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    const { GET } = await import("@/app/api/financeiro/competencia/exportar/route");
    expect((await GET(new NextRequest("http://x/api/financeiro/competencia/exportar"))).status).toBe(403);
    entrar();
  });

  it("com o P1 do pagar: a despesa parcelada pela rota real entra uma vez, na competência, com o valor cheio", async () => {
    entrar();
    const { POST } = await import("@/app/api/contas-pagar/route");
    const req = new NextRequest("http://x/api/contas-pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      descricao: "Reforma do galpão", valorTotal: 900, dataVencimento: "2027-04-10", dataCompetencia: "2027-03-15",
      parcelas: [{ vencimento: "2027-04-10", valor: 300 }, { vencimento: "2027-05-10", valor: 300 }, { vencimento: "2027-06-10", valor: 300 }],
    }) });
    const res = await POST(req);
    expect(res.status).toBe(201);
    // Uma parcela cancelada sai da soma
    const ps = await prisma.contaPagar.findMany({ where: { empresaId: "e1", descricao: "Reforma do galpão" }, orderBy: { parcelaNumero: "asc" } });
    expect(ps).toHaveLength(3);
    await prisma.contaPagar.update({ where: { id: ps[2].id }, data: { status: "CANCELADO" } });

    const marco = await cs.competenciaDaEmpresa("e1", { mes: "2027-03" }, AGORA);
    expect(marco.visiveis.map((l) => [l.contaId, l.dia, l.valor, l.condicao, l.numero])).toEqual([
      [ps[0].id, "2027-03-15", 600, "3x", ps[0].numero.replace(/\/1$/, "")],
    ]);
    // As parcelas não aparecem de novo no mês do vencimento delas
    for (const mes of ["2027-04", "2027-05"]) {
      expect((await cs.competenciaDaEmpresa("e1", { mes }, AGORA)).visiveis.filter((l) => l.lista === "pagar")).toEqual([]);
    }
  });
});
