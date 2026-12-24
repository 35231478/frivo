/**
 * R6 (teste de campo 05/12), no fluxo diário do F4 (docs/fluxo-extrato/proposta.md, Parte 4.1), em PostgreSQL real
 * (schema descartável), página de verdade. A aba Previsto saiu; o a pagar continua no previsto:
 *  - conta a pagar em aberto entra no dia do vencimento (dia de Brasília: dia gravado e instante na virada do mês,
 *    NF-e ao meio-dia UTC), pelo que falta pagar; de hoje em diante (a vencida em aberto fica fora do saldo, como no
 *    extrato); cancelada e paga fora;
 *  - a paga em parte: o pago no dia do pagamento, o que falta no vencimento (se ainda não venceu);
 *  - só a empresa da sessão. A permissão é a do Fluxo de caixa, como no extrato (pergunta 6).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r6-fluxo-previsto-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r6_fluxo_previsto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Agora": 10/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-10T15:00:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`); // dia civil
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const sp = (t: string) => t.replace(/ /g, " ");

describe.skipIf(!URL_PG)("R6: Previsto com o a pagar (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Polar Distribuidora", documento: "33444555000166" } });

    const cr = (id: string, valor: number, status: string, venc: string, valorRecebido = 0) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, valorRecebido, status, dataVencimento: dia(venc) } });
    const cp = (id: string, empresaId: string, valorTotal: number, status: string, dataVencimento: Date, dados: Record<string, unknown> = {}) =>
      prisma.contaPagar.create({ data: { id, empresaId, numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: `Despesa ${id}`, valorTotal, saldoRestante: valorTotal, status, dataVencimento, ...dados } });

    // a receber (e1): 1.000 em aberto + 300 atrasado (400 com 100 já recebido)
    await cr("r1", 1000, "A_RECEBER", "2026-12-20");
    await cr("r2", 400, "ATRASADO", "2026-12-03", 100);

    // a pagar (e1)
    await cp("a1", "e1", 300, "PENDENTE", dia("2026-12-01"));                       // 01/12, dia gravado: dezembro
    await cp("a2", "e1", 600, "PENDENTE", dia("2026-12-05"));                       // paga em parte (abaixo)
    await cp("a3", "e1", 900, "CANCELADO", dia("2026-12-10"));                      // cancelada: fora
    await cp("a4", "e1", 120, "PAGO_TOTAL", dia("2026-12-12"), { valorPago: 120, saldoRestante: 0 }); // paga: fora
    await cp("a5", "e1", 250, "VENCIDO", dia("2026-11-20"));                        // vencida de novembro: fica em novembro
    await cp("a6", "e1", 80, "PENDENTE", new Date("2027-01-01T02:00:00.000Z"));     // 31/12 às 23h em Brasília: dezembro
    await cp("a7", "e1", 70, "PENDENTE", dia("2027-01-01"));                        // 01/01, dia gravado: janeiro
    await cp("a8", "e1", 50, "PENDENTE", new Date("2026-12-01T02:00:00.000Z"));     // 30/11 às 23h em Brasília: novembro
    await cp("a9", "e1", 45.5, "PENDENTE", new Date("2026-12-15T12:00:00.000Z"), { fornecedorId: "f1" }); // NF-e, fornecedor ligado
    // e2: não pode aparecer na e1
    await cp("b1", "e2", 3333, "PENDENTE", dia("2026-12-10"));

    // a2 paga em parte pelo caminho de sempre: o pagamento e o recálculo do saldo
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "a2", valor: 200, dataPagamento: dia("2026-12-04") } });
    const { recalcularContaPagar } = await import("@/lib/financeiro-server");
    await recalcularContaPagar("a2");
    entrar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const pagina = async (q: Record<string, string>) => {
    const { default: Fluxo } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");
    return sp(renderToStaticMarkup(await Fluxo({ searchParams: Promise.resolve(q) })));
  };
  const fluxo = async (empresaId: string, mes: string) => {
    const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    return fluxoDiarioDaEmpresa(empresaId, { mes }, AGORA);
  };
  const pagamentosPorDia = (f: Awaited<ReturnType<typeof fluxo>>) => f.dias.filter((d) => d.pagamentos).map((d) => [d.dia, d.pagamentos]);

  it("a paga em parte ficou com o saldo do recálculo de sempre", async () => {
    const a2 = await prisma.contaPagar.findUnique({ where: { id: "a2" } });
    expect([a2.status, Number(a2.valorPago), Number(a2.saldoRestante)]).toEqual(["PAGO_PARCIAL", 200, 400]);
  });

  it("dezembro: o pago no dia do pagamento; o que falta no vencimento, de hoje em diante; vencida, cancelada e paga fora", async () => {
    const dez = await fluxo("e1", "2026-12");
    // 04/12: o pagamento de 200 da a2; 15/12: a NF-e (meio-dia UTC); 31/12: o instante das 23h de 31/12 em Brasília.
    // A a1 (01/12) e o resto da a2 (05/12) já venceram e estão em aberto: fora do saldo, como no extrato
    expect(pagamentosPorDia(dez)).toEqual([["2026-12-04", 200], ["2026-12-15", 45.5], ["2026-12-31", 80]]);
    expect(dez.totais.pagamentos).toBe(325.5);
    // o a receber em aberto (20/12) entra; o atrasado (03/12) não
    expect(dez.dias.filter((d) => d.recebimentos).map((d) => [d.dia, d.recebimentos])).toEqual([["2026-12-20", 1000]]);
    // a virada do mês: a do dia 01/01 é de janeiro
    const jan = await fluxo("e1", "2027-01");
    expect(pagamentosPorDia(jan)).toEqual([["2027-01-01", 70]]);
  });

  it("a página mostra os números da regra; nada da outra empresa", async () => {
    entrar();
    const h = await pagina({ mes: "2026-12" });
    expect(h).toMatch(/data-dia-fluxo="2026-12-15"[\s\S]*?data-coluna="pagamentos">-45,50</);
    expect(h).toMatch(/data-total="pagamentos">-R\$ 325,50</);
    expect(h).not.toContain("3.333,00");
  });

  it("multiempresa: a outra empresa vê só o a pagar dela (o de hoje entra)", async () => {
    entrar(permissoesTotais(), "e2");
    const e2 = await fluxo("e2", "2026-12");
    expect(pagamentosPorDia(e2)).toEqual([["2026-12-10", 3333]]);
    const h = await pagina({ mes: "2026-12" });
    expect(h).not.toContain("Polar Distribuidora");
    expect(h).toMatch(/data-total="pagamentos">-R\$ 3\.333,00</);
    entrar();
  });

  it("a permissão é a do Fluxo de caixa", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    await expect(pagina({ mes: "2026-12" })).rejects.toThrow("redirect /sem-permissao");
    entrar(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
    expect(await pagina({ mes: "2026-12" })).toMatch(/data-total="pagamentos">-R\$ 325,50</);
    entrar();
  });
});
