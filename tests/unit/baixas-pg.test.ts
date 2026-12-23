/**
 * Relatórios, item 4 (21/12) — Análise de pagamentos e recebimentos, Prisma real, PostgreSQL real:
 *  - o recebimento com juros, multa, desconto e tarifa; a recebida antiga; o pagamento com juros, multa e desconto;
 *  - estornado, conta cancelada ou excluída e outra empresa ficam fora; o dia é o de Brasília;
 *  - o Recebido e o Pago batem com o Realizado do fluxo de caixa (a mesma regra), por conta também;
 *  - o filtro de conta e "Sem conta informada"; os lados pela permissão; o Exportar (PDF, planilha, CSV) e o 403.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/baixas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_baixas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios/baixas", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const NOV = { mes: "2026-11" };

describe.skipIf(!URL_PG)("Análise de pagamentos e recebimentos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

  async function receber(empresaId: string, o: { status?: string; excluida?: boolean; cliente?: string } = {}) {
    n += 1;
    return prisma.contaReceber.create({ data: {
      empresaId, clienteId: o.cliente ?? (empresaId === "e1" ? "c1" : "c2"), numero: `CR-${n}`, descricao: `Manutenção mensal ${n}`, valor: 1000,
      status: o.status ?? "A_RECEBER", dataVencimento: dia("2026-11-05"), ...(o.excluida ? { excluidaEm: new Date() } : {}),
    } });
  }
  async function recebimento(contaReceberId: string, d: Record<string, unknown>, empresaId = "e1") {
    return prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId, origem: "MANUAL", ...d } });
  }
  async function pagar(o: { status?: string; empresaId?: string } = {}) {
    n += 1;
    return prisma.contaPagar.create({ data: {
      empresaId: o.empresaId ?? "e1", numero: `CP-${n}`, fornecedor: "Distribuidora Fictícia", descricao: `Compra de gás ${n}`, valorTotal: 800, saldoRestante: 800,
      status: o.status ?? "PENDENTE", dataVencimento: dia("2026-11-10"),
    } });
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "OPERADOR" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "itau", empresaId: "e1", nome: "Banco Exemplo", saldoInicial: 0, saldoInicialEm: dia("2026-01-01") },
      { id: "caixa", empresaId: "e1", nome: "Caixa da loja", saldoInicial: 0, saldoInicialEm: dia("2026-01-01") },
      { id: "velha", empresaId: "e1", nome: "Conta encerrada", ativo: false, saldoInicial: 0, saldoInicialEm: dia("2026-01-01") },
    ] });

    // Boleto pago com atraso: 1000 + juros 12 + multa 20 − tarifa 2,50 (Banco Exemplo, 05/11)
    const a = await receber("e1");
    await recebimento(a.id, { valor: 1000, jurosMulta: 32, multa: 20, tarifa: 2.5, data: dia("2026-11-05"), contaBancariaId: "itau", formaPagamento: "BOLETO", origem: "BOLETO" });
    // Com desconto: 1000 − 50 (Caixa da loja, 30/11 — o último dia)
    const b = await receber("e1");
    await recebimento(b.id, { valor: 1000, desconto: 50, data: dia("2026-11-30"), contaBancariaId: "caixa", formaPagamento: "PIX" });
    // Parcial sem conta (01/11, o primeiro dia)
    const c = await receber("e1");
    await recebimento(c.id, { valor: 400, data: dia("2026-11-01"), formaPagamento: "DINHEIRO" });
    // Estornado; de conta cancelada; de conta excluída; fora do mês; de outra empresa: fora
    const d = await receber("e1");
    await recebimento(d.id, { valor: 1000, data: dia("2026-11-10"), contaBancariaId: "itau", estornadoEm: new Date() });
    await recebimento((await receber("e1", { status: "CANCELADO" })).id, { valor: 999, data: dia("2026-11-10"), contaBancariaId: "itau" });
    await recebimento((await receber("e1", { excluida: true })).id, { valor: 888, data: dia("2026-11-10"), contaBancariaId: "itau" });
    await recebimento((await receber("e1")).id, { valor: 777, data: dia("2026-12-01"), contaBancariaId: "itau" });
    await recebimento((await receber("e2")).id, { valor: 666, data: dia("2026-11-10") }, "e2");
    // A recebida antiga (sem recebimentos): entra pela data do recebimento, sem conta
    n += 1;
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Recebida antes dos recebimentos", valor: 300, status: "RECEBIDO",
      valorRecebido: 0, dataVencimento: dia("2026-11-03"), dataRecebimento: dia("2026-11-03"),
    } });

    // Pagamento com juros 8 e multa 16 (saiu 824) pela conta encerrada; com desconto 40 (saiu 760) pela Caixa da loja
    const p1 = await pagar();
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: p1.id, valor: 824, jurosMulta: 24, multa: 16, dataPagamento: dia("2026-11-12"), contaBancariaId: "velha", formaPagamento: "PIX" } });
    const p2 = await pagar();
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: p2.id, valor: 760, desconto: 40, dataPagamento: dia("2026-11-20"), contaBancariaId: "caixa", formaPagamento: "BOLETO" } });
    // Pagamento antigo sem conta, com o banco digitado
    const p3 = await pagar();
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: p3.id, valor: 100, dataPagamento: dia("2026-11-21"), banco: "Banco digitado" } });
    // Estornado; de conta cancelada; de outra empresa: fora
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: (await pagar()).id, valor: 800, dataPagamento: dia("2026-11-12"), contaBancariaId: "caixa", estornadoEm: new Date() } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: (await pagar({ status: "CANCELADO" })).id, valor: 555, dataPagamento: dia("2026-11-12"), contaBancariaId: "caixa" } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: (await pagar({ empresaId: "e2" })).id, valor: 444, dataPagamento: dia("2026-11-12") } });
    entrar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const TODOS = ["receber", "pagar"] as const;

  it("recebimentos: cada baixa com a parcela, juros, multa, desconto e tarifa; só os que valem", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const b = await baixasDaEmpresa("e1", NOV, TODOS, AGORA);
    expect(b.lado).toBe("receber");
    expect(b.linhas.map((l) => [l.dia, l.contaNome, l.principal, l.juros, l.multa, l.desconto, l.tarifa, l.liquido])).toEqual([
      ["2026-11-01", "Sem conta informada", 400, 0, 0, 0, 0, 400],
      ["2026-11-03", "Sem conta informada", 300, 0, 0, 0, 0, 300],
      ["2026-11-05", "Banco Exemplo", 1000, 12, 20, 0, 2.5, 1029.5],
      ["2026-11-30", "Caixa da loja", 1000, 0, 0, 50, 0, 950],
    ]);
    expect(b.total).toEqual({ quantidade: 4, principal: 2700, juros: 12, multa: 20, desconto: 50, tarifa: 2.5, liquido: 2679.5 });
    expect(b.porConta.map((c) => [c.nome, c.valores.quantidade, c.valores.liquido])).toEqual([
      ["Banco Exemplo", 1, 1029.5], ["Caixa da loja", 1, 950], ["Sem conta informada", 2, 700],
    ]);
    // A conta inativa só aparece no filtro quando tem baixa (aqui, só no pagar)
    expect(b.contas.map((c) => c.id)).toEqual(["itau", "caixa", "sem"]);
    expect(b.linhas[0].nome).toBe("Indústria Exemplo");
    expect(b.linhas[2].href).toMatch(/^\/financeiro\/contas-receber\?conta=/);
  });

  it("o Recebido e o Pago são o Realizado do fluxo de caixa, por conta também", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const { fontesDoRealizado } = await import("@/lib/financeiro/movimentos-server");
    const { movimentosRealizados } = await import("@/lib/financeiro/movimentos");
    const { lerPeriodo } = await import("@/lib/periodo");
    const periodo = lerPeriodo(NOV, AGORA);
    const movs = movimentosRealizados(await fontesDoRealizado("e1", periodo), periodo.dias);
    const soma = (tipo: string, conta?: string | null) =>
      Math.round(movs.filter((m) => m.tipo === tipo && (conta === undefined || m.contaBancariaId === conta)).reduce((t, m) => t + Number(m.valor) * 100, 0)) / 100;
    const r = await baixasDaEmpresa("e1", NOV, TODOS, AGORA);
    const p = await baixasDaEmpresa("e1", { ...NOV, lado: "pagar" }, TODOS, AGORA);
    expect(r.total.liquido).toBe(soma("ENTRADA"));
    expect(p.total.liquido).toBe(soma("SAIDA"));
    for (const c of r.porConta) expect(c.valores.liquido).toBe(soma("ENTRADA", c.id === "sem" ? null : c.id));
    for (const c of p.porConta) expect(c.valores.liquido).toBe(soma("SAIDA", c.id === "sem" ? null : c.id));
  });

  it("pagamentos: a parcela quitada, juros, multa e desconto; o banco digitado do pagamento antigo", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const b = await baixasDaEmpresa("e1", { ...NOV, lado: "pagar" }, TODOS, AGORA);
    expect(b.linhas.map((l) => [l.dia, l.contaNome, l.nome, l.principal, l.juros, l.multa, l.desconto, l.liquido])).toEqual([
      ["2026-11-12", "Conta encerrada", "Distribuidora Fictícia", 800, 8, 16, 0, 824],
      ["2026-11-20", "Caixa da loja", "Distribuidora Fictícia", 800, 0, 0, 40, 760],
      ["2026-11-21", "Sem conta informada (Banco digitado)", "Distribuidora Fictícia", 100, 0, 0, 0, 100],
    ]);
    expect(b.total).toMatchObject({ quantidade: 3, principal: 1700, juros: 8, multa: 16, desconto: 40, tarifa: 0, liquido: 1684 });
    expect(b.contas.map((c) => c.nome)).toEqual(["Banco Exemplo", "Caixa da loja", "Conta encerrada", "Sem conta informada"]);
  });

  it("o filtro de conta; conta de outra empresa ou inexistente vale como todas; o lado só entre os permitidos", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    expect((await baixasDaEmpresa("e1", { ...NOV, conta: "itau" }, TODOS, AGORA)).linhas.map((l) => l.liquido)).toEqual([1029.5]);
    expect((await baixasDaEmpresa("e1", { ...NOV, conta: "sem" }, TODOS, AGORA)).total.liquido).toBe(700);
    const x = await baixasDaEmpresa("e1", { ...NOV, conta: "nao-existe" }, TODOS, AGORA);
    expect([x.conta, x.total.quantidade]).toEqual([null, 4]);
    expect((await baixasDaEmpresa("e1", { ...NOV, lado: "receber" }, ["pagar"], AGORA)).lado).toBe("pagar");
    expect((await baixasDaEmpresa("e1", { mes: "2026-10" }, TODOS, AGORA)).linhas).toEqual([]);
  });

  it("cada baixa com a categoria e o centro, divididos pelo rateio; as pílulas; o período pelo vencimento", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "kA", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA" }, { id: "kB", empresaId: "e1", nome: "Instalação", tipo: "RECEITA" }] });
    await prisma.centroCusto.create({ data: { id: "zA", empresaId: "e1", nome: "Obra Alfa" } });
    const conta = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", numero: "CR-1" } });
    await prisma.contaReceber.update({ where: { id: conta.id }, data: { categoriaId: "kA", centroCustoId: "zA" } });
    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    const segunda = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", numero: "CR-2" } });
    await gravarRateio(prisma, { empresaId: "e1", contaId: segunda.id, linhas: normalizarRateio([
      { categoriaId: "kA", valor: 600, percentual: 60, centros: [{ centroCustoId: "zA", valor: 600, percentual: 100 }] },
      { categoriaId: "kB", valor: 400, percentual: 40, centros: [] },
    ], 1000) });
    const r = await baixasDaEmpresa("e1", NOV, TODOS, AGORA);
    const da = (dia: string) => r.linhas.find((l) => l.dia === dia)! as any;
    expect([da("2026-11-05").categoria, da("2026-11-05").centro]).toEqual(["Manutenção", "Obra Alfa"]);
    expect(da("2026-11-30").categoria).toMatch(/Manutenção.*Instalação|Instalação.*Manutenção/);
    expect(r.total.liquido).toBe(2679.5); // a classificação não muda o total
    const so = await baixasDaEmpresa("e1", { ...NOV, f_centro: "zA" } as any, TODOS, AGORA);
    expect(so.linhas.map((l) => l.dia)).toContain("2026-11-05");
    expect(so.linhas.map((l) => l.dia)).not.toContain("2026-11-01");
    // Pelo vencimento: a conta que venceu em novembro e foi baixada em dezembro entra
    const venc = await baixasDaEmpresa("e1", { ...NOV, base: "vencimento" } as any, TODOS, AGORA);
    expect(venc.linhas.map((l) => l.dia)).toContain("2026-12-01");
  });

  it("a página e o Exportar: os lados pela permissão; PDF, planilha e CSV; 403 sem nenhuma", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/baixas/page");
    const h = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(NOV) }));
    expect(h).toContain('data-relatorio-baixas="receber"');
    expect(h).toContain('data-lado="pagar"');
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    const so = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(NOV) }));
    expect(so).toContain('data-relatorio-baixas="pagar"');
    expect(so).not.toContain('data-lado="receber"');

    const { GET } = await import("@/app/api/financeiro/relatorios/baixas/route");
    const pedir = (q: string) => GET(new NextRequest(`http://localhost/api/financeiro/relatorios/baixas?${q}`));
    entrar();
    const csv = await pedir("formato=csv&mes=2026-11");
    expect(csv.status).toBe(200);
    const texto = await csv.text();
    expect(texto).toContain("Banco Exemplo");
    expect(texto).toMatch(/1\.?029,50/);
    expect(csv.headers.get("content-disposition")).toContain("recebimentos-2026-11");
    for (const f of ["pdf", "xlsx"]) expect((await pedir(`formato=${f}&mes=2026-11&lado=pagar`)).status).toBe(200);
    entrar(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
    expect((await pedir("formato=csv&mes=2026-11")).status).toBe(403);
    await expect(Pagina({ searchParams: Promise.resolve(NOV) })).rejects.toThrow("redirect /sem-permissao");
    entrar();
  });
});
