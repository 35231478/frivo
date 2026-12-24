/**
 * Análise de inadimplentes, PostgreSQL real e a PÁGINA real: só as vencidas da empresa de quem chama, sem a excluída,
 * com a mesma régua do card "Vencidos" do Contas a receber (o total bate com o card); o nome do cliente é o fantasia;
 * sem a permissão do receber, "sem permissão".
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorio-inadimplentes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inadimplentes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 11/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const logar = (permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.test", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Análise de inadimplentes (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const cr = (dados: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    id: `cr${++n}`, empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Serviço", valor: 1000, status: "A_RECEBER", dataVencimento: d("2026-12-01"), ...dados,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12345678000190", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício S.A.", nomeFantasia: "Hospital Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Shopping Fictício", cpfCnpj: "11222333000262" },
      { id: "cX", empresaId: "e2", nome: "Da outra", cpfCnpj: "11222333000343" },
    ] });
    await cr();                                                                          // 10 dias
    await cr({ status: "ATRASADO", valor: 800, valorRecebido: 300, dataVencimento: d("2026-09-01") }); // falta 500
    await cr({ clienteId: "c2", valor: 2500, dataVencimento: d("2026-11-20") });
    await cr({ dataVencimento: d("2026-12-11") });                                        // vence hoje
    await cr({ status: "PREVISTO", dataVencimento: d("2026-11-01") });
    await cr({ status: "RECEBIDO", valorRecebido: 1000, dataVencimento: d("2026-11-01") });
    await cr({ status: "PERDA", dataVencimento: d("2026-06-01") });
    await cr({ excluidaEm: AGORA, dataVencimento: d("2026-11-01") });
    await cr({ empresaId: "e2", clienteId: "cX", dataVencimento: d("2026-11-01") });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("só as vencidas da empresa, sem a excluída; o total bate com o card Vencidos", async () => {
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const a = await inadimplentesDaEmpresa("e1", AGORA);
    expect(a.clientes.map((c) => [c.nome, c.total, c.parcelas.map((p) => p.numero)])).toEqual([
      ["Shopping Fictício", 2500, ["CR-3"]],
      ["Hospital Fictício", 1500, ["CR-2", "CR-1"]],
    ]);
    expect(a.total).toBe(4000);
    // O card "Vencidos" do Contas a receber: a mesma condição, somando o saldo
    const { condStatusVisualReceber } = await import("@/lib/listas/filtros");
    const vencidas = await prisma.contaReceber.findMany({ where: { AND: [{ empresaId: "e1", excluidaEm: null }, condStatusVisualReceber("VENCIDO", AGORA)] } });
    expect(vencidas.reduce((s: number, c: any) => s + Number(c.valor) - Number(c.valorRecebido), 0)).toBe(a.total);
  });

  it("Filtrar período por e as pílulas: o vencimento ou a competência escolhem as contas; a com rateio passa por uma das partes; o Exportar escreve o recorte", async () => {
    const { inadimplentesDoPedido, recorteEmTexto } = await import("@/lib/financeiro/inadimplentes-server");
    const pedido = async (sp: Record<string, string>) => { const r = await inadimplentesDoPedido("e1", sp, AGORA); return { ...r, contas: r.analise.clientes.flatMap((c) => c.parcelas.map((p) => p.numero)).sort() }; };
    const tudo = await pedido({});
    expect([tudo.contas, tudo.recorte.periodo.tipo, recorteEmTexto(tudo.recorte)]).toEqual([["CR-1", "CR-2", "CR-3"], "todos", []]);
    expect(tudo.recorte.filtros.find((f) => f.id === "cliente")!.opcoes.map((o) => o.rotulo)).toEqual(["Hospital Fictício", "Shopping Fictício"]);
    expect((await pedido({ de: "2026-11-01", ate: "2026-11-30" })).contas).toEqual(["CR-3"]);
    const c2 = await pedido({ f_cliente: "c2" });
    expect([c2.contas, recorteEmTexto(c2.recorte)]).toEqual([["CR-3"], ["Cliente: Shopping Fictício"]]);
    // A competência é outra data; a baixa não vale aqui e cai no vencimento
    const cr1 = await prisma.contaReceber.findFirstOrThrow({ where: { empresaId: "e1", numero: "CR-1" } });
    await prisma.contaReceber.update({ where: { id: cr1.id }, data: { dataCompetencia: d("2025-03-05") } });
    const marco = { de: "2025-03-01", ate: "2025-03-31" };
    expect([(await pedido({ ...marco, base: "competencia" })).contas, (await pedido(marco)).contas, (await pedido({ ...marco, base: "baixa" })).recorte.base]).toEqual([["CR-1"], [], "vencimento"]);
    // Rateio: a categoria da segunda linha acha a conta inteira
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "k1", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" }, { id: "k2", empresaId: "e1", nome: "Peças", tipo: "RECEITA" }] });
    await prisma.contaReceberRateio.createMany({ data: [
      { empresaId: "e1", contaReceberId: cr1.id, categoriaId: "k1", valor: 600, percentual: 60, ordem: 0 }, { empresaId: "e1", contaReceberId: cr1.id, categoriaId: "k2", valor: 400, percentual: 40, ordem: 1 },
    ] });
    const pecas = await pedido({ f_categoria: "k2" });
    expect([pecas.contas, pecas.analise.total]).toEqual([["CR-1"], 1000]);
    // Outra empresa não aparece nem pelo endereço
    expect((await pedido({ f_cliente: "cX" })).contas).toEqual([]);
  });

  it("a página só abre com a permissão do Contas a receber", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    try {
      const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/inadimplentes/page");
      logar();
      const el: any = await Pagina({ searchParams: Promise.resolve({ faixa: "ate30", busca: "hosp" }) });
      expect(el.props).toMatchObject({ hoje: "2026-12-11", faixaInicial: "ate30", buscaInicial: "hosp" });
      expect(el.props.analise.total).toBe(4000);
      const sem: any = await Pagina({ searchParams: Promise.resolve({ faixa: "x" }) });
      expect(sem.props.faixaInicial).toBeNull();
      logar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
      await expect(Pagina({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    } finally {
      vi.useRealTimers();
    }
  });
});
