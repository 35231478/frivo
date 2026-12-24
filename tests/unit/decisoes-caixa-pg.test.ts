/**
 * Decisões 05/12 (PR B, com dinheiro): PostgreSQL real, página e rotas de verdade (schema descartável).
 *  - D6: o dinheiro realizado: entradas = recebimentos pela data de cada um (parcial também; a recebida antiga pela
 *    data de recebimento), saídas = pagamentos de contas a pagar pela data de cada um; estorno e conta cancelada fora;
 *    dia de Brasília; só a empresa da sessão. As abas saíram no F4: a tela é o fluxo diário, com a mesma permissão
 *    (Financeiro › Fluxo de caixa), e os links antigos (`?aba=realizado`, `mes=N&ano=AAAA`) abrem o mesmo mês.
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
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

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
  const total = (h: string, coluna: string) => h.match(new RegExp(`data-total="${coluna}">([^<]+)<`))?.[1]?.trim();
  /** Receitas e despesas realizadas do período, só da empresa (a lista única de movimentos) */
  const realizado = async (empresaId: string, mes: string) => {
    const { fontesDoRealizado } = await import("@/lib/financeiro/movimentos-server");
    const { movimentosRealizados, totaisDosMovimentos } = await import("@/lib/financeiro/movimentos");
    const { lerPeriodo } = await import("@/lib/periodo");
    const periodo = lerPeriodo({ mes }, AGORA);
    const movimentos = movimentosRealizados(await fontesDoRealizado(empresaId, periodo), periodo.dias);
    return { movimentos, ...totaisDosMovimentos(movimentos) };
  };

  describe("D6: o dinheiro realizado e o fluxo diário", () => {
    it("a regra do servidor: entradas e saídas de dezembro pela data do dinheiro, só da empresa", async () => {
      const r = await realizado("e1", "2026-12");
      expect(r.movimentos.map((m) => [m.numero, m.tipo, m.dia, m.valor, m.parcial])).toEqual([
        ["CR-r1", "ENTRADA", "2026-12-05", 300, true],
        ["CP-p1", "SAIDA", "2026-12-06", 200, true],
        ["CR-r3", "ENTRADA", "2026-12-15", 250, false],
        ["CP-p3", "SAIDA", "2026-12-31", 120, false],
      ]);
      expect([r.entradas, r.saidas, r.saldo]).toEqual([550, 320, 230]);
      // o recebimento das 23h de 30/11 (Brasília) é de novembro
      const nov = await realizado("e1", "2026-11");
      expect(nov.movimentos.map((m) => [m.numero, m.valor])).toEqual([["CR-r2", 500]]);
      // a outra empresa só vê o dela
      const e2 = await realizado("e2", "2026-12");
      expect([e2.entradas, e2.saidas]).toEqual([7777, 3333]);
    });

    it("a página é o fluxo diário: os dias do mês, os totais da regra do servidor, cada dia abre o extrato; os links antigos abrem o mesmo mês", async () => {
      entrar();
      const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
      const { formatarMoeda } = await import("@/lib/utils");
      const f = await fluxoDiarioDaEmpresa("e1", { mes: "2026-12" }, AGORA);
      for (const q of [{ aba: "realizado", mes: "12", ano: "2026" }, { mes: "2026-12" }, { mes: "12", ano: "2026" }] as Record<string, string>[]) {
        const h = await pagina(q);
        expect((h.match(/data-dia-fluxo="2026-12-\d\d"/g) ?? []).length).toBe(31);
        expect(total(h, "recebimentos")).toBe(sp(formatarMoeda(f.totais.recebimentos)));
        expect(total(h, "pagamentos")).toBe(sp(formatarMoeda(-f.totais.pagamentos)));
        expect(h).toContain('href="/financeiro/extrato?periodo=hoje&amp;ref=2026-12-05"');
        expect(h).not.toContain('data-aba=');
        expect(h).not.toContain("7.777,00");
        expect(h).not.toContain("3.333,00");
      }
      // o realizado de 05/12 e 06/12 (antes de hoje) está nas colunas do dia
      const d5 = f.dias.find((d) => d.dia === "2026-12-05")!, d6 = f.dias.find((d) => d.dia === "2026-12-06")!;
      expect([d5.recebimentos, d6.pagamentos]).toEqual([300, 200]);
    });

    it("multiempresa: a mesma página na outra empresa mostra só o caixa dela", async () => {
      entrar(permissoesTotais(), "e2");
      const h = await pagina({ mes: "2026-12" });
      expect(h).not.toContain("Hospital Santa Clara");
      const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
      const f = await fluxoDiarioDaEmpresa("e2", { mes: "2026-12" }, AGORA);
      expect(f.totais.recebimentos).toBeGreaterThanOrEqual(7777);
      expect(f.totais.pagamentos).toBeGreaterThanOrEqual(3333);
      entrar();
    });

    it("permissão: sem Financeiro › Fluxo de caixa, a tela (e os links antigos) mandam para /sem-permissao", async () => {
      entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
      await expect(pagina({ aba: "realizado" })).rejects.toThrow("redirect /sem-permissao");
      await expect(pagina({})).rejects.toThrow("redirect /sem-permissao");
      entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
      expect((await pagina({ mes: "2026-12" })).match(/data-dia-fluxo=/g)?.length).toBe(31);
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
        expect(await fechar(c)).toEqual({ status: 400, json: { erro: "Mês futuro não pode ser fechado. Escolha o mês atual ou um anterior." } });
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
