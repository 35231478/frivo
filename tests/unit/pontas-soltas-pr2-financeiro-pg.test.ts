/**
 * Pontas soltas do escritório (05/12), PR 2, Financeiro: PostgreSQL real, rotas e páginas de verdade.
 *  - F3: adiar o vencimento de conta a receber atrasada (edição e lote) volta para "A receber";
 *    antecipar para um dia que passou vira "Atrasado"; previsão e quem não muda a data ficam como estão;
 *  - F8: "Contas a pagar vencidas" do painel = card "Vencidos" da lista que ele abre (inclui a paga em parte);
 *  - N4: sem Financeiro › Contas a receber, os cards de contas a receber do painel ficam sem link;
 *  - F9: total da semana do fluxo de caixa pela regra do card "Previsto no mês" (perda descontada).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/pontas-soltas-pr2-financeiro-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pontas_pr2_fin_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Agora": 15/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`); // vencimento = dia civil
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Pontas soltas PR 2 — Financeiro (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const receber = (status: string, venc: string | null, dados: Record<string, unknown> = {}) =>
    prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: `CR-${String(++seq).padStart(4, "0")}`, descricao: "Manutenção mensal",
      valor: 100, status, dataVencimento: venc ? dia(venc) : null, ...dados,
    } });
  const statusDe = async (id: string) => (await prisma.contaReceber.findUnique({ where: { id } })).status;

  async function put(id: string, corpo: unknown) {
    const mod = await import("@/app/api/contas-receber/[id]/route");
    const req = new NextRequest("http://localhost/api/contas-receber/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const res = await mod.PUT(req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/contas-receber/[id]/route");
    await import("@/app/(dashboard)/financeiro/page");
    await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");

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
      { id: "c2", empresaId: "e2", nome: "Mercado do Zé", cpfCnpj: "22333444000192" },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    entrar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe("F3: o status acompanha o vencimento novo", () => {
    it("edição: atrasada adiada volta para A_RECEBER e sai de 'Vencidos'; a vencer antecipada para o passado vira ATRASADO", async () => {
      const { condCardPeriodoReceber } = await import("@/lib/listas/filtros");
      const atrasada = await receber("ATRASADO", "2026-11-01");
      const r = await put(atrasada.id, { dataVencimento: "2026-11-30" });
      expect(r.status).toBe(200);
      expect(r.json.status).toBe("A_RECEBER");
      expect(await statusDe(atrasada.id)).toBe("A_RECEBER");
      // a lista: fora de "Vencidos", dentro de "A vencer"
      const naLista = (card: string) => prisma.contaReceber.count({ where: { id: atrasada.id, AND: [condCardPeriodoReceber(card, AGORA)] } });
      expect(await naLista("VENCIDO")).toBe(0);
      expect(await naLista("A_VENCER")).toBe(1);

      const aVencer = await receber("A_RECEBER", "2026-11-20");
      expect((await put(aVencer.id, { dataVencimento: "2026-11-10" })).json.status).toBe("ATRASADO");
      // vence hoje não é atrasada
      const hoje = await receber("ATRASADO", "2026-11-02");
      expect((await put(hoje.id, { dataVencimento: "2026-11-15" })).json.status).toBe("A_RECEBER");
    });

    it("edição: previsão não muda de status; edição sem vencimento não mexe no status", async () => {
      const prevista = await receber("PREVISTO", "2026-11-01");
      expect((await put(prevista.id, { dataVencimento: "2026-11-30" })).json.status).toBe("PREVISTO");
      const atrasada = await receber("ATRASADO", "2026-11-01");
      expect((await put(atrasada.id, { descricao: "Manutenção de novembro" })).json.status).toBe("ATRASADO");
    });

    it("lote: adiar atrasadas volta para A_RECEBER; adiar para um dia que ainda passou mantém ATRASADO", async () => {
      const { executarLoteReceber } = await import("@/lib/financeiro/lote-server");
      const a = await receber("ATRASADO", "2026-11-02");
      const b = await receber("ATRASADO", "2026-11-03");
      const r = await executarLoteReceber({ empresaId: "e1", usuarioId: "u1", acao: "vencimento", ids: [a.id, b.id], vencimento: { modo: "dias", dias: 30 } });
      expect(r.feitas.map((f) => f.id).sort()).toEqual([a.id, b.id].sort());
      expect([await statusDe(a.id), await statusDe(b.id)]).toEqual(["A_RECEBER", "A_RECEBER"]);

      const c = await receber("ATRASADO", "2026-11-01");
      await executarLoteReceber({ empresaId: "e1", usuarioId: "u1", acao: "vencimento", ids: [c.id], vencimento: { modo: "data", data: "2026-11-14" } });
      expect(await statusDe(c.id)).toBe("ATRASADO");
      expect((await prisma.contaReceber.findUnique({ where: { id: c.id } })).dataVencimento.toISOString()).toBe("2026-11-14T00:00:00.000Z");
    });
  });

  describe("F8 e N4: painel financeiro", () => {
    it("F8: 'Contas a pagar vencidas' soma o que a lista 'Vencidos' de todo o período mostra (a paga em parte inclusa)", async () => {
      const pagar = (n: number, valor: number, pago: number, status: string, venc: string) => prisma.contaPagar.create({ data: {
        empresaId: "e1", numero: `CP-${n}`, fornecedor: "Elétrica Central", descricao: "Peças", valorTotal: valor, valorPago: pago,
        saldoRestante: valor - pago, status, dataVencimento: dia(venc),
      } });
      await pagar(1, 1000, 600, "PAGO_PARCIAL", "2026-11-10"); // vencida, falta 400
      await pagar(2, 300, 0, "PENDENTE", "2026-11-12");         // vencida (o painel marca VENCIDO)
      await pagar(3, 500, 100, "PAGO_PARCIAL", "2026-11-20");   // a vencer
      await pagar(4, 200, 200, "PAGO_TOTAL", "2026-11-05");     // paga
      await pagar(5, 900, 0, "CANCELADO", "2026-11-01");        // cancelada

      const { resumoFinanceiro } = await import("@/lib/financeiro-server");
      const r = await resumoFinanceiro("e1");
      expect(r.pagasVencidas).toEqual({ valor: 700, qtd: 2 });

      const { whereListaPagar } = await import("@/lib/listas/filtros");
      const { lerPeriodo } = await import("@/lib/periodo");
      const sp = { card: "VENCIDO", periodo: "todos" };
      const where = whereListaPagar("e1", sp, lerPeriodo(sp, AGORA, { permitirTodos: true }), AGORA);
      const lista = await prisma.contaPagar.aggregate({ where, _sum: { saldoRestante: true }, _count: true });
      expect({ valor: Number(lista._sum.saldoRestante), qtd: lista._count }).toEqual(r.pagasVencidas);
    });

    it("N4: sem 'Contas a receber' os três cards de contas a receber não têm link; os de contas a pagar continuam", async () => {
      const { default: Painel } = await import("@/app/(dashboard)/financeiro/page");
      entrar(montarPermissoes({ financeiro: ["visualizar"] }));
      try {
        const h = renderToStaticMarkup(await Painel());
        expect(h).not.toContain('href="/financeiro/contas-receber');
        // Os três de contas a receber e o Saldo previsto, que não tem lista própria (N9, pontas soltas PR 3)
        expect(h.match(/data-card-sem-link/g)).toHaveLength(4);
        for (const t of ["A receber este mês", "Recebido este mês", "Vencido a receber"]) {
          expect(h).toMatch(new RegExp(`data-card-financeiro="${t.replace(/[()]/g, "\\$&")}"><div class="[^"]*" data-card-sem-link`));
        }
        expect(h).toContain('href="/financeiro/contas-pagar?card=VENCIDO&amp;periodo=todos"');
      } finally { entrar(); }

      const h = renderToStaticMarkup(await Painel());
      // Com a permissão, só o Saldo previsto fica sem link (N9)
      expect(h.match(/data-card-sem-link/g)).toHaveLength(1);
      expect(h).toMatch(/data-card-financeiro="Saldo previsto"><div class="[^"]*" data-card-sem-link/);
      // Varredura 16/12 (item 7): o recebido do mês abre a lista pelo dia do recebimento, não pelo vencimento
      expect(h).toContain('href="/financeiro/contas-receber?periodo=todos&amp;recDe=2026-11-01&amp;recAte=2026-11-30"');
      expect(h).toContain('href="/financeiro/contas-receber?card=VENCIDO&amp;periodo=todos"');
    });
  });

  describe("F9: fluxo de caixa", () => {
    it("a perda não entra no previsto (F4: o fluxo diário só projeta o que ainda está em aberto)", async () => {
      entrar(permissoesTotais(), "e2");
      try {
        await prisma.contaReceber.createMany({ data: [
          // Perda de 800 numa conta de 1.000 (entraram 200) + uma a receber de 300, já vencida em 15/11
          { empresaId: "e2", clienteId: "c2", numero: "CR-E2-1", descricao: "Contrato", valor: 1000, valorRecebido: 200, valorPerda: 800, status: "PERDA", dataVencimento: dia("2026-11-05") },
          { empresaId: "e2", clienteId: "c2", numero: "CR-E2-2", descricao: "Visita", valor: 300, status: "A_RECEBER", dataVencimento: dia("2026-11-06") },
          // A vencer
          { empresaId: "e2", clienteId: "c2", numero: "CR-E2-3", descricao: "Peças", valor: 450, status: "A_RECEBER", dataVencimento: dia("2026-11-18") },
        ] });
        const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
        const f = await fluxoDiarioDaEmpresa("e2", { mes: "2026-11" }, AGORA);
        // só a de 18/11: a perda não é previsto, e a vencida em aberto fica fora do saldo (como no extrato)
        expect(f.dias.filter((d) => d.recebimentos).map((d) => [d.dia, d.recebimentos])).toEqual([["2026-11-18", 450]]);
        const { default: Fluxo } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");
        const h = renderToStaticMarkup(await Fluxo({ searchParams: Promise.resolve({ mes: "11", ano: "2026" }) })).replace(/\u00a0/g, " ");
        expect(h).toMatch(/data-total="recebimentos">R\$ 450,00</);
      } finally { entrar(); }
    });
  });
});
