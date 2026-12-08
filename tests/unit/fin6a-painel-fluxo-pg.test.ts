/**
 * Varredura do Financeiro, PR 6a: Painel financeiro e Fluxo de caixa, em PostgreSQL real (schema descartável), com as
 * páginas de verdade:
 *  - FIN-10: o "Saldo previsto" é o mesmo nas duas telas (a receber em aberto, atrasado e a faturar, menos o a pagar);
 *  - FIN-11: o saldo não se repete nos "Alertas do dia";
 *  - FIN-12: "Vencem hoje" e "Vencidas sem aviso" abrem a lista já filtrada, e a lista mostra as mesmas contas que o
 *    alerta conta (vencida há mais de 3 dias, sem aviso ao cliente; nada de outra empresa nem excluída);
 *  - FIN-13: "Vencido a receber" e "Vencido a pagar";
 *  - FIN-16: a conta a receber da lista por semana abre a conta;
 *  - FIN-17: o a faturar sem OS não traz "sem previsão de OS: mês corrente".
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fin6a-painel-fluxo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fin6a_${process.pid}`;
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
const sp = (t: string) => t.replace(/[  ]/g, " ");

describe.skipIf(!URL_PG)("PR 6a: Painel financeiro e Fluxo de caixa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/(dashboard)/financeiro/page");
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
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Mercado Norte", cpfCnpj: "11222333000262" },
    ] });

    const cr = (id: string, valor: number, status: string, venc: string, dados: Record<string, unknown> = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, status, dataVencimento: dia(venc), ...dados } });
    // Vencidas sem aviso há mais de 3 dias: entram no alerta e no filtro
    await cr("v1", 500, "ATRASADO", "2026-12-02");
    await cr("v2", 250, "A_RECEBER", "2026-12-05"); // ainda não marcada como atrasada: a lista já a trata como vencida
    // Ficam fora: com aviso, vencida há só 2 dias, excluída, de outra empresa
    await cr("v3", 700, "ATRASADO", "2026-12-03", { notificacaoEnviadaEm: new Date("2026-12-04T13:00:00.000Z") });
    await cr("v4", 90, "ATRASADO", "2026-12-08");
    // Excluída como a rota de exclusão grava (cancelada e marcada)
    await cr("v5", 60, "CANCELADO", "2026-12-01", { excluidaEm: new Date("2026-12-05T13:00:00.000Z"), canceladaEm: new Date("2026-12-05T13:00:00.000Z") });
    await prisma.contaReceber.create({ data: { id: "x1", empresaId: "e2", clienteId: "c2", numero: "CR-x1", descricao: "Outra empresa", valor: 999, status: "ATRASADO", dataVencimento: dia("2026-12-01") } });
    // Vence hoje (a receber) e a receber do mês
    await cr("h1", 1200, "A_RECEBER", "2026-12-10");
    await cr("m1", 3000, "A_RECEBER", "2026-12-20");
    // A pagar: uma vence hoje, outra no mês
    const cp = (id: string, valorTotal: number, venc: string) =>
      prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: `Despesa ${id}`, valorTotal, saldoRestante: valorTotal, status: "PENDENTE", dataVencimento: dia(venc) } });
    await cp("p1", 400, "2026-12-10");
    await cp("p2", 1100, "2026-12-22");
    // Orçamento aprovado sem fatura e sem OS: o a faturar do mês corrente
    await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: "ORC-2026-0001", nome: "Troca de compressor", clienteId: "c1", criadoPorId: "u1", status: "APROVADO", tipo: "COMUM",
      tokenPublico: "tok-fin6a", validadeEm: dia("2026-12-30"), totalGeral: 2800, totalServicos: 2800,
    } });
    entrar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const painel = async () => {
    const { default: Painel } = await import("@/app/(dashboard)/financeiro/page");
    return sp(renderToStaticMarkup(await Painel()));
  };
  const fluxo = async (q: Record<string, string> = {}) => {
    const { default: Fluxo } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");
    return sp(renderToStaticMarkup(await Fluxo({ searchParams: Promise.resolve(q) })));
  };
  const valorPainel = (h: string, titulo: string) => h.match(new RegExp(`data-card-financeiro="${titulo}"[\\s\\S]*?data-valor-card="true">([^<]+)<`))?.[1]?.trim();
  const valorFluxo = (h: string, rotulo: string) => h.match(new RegExp(`data-card-fluxo="${rotulo}"[\\s\\S]*?tabular-nums[^>]*>([^<]+)<`))?.[1]?.trim();

  it("FIN-10: o Saldo previsto é o mesmo no painel e no fluxo de caixa (com o a faturar)", async () => {
    const p = await painel();
    const f = await fluxo();
    // a receber em aberto do mês: 500 + 250 + 700 + 90 + 1.200 + 3.000 = 5.740; a faturar 2.800; a pagar 400 + 1.100
    expect(valorPainel(p, "Saldo previsto")).toBe("R$ 7.040,00");
    expect(valorFluxo(f, "Saldo previsto")).toBe("R$ 7.040,00");
    expect(valorFluxo(f, "A faturar \\(orçamentos aprovados\\)")).toBe("R$ 2.800,00");
  });

  it("FIN-11 e FIN-13: o saldo não se repete nos alertas; Vencido a receber e Vencido a pagar", async () => {
    const p = await painel();
    expect(p).not.toContain("Saldo previsto do mês");
    expect(p).not.toContain("Receber (com a faturar)");
    expect(p).toContain('data-card-financeiro="Vencido a receber"');
    expect(p).toContain('data-card-financeiro="Vencido a pagar"');
    expect(p).not.toContain("Vencido (a receber)");
    expect(p).not.toContain("Contas a pagar vencidas");
  });

  it("FIN-12: os alertas abrem a lista já filtrada", async () => {
    const p = await painel();
    const hoje = p.match(/data-alerta="vencem-hoje"[\s\S]*?<\/p><\/div><\/div>/)![0];
    expect(hoje).toContain("2 contas");
    expect(hoje).toContain('href="/financeiro/contas-receber?card=VENCE_HOJE">1 a receber</a>');
    expect(hoje).toContain('href="/financeiro/contas-pagar?card=VENCE_HOJE">1 a pagar</a>');
    const semAviso = p.match(/<a [^>]*data-alerta="sem-aviso"[^>]*>[\s\S]*?<\/a>/)![0];
    expect(semAviso).toContain('href="/financeiro/contas-receber?aviso=pendente&amp;periodo=todos"');
    expect(semAviso).toContain("2 contas");
    expect(semAviso).toContain("Contas a receber vencidas há mais de 3 dias, sem aviso ao cliente");
  });

  it("FIN-12: a lista com ?aviso=pendente mostra exatamente as contas que o alerta conta", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { whereListaReceber } = await import("@/lib/listas/filtros");
    const { lerPeriodo } = await import("@/lib/periodo");
    const r = await resumoFinanceiro("e1");
    const q = { aviso: "pendente", periodo: "todos" };
    const lista = await prisma.contaReceber.findMany({ where: whereListaReceber("e1", q, lerPeriodo(q, AGORA, { permitirTodos: true }), AGORA), select: { id: true }, orderBy: { id: "asc" } });
    expect(lista.map((c: any) => c.id)).toEqual(["v1", "v2"]);
    expect(r.alertas.vencidasSemNotificacao).toBe(lista.length);
    // A outra empresa só vê a dela
    expect((await resumoFinanceiro("e2")).alertas.vencidasSemNotificacao).toBe(1);
  });

  it("FIN-12: sem a permissão de contas a receber, os alertas de contas a receber não têm link", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    try {
      const p = await painel();
      expect(p).not.toContain('href="/financeiro/contas-receber');
      expect(p).toContain('data-alerta-link-sem="receber"');
      expect(p).toContain('href="/financeiro/contas-pagar?card=VENCE_HOJE"');
      expect(p).toMatch(/<div [^>]*data-alerta="sem-aviso"/);
    } finally { entrar(); }
  });

  it("FIN-16 e FIN-17: a conta a receber da semana abre a conta; o a faturar sem OS sem o jargão", async () => {
    const f = await fluxo();
    expect(f).toContain('data-previsto-receber="m1"');
    expect(f).toMatch(/<a [^>]*data-previsto-receber="m1" href="\/financeiro\/contas-receber\?conta=m1"/);
    const item = f.match(/data-item-a-faturar="[^"]+"[\s\S]*?<\/a>/)![0].replace(/<[^>]+>/g, " ");
    expect(item).toContain("ORC-2026-0001 · Troca de compressor");
    expect(item).not.toContain("sem previsão de OS");
  });
});
