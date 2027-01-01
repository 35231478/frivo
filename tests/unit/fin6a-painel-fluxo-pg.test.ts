/**
 * Varredura do Financeiro, PR 6a: Painel financeiro e Fluxo de caixa, em PostgreSQL real (schema descartável), com as
 * páginas de verdade:
 *  - o "Saldo previsto no fim do mês" do painel é o "Saldo final" do Fluxo de caixa (o que já venceu não entra);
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
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
// O Painel financeiro lê a preferência do painel e o "Ocultar valores" dos cookies deste navegador (aqui, nenhum)
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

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
  /** O texto de um cartão do painel novo (data-cartao), sem as tags */
  const cartao = (h: string, id: string) => h.match(new RegExp(`data-cartao="${id}"[\\s\\S]*?</div></div>`))?.[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  // 18/12: o Painel financeiro virou a Visão geral do Conta Azul. Os cards antigos (Saldo previsto, Vencido a
  // receber/pagar) e os "Alertas do dia" saíram; o que eles contavam está nos cartões Vencidos e Vencem hoje.
  // 01/2027: o saldo previsto voltou ao topo, agora com a conta do Fluxo de caixa (sem o a faturar)
  it("o Saldo previsto no fim do mês é o Saldo final do Fluxo de caixa, e abre o mês dele", async () => {
    const p = await painel();
    const f = await fluxo();
    expect(p).toContain(">Painel financeiro</h1>");
    const final = f.match(/data-saldo-final="true">([^<]+)</)![1];
    // 1.200 + 3.000 a receber, menos 400 + 1.100 a pagar; as vencidas (1.540) e o a faturar (2.800) ficam fora
    expect(final).toBe("R$ 2.700,00");
    const topo = p.slice(p.indexOf("data-saldo-previsto"), p.indexOf("data-dashboard-blocos"));
    expect(topo).toContain(`data-rs="true">${final}<`);
    expect(topo).toContain("Saldo previsto no fim do mês");
    expect(topo).toContain("em 31/12");
    expect(topo).toContain('href="/financeiro/fluxo-caixa?mes=2026-12"');
    expect(p).not.toContain("data-card-financeiro");
    expect(f).not.toContain("Saldo previsto");
    expect(f).not.toContain("A faturar");
  });

  it("o saldo previsto pede a permissão do Fluxo de caixa, e é só da empresa de quem olha", async () => {
    try {
      entrar(montarPermissoes({ financeiro: ["visualizar"] }));
      expect(await painel()).not.toContain("data-saldo-previsto");
      entrar(permissoesTotais(), "e2");
      const p = await painel();
      expect(p.slice(p.indexOf("data-saldo-previsto"), p.indexOf("data-dashboard-blocos"))).toContain('data-rs="true">R$ 0,00<');
    } finally { entrar(); }
  });

  it("FIN-12 e FIN-13: Vencem hoje e Vencidos, dos dois lados, abrem a lista já filtrada", async () => {
    const p = await painel();
    expect(cartao(p, "receber-hoje")).toContain("R$ 1.200,00");
    expect(cartao(p, "pagar-hoje")).toContain("R$ 400,00");
    expect(p).toContain('href="/financeiro/contas-receber?card=VENCE_HOJE"');
    expect(p).toContain('href="/financeiro/contas-pagar?card=VENCE_HOJE"');
    expect(p).toContain('href="/financeiro/contas-receber?card=VENCIDO&amp;periodo=todos"');
    expect(p).toContain('href="/financeiro/contas-pagar?card=VENCIDO&amp;periodo=todos"');
    // nada de outra empresa nem excluída: 500 + 250 + 700 + 90
    expect(cartao(p, "receber-vencidos")).toContain("R$ 1.540,00");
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

  it("FIN-12: sem a permissão de contas a receber, o painel não mostra nem abre contas a receber", async () => {
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    try {
      const p = await painel();
      expect(p).not.toContain('href="/financeiro/contas-receber');
      expect(p).not.toContain('data-bloco="receber"');
      expect(p).toContain('href="/financeiro/contas-pagar?card=VENCE_HOJE"');
    } finally { entrar(); }
  });

  it("FIN-16: no fluxo diário (F4), o dia abre o extrato daquele dia, e o extrato abre a conta", async () => {
    const f = await fluxo();
    expect(f).toMatch(/data-dia-fluxo="\d{4}-\d{2}-\d{2}"/);
    expect(f).toMatch(/data-abrir="\/financeiro\/extrato\?periodo=hoje&amp;ref=\d{4}-\d{2}-01"/);
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { de: "2000-01-01", ate: "2100-12-31" }, AGORA);
    expect(e.linhas.find((l) => l.contaId === "m1")?.href).toBe("/financeiro/contas-receber?conta=m1");
  });
});
