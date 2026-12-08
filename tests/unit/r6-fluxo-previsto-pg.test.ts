/**
 * R6 (teste de campo 05/12): Fluxo de caixa, aba Previsto com o a pagar, em PostgreSQL real (schema descartável),
 * página de verdade:
 *  - contas a pagar em aberto pelo vencimento, no dia de Brasília (dia gravado e instante na virada do mês, NF-e ao
 *    meio-dia UTC); cancelada e paga fora; a paga em parte pelo saldo (o recálculo de sempre, recalcularContaPagar);
 *  - só a empresa da sessão; o nome do fornecedor é o do cadastro ligado;
 *  - cards A pagar e Saldo previsto; o que foi pago (Realizado) mais o que falta (Previsto) fecha o total da conta;
 *  - sem a permissão de ver contas a pagar, o Previsto de antes.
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
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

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
  const card = (h: string, rotulo: string) => h.match(new RegExp(`data-card-fluxo="${rotulo}"[\\s\\S]*?tabular-nums[^>]*>([^<]+)<`))?.[1]?.trim();
  const linhasPagar = (h: string) => [...h.matchAll(/data-previsto-pagar="([^"]+)" data-valor="([\d.]+)"/g)].map((m) => [m[1], Number(m[2])] as const);

  it("a paga em parte ficou com o saldo do recálculo de sempre", async () => {
    const a2 = await prisma.contaPagar.findUnique({ where: { id: "a2" } });
    expect([a2.status, Number(a2.valorPago), Number(a2.saldoRestante)]).toEqual(["PAGO_PARCIAL", 200, 400]);
  });

  it("a regra do servidor: dezembro pelo vencimento no dia de Brasília, só da empresa, pelo saldo", async () => {
    const { aPagarPrevistoNoPeriodo } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    const dez = await aPagarPrevistoNoPeriodo("e1", lerPeriodo({ mes: "2026-12" }, AGORA));
    expect(dez.contas.map((c) => [c.numero, c.dia, c.valor, c.parcial, c.nome])).toEqual([
      ["CP-a1", "2026-12-01", 300, false, "Refrigeração Polar"],
      ["CP-a2", "2026-12-05", 400, true, "Refrigeração Polar"],
      ["CP-a9", "2026-12-15", 45.5, false, "Polar Distribuidora"],
      ["CP-a6", "2026-12-31", 80, false, "Refrigeração Polar"],
    ]);
    expect(dez.total).toBe(825.5);
    // a virada do mês: o instante das 23h de 30/11 e a vencida de novembro ficam em novembro; o dia 01/01 em janeiro
    const nov = await aPagarPrevistoNoPeriodo("e1", lerPeriodo({ mes: "2026-11" }, AGORA));
    expect(nov.contas.map((c) => [c.numero, c.dia])).toEqual([["CP-a5", "2026-11-20"], ["CP-a8", "2026-11-30"]]);
    const jan = await aPagarPrevistoNoPeriodo("e1", lerPeriodo({ mes: "2027-01" }, AGORA));
    expect(jan.contas.map((c) => c.numero)).toEqual(["CP-a7"]);
    // a outra empresa só vê a dela
    const e2 = await aPagarPrevistoNoPeriodo("e2", lerPeriodo({ mes: "2026-12" }, AGORA));
    expect([e2.contas.map((c) => c.numero), e2.total]).toEqual([["CP-b1"], 3333]);
  });

  it("a página: cards A pagar e Saldo previsto = soma da lista; nada da outra empresa, da cancelada ou da paga", async () => {
    entrar();
    const h = await pagina({ mes: "12", ano: "2026" });
    expect(card(h, "A receber")).toBe("R$ 1.000,00");
    expect(card(h, "Atrasado")).toBe("R$ 300,00");
    expect(card(h, "A pagar")).toBe("R$ 825,50");
    expect(card(h, "Saldo previsto")).toBe("R$ 474,50");
    const lista = linhasPagar(h);
    expect(lista.map((l) => l[0])).toEqual(["a1", "a2", "a9", "a6"]);
    expect(Math.round(lista.reduce((s, l) => s + l[1] * 100, 0)) / 100).toBe(825.5);
    expect(h).toContain('href="/financeiro/contas-pagar/a2"');
    for (const fora of ["a3", "a4", "a5", "a7", "a8", "b1"]) expect(h).not.toContain(`data-previsto-pagar="${fora}"`);
    expect(h).not.toContain("3.333");
  });

  it("o Previsto fecha com o Realizado: o pago (Realizado) mais o que falta (Previsto) é o total da conta", async () => {
    const { realizadoNoPeriodo } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    const r = await realizadoNoPeriodo("e1", lerPeriodo({ mes: "2026-12" }, AGORA));
    const pago = r.movimentos.filter((m) => m.contaId === "a2").reduce((s, m) => s + m.valor, 0);
    const h = await pagina({ mes: "12", ano: "2026" });
    const falta = linhasPagar(h).find((l) => l[0] === "a2")![1];
    expect([pago, falta, pago + falta]).toEqual([200, 400, 600]);
  });

  it("multiempresa: a outra empresa vê só o a pagar dela", async () => {
    entrar(permissoesTotais(), "e2");
    const h = await pagina({ mes: "12", ano: "2026" });
    expect(card(h, "A pagar")).toBe("R$ 3.333,00");
    expect(card(h, "Saldo previsto")).toBe("-R$ 3.333,00");
    expect(h).toMatch(/data-card-fluxo="Saldo previsto"[\s\S]*?text-atrasado-texto/);
    expect(linhasPagar(h).map((l) => l[0])).toEqual(["b1"]);
    expect(h).not.toContain("CP-a1");
    expect(h).not.toContain("Polar Distribuidora");
    entrar();
  });

  it("sem a permissão de ver contas a pagar: o Previsto de antes, sem a pagar e sem saldo", async () => {
    entrar(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
    const h = await pagina({ mes: "12", ano: "2026" });
    expect(card(h, "A receber")).toBe("R$ 1.000,00");
    expect(h).not.toContain('data-card-fluxo="A pagar"');
    expect(h).not.toContain('data-card-fluxo="Saldo previsto"');
    expect(h).not.toContain("data-previsto-pagar");
    entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect(card(await pagina({ mes: "12", ano: "2026" }), "A pagar")).toBe("R$ 825,50");
    entrar();
  });
});
