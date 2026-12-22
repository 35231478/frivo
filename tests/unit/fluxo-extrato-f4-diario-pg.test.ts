/**
 * Fluxo e extrato, F4 (docs/fluxo-extrato/proposta.md, Parte 4.1), PostgreSQL real: o fluxo de caixa diário.
 *  - o servidor soma por dia o extrato do mês, só da empresa: recebimento, pagamento, transferência, a receber e a
 *    pagar em aberto (de hoje em diante); a vencida em aberto fica fora; o saldo final bate com o saldo das contas hoje;
 *  - com uma conta, só o lado dela; os links antigos abrem o mesmo mês;
 *  - a tela, o Exportar (planilha) e o PDF mostram os mesmos números; a outra empresa não aparece; sem a permissão do
 *    Fluxo de caixa, nada.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f4-diario-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f4_diario_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** 10/12/2026, meio-dia em Brasília */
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

describe.skipIf(!URL_PG)("F4: o fluxo de caixa diário (PostgreSQL real)", () => {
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
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2026-11-30") },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 9000, saldoInicialEm: dia("2026-11-30") },
    ] });
    const cr = (id: string, empresaId: string, clienteId: string, valor: number, status: string, venc: string, valorRecebido = 0, contaBancariaId: string | null = null) =>
      prisma.contaReceber.create({ data: { id, empresaId, clienteId, numero: `CR-${id}`, descricao: `Conta ${id}`, valor, valorRecebido, status, dataVencimento: dia(venc), contaBancariaId } });
    await cr("r1", "e1", "c1", 300, "RECEBIDO", "2026-12-02", 300, "inter");
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "r1", valor: 300, data: dia("2026-12-02"), contaBancariaId: "inter" } });
    await cr("r2", "e1", "c1", 400, "ATRASADO", "2026-12-05", 0, "inter"); // vencida em aberto: fora
    await cr("r3", "e1", "c1", 900, "A_RECEBER", "2026-12-20", 0, "inter"); // previsto
    await cr("x1", "e2", "c2", 7777, "A_RECEBER", "2026-12-20", 0, "outra");
    await prisma.contaPagar.create({ data: { id: "p1", empresaId: "e1", numero: "CP-p1", fornecedor: "Polar", descricao: "Gás", valorTotal: 250, saldoRestante: 250, status: "PENDENTE", dataVencimento: dia("2026-12-15") } });
    await prisma.transferenciaConta.create({ data: { empresaId: "e1", contaOrigemId: "inter", contaDestinoId: "itau", data: dia("2026-12-09"), valor: 200, descricao: "Reforço" } });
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

  it("o servidor: o realizado até hoje, o previsto depois, a vencida fora; o saldo de hoje é o das contas", async () => {
    const f = await fc.fluxoDiarioDaEmpresa("e1", { mes: "2026-12" }, AGORA);
    const com = (k: "recebimentos" | "pagamentos" | "transferenciasEntrada" | "transferenciasSaida") => f.dias.filter((d) => d[k]).map((d) => [d.dia, d[k]]);
    expect(com("recebimentos")).toEqual([["2026-12-02", 300], ["2026-12-20", 900]]);
    expect(com("pagamentos")).toEqual([["2026-12-15", 250]]);
    expect(com("transferenciasEntrada")).toEqual([["2026-12-09", 200]]);
    expect(com("transferenciasSaida")).toEqual([["2026-12-09", 200]]);
    expect(f.saldoAnterior).toBe(1500);
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    expect(f.dias.find((d) => d.ehHoje)!.saldoFinal).toBe((await saldosDaEmpresa("e1", AGORA)).total);
    expect(f.saldoFinal).toBe(1500 + 300 + 900 - 250);
  });

  it("com uma conta, só o lado dela; os links antigos abrem o mesmo mês", async () => {
    const itau = await fc.fluxoDiarioDaEmpresa("e1", { mes: "2026-12", contas: "itau" }, AGORA);
    expect(itau.totais).toEqual({ recebimentos: 0, pagamentos: 0, transferenciasEntrada: 200, transferenciasSaida: 0 });
    expect([itau.saldoAnterior, itau.saldoFinal]).toEqual([500, 700]);
    const antigo = await fc.fluxoDiarioDaEmpresa("e1", { mes: "12", ano: "2026", aba: "realizado" }, AGORA);
    expect([antigo.mes, antigo.saldoFinal]).toEqual(["2026-12", 2450]);
  });

  it("a tela, a planilha e o PDF: os mesmos números; nada da outra empresa", async () => {
    entrar();
    const h = await pagina({ mes: "2026-12" });
    expect(h).toMatch(/data-total="recebimentos">R\$ 1\.200,00</);
    expect(h).toMatch(/data-saldo-final="true">R\$ 2\.450,00</);
    expect(h).not.toContain("7.777");
    expect(h).not.toContain("Conta da outra");

    const { GET } = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    const res = await GET(new NextRequest("http://x/api/financeiro/fluxo-caixa/exportar?mes=2026-12"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("fluxo-de-caixa-2026-12.csv");
    const csv = await res.text();
    expect(csv).toContain('"Data";"Recebimentos";"Pagamentos";"Transferências (entrada)";"Transferências (saída)";"Saldo final"');
    expect(csv).toContain('"09/12/2026";"0,00";"0,00";"200,00";"-200,00";"1800,00"');
    expect(csv).toContain('"Total";"1200,00";"-250,00";"200,00";"-200,00";"2450,00"');
    expect(csv).not.toContain("7777");

    const { default: Imprimir } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/imprimir/page");
    const pdf = sp(renderToStaticMarkup(await Imprimir({ searchParams: Promise.resolve({ mes: "2026-12" }) })));
    expect(pdf).toContain("Clima Total");
    expect(pdf).toContain("Conta: <strong class=\"text-ink\">Todas</strong>");
    expect(pdf).toContain("R$ 2.450,00");
  });

  it("multiempresa: a outra empresa vê só o dela", async () => {
    entrar(permissoesTotais(), "e2");
    const f = await fc.fluxoDiarioDaEmpresa("e2", { mes: "2026-12" }, AGORA);
    expect([f.saldoAnterior, f.totais.recebimentos, f.totais.pagamentos, f.totais.transferenciasEntrada]).toEqual([9000, 7777, 0, 0]);
    const h = await pagina({ mes: "2026-12" });
    expect(h).not.toContain("Inter PJ");
    expect(h).not.toContain("Hospital");
    entrar();
  });

  it("sem a permissão do Fluxo de caixa: a tela, o PDF e a planilha recusam", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await expect(pagina({ mes: "2026-12" })).rejects.toThrow("redirect /sem-permissao");
    const { default: Imprimir } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/imprimir/page");
    await expect(Imprimir({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    const { GET } = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    expect((await GET(new NextRequest("http://x/api/financeiro/fluxo-caixa/exportar"))).status).toBe(403);
    entrar();
  });
});
