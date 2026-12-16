/**
 * Visão de caixa (docs/financeiro/relatorios.md, decisão 2), PostgreSQL real: a estrutura da DRE pelo realizado.
 *  - o recebimento e o pagamento entram no mês do dinheiro (a DRE põe no mês da competência);
 *  - a conta em aberto, a transferência e o saldo inicial ficam fora;
 *  - o total do ano de cada lado bate com o Fluxo de caixa mensal realizado;
 *  - a outra empresa não aparece; sem a permissão do Fluxo de caixa, sem página.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/relatorio-visao-caixa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_visao_caixa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios/visao-de-caixa", useSearchParams: () => new URLSearchParams(),
}));
const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Visão de caixa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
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
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g-rec", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g-adm", empresaId: "e1", nome: "Despesas administrativas", tipo: "DESPESA", grupo: true, codigo: "4.03" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "srv", empresaId: "e1", nome: "Manutenção preventiva", tipo: "RECEITA", grupoId: "g-rec" },
      { id: "alu", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA", grupoId: "g-adm" },
      { id: "cat2", empresaId: "e2", nome: "Categoria da outra" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2025-12-31") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2025-12-31") },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 9000, saldoInicialEm: dia("2025-12-31") },
    ] });
    // Vence em janeiro, recebida em fevereiro: a DRE põe em janeiro, a Visão de caixa em fevereiro
    await prisma.contaReceber.create({ data: { id: "r1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Preventiva", valor: 1200,
      valorRecebido: 1200, status: "RECEBIDO", dataVencimento: dia("2026-01-20"), contaBancariaId: "inter", categoriaId: "srv" } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "r1", valor: 1200, data: dia("2026-02-03"), contaBancariaId: "inter" } });
    // Em aberto: fica fora do realizado
    await prisma.contaReceber.create({ data: { id: "r2", empresaId: "e1", clienteId: "c1", numero: "CR-2", descricao: "Corretiva", valor: 800,
      status: "A_RECEBER", dataVencimento: dia("2026-11-20"), contaBancariaId: "inter", categoriaId: "srv" } });
    await prisma.contaPagar.create({ data: {
      id: "p1", empresaId: "e1", numero: "CP-1", fornecedor: "Imobiliária", descricao: "Aluguel", valorTotal: 300, valorPago: 300, saldoRestante: 0,
      status: "PAGO_TOTAL", dataVencimento: dia("2026-03-10"), categoriaId: "alu", contaBancariaId: "itau",
    } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "p1", valor: 300, dataPagamento: dia("2026-03-12"), contaBancariaId: "itau" } });
    await prisma.transferenciaConta.create({ data: { empresaId: "e1", contaOrigemId: "inter", contaDestinoId: "itau", data: dia("2026-04-09"), valor: 200, descricao: "Reforço" } });
    await prisma.contaReceber.create({ data: { id: "x1", empresaId: "e2", clienteId: "c2", numero: "CR-X", descricao: "Da outra", valor: 7777,
      valorRecebido: 7777, status: "RECEBIDO", dataVencimento: dia("2026-02-01"), contaBancariaId: "outra", categoriaId: "cat2" } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e2", contaReceberId: "x1", valor: 7777, data: dia("2026-02-01"), contaBancariaId: "outra" } });
    entrar();
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const secao = (d: { linhas: any[] }, id: string) => d.linhas.find((l) => l.tipo === "secao" && l.secao.secao === id)?.secao.valores as number[] | undefined;
  const resultado = (d: { linhas: any[] }, id: string) => d.linhas.find((l) => l.tipo === "resultado" && l.resultado === id)?.valores as number[];

  it("o dinheiro no mês em que entrou ou saiu; em aberto, transferência e saldo inicial fora", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const c = await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA);
    expect(c.quantidade).toBe(2);
    const rb = secao(c, "RECEITA_BRUTA")!;
    expect([rb[0], rb[1], rb[12]]).toEqual([0, 1200, 1200]);
    const desp = secao(c, "DESPESAS_OPERACIONAIS")!;
    expect([desp[2], desp[12]]).toEqual([-300, -300]);
    expect(resultado(c, "RESULTADO_LIQUIDO")[12]).toBe(900);
    expect(secao(c, "OUTRAS_RECEITAS")!.every((v) => v === 0)).toBe(true);

    // A DRE (competência) do mesmo ano põe a receita no mês do vencimento e conta a que está em aberto
    const d = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    const rbd = secao(d, "RECEITA_BRUTA")!;
    expect([rbd[0], rbd[1], rbd[10], rbd[12]]).toEqual([1200, 0, 800, 2000]);
  });

  it("bate com o Fluxo de caixa mensal realizado", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const c = await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA);
    const m = await fluxoMensalDaEmpresa("e1", { visao: "mensal", ano: "2026" }, AGORA);
    const entradas = c.linhas.filter((l: any) => l.tipo === "secao" && l.secao.valores[12] > 0).reduce((s: number, l: any) => s + l.secao.valores[12], 0);
    const saidas = c.linhas.filter((l: any) => l.tipo === "secao" && l.secao.valores[12] < 0).reduce((s: number, l: any) => s - l.secao.valores[12], 0);
    expect([entradas, saidas]).toEqual([m.total.recebimentos.realizado, m.total.pagamentos.realizado]);
    m.meses.forEach((mes, i) => {
      expect(resultado(c, "RESULTADO_LIQUIDO")[i], `mês ${i + 1}`).toBe(mes.recebimentos.realizado - mes.pagamentos.realizado);
    });
  });

  it("a página: só a empresa de quem chama; sem a permissão do Fluxo de caixa, sem página", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/visao-de-caixa/page");
    entrar();
    const h = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ ano: "2026" }) }));
    expect(h).toContain('data-relatorio-dre="caixa"');
    expect(h).toContain("Visão de caixa");
    expect(h).toContain("1.200,00");
    expect(h).not.toContain("7.777");
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    await expect(Pagina({ searchParams: Promise.resolve({ ano: "2026" }) })).rejects.toThrow("redirect /sem-permissao");
  });
});
