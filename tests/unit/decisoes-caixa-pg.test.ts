/**
 * Decisões 05/12 (PR B, com dinheiro): PostgreSQL real, página e rotas de verdade (schema descartável).
 *  - D6: Fluxo de caixa, aba Realizado (`?aba=realizado`): entradas = recebimentos pela data de cada um (parcial
 *    também; a recebida antiga pela data de recebimento), saídas = pagamentos de contas a pagar pela data de cada um;
 *    estorno e conta cancelada fora; dia de Brasília; os cards somam a lista; só a empresa da sessão; a mesma permissão
 *    da tela (Financeiro › Fluxo de caixa). A aba Previsto continua pelo vencimento.
 *  - D13: fechar mês do custo de pessoal: mês passado aceito (e refazer substitui a foto), mês futuro recusado; a lista
 *    de meses fechados (GET /api/folha/meses-fechados) é só da empresa; sem Custo de pessoal, 403.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/decisoes-caixa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_caixa_${process.pid}`;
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

describe.skipIf(!URL_PG)("Decisões 05/12, caixa (PostgreSQL real)", () => {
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
    await import("@/app/api/folha/fechar-mes/route");
    await import("@/app/api/folha/meses-fechados/route");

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
      { id: "c2", empresaId: "e2", nome: "Mercado do Zé", cpfCnpj: "22333444000192" },
    ] });

    const cr = (id: string, empresaId: string, valor: number, status: string, dados: Record<string, unknown> = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, status, ...dados } });
    const rec = (contaReceberId: string, empresaId: string, valor: number, data: Date, dados: Record<string, unknown> = {}) =>
      prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId, valor, data, ...dados } });
    const cp = (id: string, empresaId: string, valorTotal: number, status: string) =>
      prisma.contaPagar.create({ data: { id, empresaId, numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: `Despesa ${id}`, valorTotal, saldoRestante: valorTotal, status } });
    const pag = (contaPagarId: string, valor: number, dataPagamento: Date, dados: Record<string, unknown> = {}) =>
      prisma.pagamentoContaPagar.create({ data: { contaPagarId, valor, dataPagamento, ...dados } });

    // e1 ─ a receber
    await cr("r1", "e1", 1000, "A_RECEBER", { dataVencimento: dia("2027-01-10"), valorRecebido: 300 }); // vence em janeiro
    await rec("r1", "e1", 300, dia("2026-12-05")); // parcial, entra em dezembro
    await cr("r2", "e1", 500, "RECEBIDO", { dataVencimento: dia("2026-11-20"), valorRecebido: 500, dataRecebimento: dia("2026-11-30") });
    await rec("r2", "e1", 500, new Date("2026-12-01T02:00:00.000Z")); // 30/11 às 23h em Brasília: novembro
    await rec("r2", "e1", 200, dia("2026-12-08"), { estornadoEm: new Date("2026-12-09T12:00:00Z"), motivoEstorno: "Baixa errada" });
    await cr("r3", "e1", 250, "RECEBIDO", { dataVencimento: dia("2026-10-01"), valorRecebido: 0, dataRecebimento: dia("2026-12-15") }); // antiga
    await cr("r4", "e1", 900, "CANCELADO", { canceladaEm: new Date("2026-12-09T12:00:00Z"), motivoCancelamento: "Lançada em dobro" });
    await rec("r4", "e1", 900, dia("2026-12-09"));
    await cr("r5", "e1", 800, "A_RECEBER", { dataVencimento: dia("2026-12-20") }); // só no Previsto
    // e1 ─ a pagar
    await cp("p1", "e1", 600, "PAGO_PARCIAL");
    await pag("p1", 200, dia("2026-12-06"));
    await cp("p2", "e1", 150, "CANCELADO");
    await pag("p2", 150, dia("2026-12-07"));
    await cp("p3", "e1", 120, "PAGO_TOTAL");
    await pag("p3", 120, dia("2026-12-31"));
    await cp("p4", "e1", 999, "PENDENTE");
    await pag("p4", 999, dia("2026-12-11"), { estornadoEm: new Date("2026-12-12T12:00:00Z"), motivoEstorno: "Pagamento em dobro" });
    // e2 ─ não pode aparecer na e1
    await cr("x1", "e2", 7777, "RECEBIDO", { dataVencimento: dia("2026-12-05"), valorRecebido: 7777 });
    await rec("x1", "e2", 7777, dia("2026-12-05"));
    await cp("y1", "e2", 3333, "PAGO_TOTAL");
    await pag("y1", 3333, dia("2026-12-05"));

    // Custo de pessoal (D13): um colaborador em cada empresa
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Carlos Dias", cpf: "529.982.247-25", telefone: "11999990000", tipo: "TECNICO_CAMPO", salario: 3200, jornadaDias: ["SEG"] } });
    await prisma.tecnico.create({ data: { id: "t2", empresaId: "e2", nome: "Davi Lopes", cpf: "111.444.777-35", telefone: "11999990001", tipo: "TECNICO_CAMPO", salario: 2000, jornadaDias: ["SEG"] } });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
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
  const movimentos = (h: string) => [...h.matchAll(/data-movimento="(ENTRADA|SAIDA)" data-valor="([\d.]+)"/g)].map((m) => [m[1], Number(m[2])] as const);

  describe("D6: aba Realizado", () => {
    it("a regra do servidor: entradas e saídas de dezembro pela data do dinheiro, só da empresa", async () => {
      const { realizadoNoPeriodo } = await import("@/lib/financeiro/fluxo-caixa-server");
      const { lerPeriodo } = await import("@/lib/periodo");
      const r = await realizadoNoPeriodo("e1", lerPeriodo({ mes: "2026-12" }, AGORA));
      expect(r.movimentos.map((m) => [m.numero, m.tipo, m.dia, m.valor, m.parcial])).toEqual([
        ["CR-r1", "ENTRADA", "2026-12-05", 300, true],
        ["CP-p1", "SAIDA", "2026-12-06", 200, true],
        ["CR-r3", "ENTRADA", "2026-12-15", 250, false],
        ["CP-p3", "SAIDA", "2026-12-31", 120, false],
      ]);
      expect([r.entradas, r.saidas, r.saldo]).toEqual([550, 320, 230]);
      // o recebimento das 23h de 30/11 (Brasília) é de novembro
      const nov = await realizadoNoPeriodo("e1", lerPeriodo({ mes: "2026-11" }, AGORA));
      expect(nov.movimentos.map((m) => [m.numero, m.valor])).toEqual([["CR-r2", 500]]);
      // a outra empresa só vê o dela
      const e2 = await realizadoNoPeriodo("e2", lerPeriodo({ mes: "2026-12" }, AGORA));
      expect([e2.entradas, e2.saidas]).toEqual([7777, 3333]);
    });

    it("a página: cards = soma da lista, aba Realizado marcada, o mês fica ao trocar de aba; nada da outra empresa", async () => {
      entrar();
      const h = await pagina({ aba: "realizado", mes: "12", ano: "2026" });
      expect(card(h, "Entradas")).toBe("R$ 550,00");
      expect(card(h, "Saídas")).toBe("R$ 320,00");
      expect(card(h, "Saldo do período")).toBe("R$ 230,00");
      const lista = movimentos(h);
      expect(lista).toHaveLength(4);
      const soma = (t: string) => Math.round(lista.filter((m) => m[0] === t).reduce((s, m) => s + m[1] * 100, 0)) / 100;
      expect([soma("ENTRADA"), soma("SAIDA")]).toEqual([550, 320]);
      expect((h.match(/data-parcial/g) ?? []).length).toBe(2);
      expect(h).toMatch(/data-aba="realizado" aria-current="page"/);
      expect(h).toContain('href="/financeiro/fluxo-caixa?mes=2026-12"');
      // FIN-15: o mês no seletor ‹ mês › das outras telas (sem o select, o campo de ano e o "Ver")
      expect(h).toMatch(/data-mes-rotulo="true">[^<]*2026</);
      expect(h).not.toContain('name="aba"');
      expect(h).not.toContain(">Ver</button>");
      // o link novo (mes=AAAA-MM) abre o mesmo mês
      expect(card(await pagina({ aba: "realizado", mes: "2026-12" }), "Entradas")).toBe("R$ 550,00");
      expect(h).not.toContain("7.777");
      expect(h).not.toContain("3.333");
      expect(h).not.toContain("Previsto no mês");
    });

    it("a aba Previsto (padrão) continua pelo vencimento: o recebido de uma conta que vence em janeiro não entra", async () => {
      const h = await pagina({ mes: "12", ano: "2026" });
      expect(card(h, "Previsto no mês")).toBe("R$ 800,00");
      expect(h).toMatch(/data-aba="previsto" aria-current="page"/);
      expect(h).toContain('href="/financeiro/fluxo-caixa?aba=realizado&amp;mes=2026-12"');
      expect(h).not.toContain('data-card-fluxo="Entradas"');
      expect(h).not.toContain('name="aba"');
    });

    it("multiempresa: a mesma página na outra empresa mostra só o caixa dela", async () => {
      entrar(permissoesTotais(), "e2");
      const h = await pagina({ aba: "realizado", mes: "12", ano: "2026" });
      expect([card(h, "Entradas"), card(h, "Saídas"), card(h, "Saldo do período")]).toEqual(["R$ 7.777,00", "R$ 3.333,00", "R$ 4.444,00"]);
      expect(h).not.toContain("Hospital Santa Clara");
      entrar();
    });

    it("permissão: sem Financeiro › Fluxo de caixa, as duas abas mandam para /sem-permissao", async () => {
      entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
      await expect(pagina({ aba: "realizado" })).rejects.toThrow("redirect /sem-permissao");
      await expect(pagina({})).rejects.toThrow("redirect /sem-permissao");
      entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
      expect(card(await pagina({ aba: "realizado", mes: "12", ano: "2026" }), "Entradas")).toBe("R$ 550,00");
      entrar();
    });
  });

  describe("D13: fechar mês passado no custo de pessoal", () => {
    const rota = () => import("@/app/api/folha/fechar-mes/route");
    const fechar = async (competencia: string) => {
      const res = await (await rota()).POST(new NextRequest("http://localhost/api/folha/fechar-mes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia }) }));
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    const listar = async () => {
      const res = await (await import("@/app/api/folha/meses-fechados/route")).GET();
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    const fotos = (empresaId: string, competencia: string) => prisma.folhaSnapshot.count({ where: { empresaId, competencia } });

    it("mês passado: aceito; refazer substitui a foto (não duplica); só a empresa da sessão", async () => {
      entrar();
      expect(await listar()).toEqual({ status: 200, json: { atual: "2026-12", fechados: [] } });
      const r = await fechar("2025-06");
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ ok: true, colaboradores: 1 });
      expect(await fotos("e1", "2025-06")).toBe(1);
      expect(await fotos("e2", "2025-06")).toBe(0);
      expect((await fechar("2025-06")).status).toBe(200);
      expect(await fotos("e1", "2025-06")).toBe(1);
      expect((await fechar("2026-11")).status).toBe(200);
      expect((await listar()).json).toEqual({ atual: "2026-12", fechados: ["2026-11", "2025-06"] });
      // a outra empresa não vê os meses da e1
      entrar(permissoesTotais(), "e2");
      expect((await listar()).json.fechados).toEqual([]);
      entrar();
    });

    it("mês futuro: recusado, nada gravado", async () => {
      entrar();
      for (const c of ["2027-01", "2030-05"]) {
        expect(await fechar(c)).toEqual({ status: 400, json: { erro: "Não dá para fechar um mês futuro" } });
        expect(await fotos("e1", c)).toBe(0);
      }
      // o mês atual continua valendo
      expect((await fechar("2026-12")).status).toBe(200);
    });

    it("sem Custo de pessoal: 403 em fechar e em listar", async () => {
      entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
      expect((await fechar("2025-01")).status).toBe(403);
      expect((await listar()).status).toBe(403);
      expect(await fotos("e1", "2025-01")).toBe(0);
      entrar();
    });
  });
});
