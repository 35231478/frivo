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
