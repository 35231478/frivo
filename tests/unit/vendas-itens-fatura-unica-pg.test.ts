/**
 * Serviços e produtos vendidos, a fatura de vários contratos (24/12), Prisma real, PostgreSQL real. A fatura única tem
 * uma conta por contrato, e cada conta listava todos os itens da fatura: a quantidade saía uma vez por contrato.
 *  - a quantidade é a da fatura, com dois e com três contratos, sem sobra de centésimo;
 *  - o período que pega só uma das contas mostra a parte dela, e o ano fecha com a fatura;
 *  - a conta cancelada e as parcelas não entram na divisão; a fatura de uma conta só não muda;
 *  - o relatório personalizado (itens de venda) usa a mesma quantidade, e o custo do produto sai uma vez.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/vendas-itens-fatura-unica-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { quantidadeDaConta } from "@/lib/financeiro/vendas-detalhe";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_vendas_fat_unica_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

describe("a quantidade da fatura dividida entre as contas", () => {
  const conta = (id: string, valor: number) => ({ id, valor });
  it("pelo valor de cada conta, e a soma é a quantidade", () => {
    const duas = [conta("a", 1000), conta("b", 500)];
    expect(duas.map((c) => quantidadeDaConta(3, duas, c.id))).toEqual([2, 1]);
    const tres = [conta("a", 100), conta("b", 100), conta("c", 100)];
    const partes = tres.map((c) => quantidadeDaConta(1, tres, c.id));
    expect(Math.round(partes.reduce((s, x) => s + x, 0) * 100) / 100).toBe(1);
  });
  it("a conta que não é da fatura fica com a quantidade inteira", () => {
    expect(quantidadeDaConta(4, [conta("a", 10)], "z")).toBe(4);
  });
});

describe.skipIf(!URL_PG)("Itens vendidos da fatura de vários contratos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
  const receber = (medicaoId: string, valor: number, comp: string, resto: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: `Venda ${n}`, status: "A_RECEBER", valor, medicaoId,
    dataVencimento: dia(comp), dataCompetencia: dia(comp), ...resto,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Rede Exemplo", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.contrato.createMany({ data: ["k1", "k2", "k3"].map((id, i) => ({ id, empresaId: "e1", clienteId: "c1", numero: `10${i + 1}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-01") })) });
    await prisma.servico.createMany({ data: [{ id: "s1", empresaId: "e1", nome: "Manutenção preventiva" }, { id: "s2", empresaId: "e1", nome: "Limpeza de duto" }] });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro de ar" } });
    await prisma.medicao.createMany({ data: ["m1", "m2", "m3"].map((id) => ({ id, empresaId: "e1", clienteId: "c1", numero: `FAT-${id}`, tokenPublico: `tok-${id}`, tipo: "FATURA_UNICA" })) });
    await prisma.medicaoItem.createMany({ data: [
      // Fatura 1, dois contratos (1.000 e 500): 2 preventivas de 500, 1 limpeza de 300 e 4 filtros de 50
      { medicaoId: "m1", tipo: "SERVICO", servicoId: "s1", descricao: "Preventiva", quantidade: 2, valorUnitario: 500, valorTotal: 1000, ordem: 1 },
      { medicaoId: "m1", tipo: "SERVICO", servicoId: "s2", descricao: "Limpeza", quantidade: 1, valorUnitario: 300, valorTotal: 300, ordem: 2 },
      { medicaoId: "m1", tipo: "PRODUTO", produtoId: "p1", descricao: "Filtro", quantidade: 4, valorUnitario: 50, valorTotal: 200, ordem: 3 },
      // Fatura 2, três contratos iguais: 1 preventiva de 900
      { medicaoId: "m2", tipo: "SERVICO", servicoId: "s1", descricao: "Preventiva", quantidade: 1, valorUnitario: 900, valorTotal: 900, ordem: 1 },
      // Fatura 3, uma conta só (a outra foi cancelada) e parcelada: 5 preventivas de 100
      { medicaoId: "m3", tipo: "SERVICO", servicoId: "s1", descricao: "Preventiva", quantidade: 5, valorUnitario: 100, valorTotal: 500, ordem: 1 },
    ] });
    await receber("m1", 1000, "2026-03-10", { contratoId: "k1" });
    await receber("m1", 500, "2026-03-10", { contratoId: "k2" });
    await receber("m2", 300, "2026-05-10", { contratoId: "k1" });
    await receber("m2", 300, "2026-05-10", { contratoId: "k2" });
    await receber("m2", 300, "2026-06-10", { contratoId: "k3" });
    const lanc = await receber("m3", 500, "2026-08-10", { status: "PARCELADO" });
    await receber("m3", 250, "2026-08-10", { lancamentoId: lanc.id });
    await receber("m3", 250, "2026-09-10", { lancamentoId: lanc.id });
    await receber("m3", 700, "2026-08-10", { status: "CANCELADO" });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const itens = async (sp: Record<string, string>) => {
    const { itensVendidosDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await itensVendidosDaEmpresa("e1", sp, AGORA);
    return { linhas: r.linhas.map((l) => [l.nome, l.quantidade, l.valor]), total: [r.total.quantidade, r.total.valor] };
  };

  it("dois contratos: a quantidade é a da fatura, em serviços e em produtos", async () => {
    expect(await itens({ mes: "2026-03" })).toEqual({ linhas: [["Manutenção preventiva", 2, 1000], ["Limpeza de duto", 1, 300]], total: [3, 1300] });
    expect(await itens({ mes: "2026-03", tipo: "produto" })).toEqual({ linhas: [["Filtro de ar", 4, 200]], total: [4, 200] });
  });

  it("três contratos em dois meses: cada mês com a parte dele, e o ano com a quantidade das três faturas", async () => {
    const maio = await itens({ mes: "2026-05" }), junho = await itens({ mes: "2026-06" });
    expect(maio.total[1]).toBe(600); expect(junho.total[1]).toBe(300);
    expect(Math.round((maio.total[0] + junho.total[0]) * 100) / 100).toBe(1);
    expect((await itens({})).linhas).toEqual([["Manutenção preventiva", 8, 2400], ["Limpeza de duto", 1, 300]]);
  });

  it("parcelada, com outra conta cancelada: a quantidade inteira", async () => {
    expect(await itens({ mes: "2026-08" })).toEqual({ linhas: [["Manutenção preventiva", 5, 500]], total: [5, 500] });
  });

  it("os itens por conta (os do relatório personalizado) somam a quantidade da fatura", async () => {
    const { itensDasVendas, vendasDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const vendas = await vendasDaEmpresa("e1", { de: "2026-03-01", ate: "2026-03-31" }, AGORA);
    const porConta = [...(await itensDasVendas("e1", vendas)).values()];
    expect(porConta).toHaveLength(2);
    expect(porConta.flat().filter((i) => i.produtoId === "p1").reduce((s, i) => s + i.quantidade, 0)).toBe(4);
  });
});
