/**
 * A parcela do plano da obra que passou da data (conta PREVISTO com o projeto) aparece como vencida em todo lugar, como no
 * Conta Azul: lista e cards de Contas a receber, Início, Inadimplentes, Extrato e relatórios. Não leva "Fatura sem NFS-e".
 * A previsão do contrato que ninguém faturou continua Previsto; a régua continua só com a cobrança liberada.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/obra-vencida-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { cardEmAbertoReceber, cobrancaCombinada, contaDeObra } from "@/lib/financeiro-status";
import { motivoNaoMarcarPerda } from "@/lib/financeiro/perda-estorno";
import { motivoNaoRenegociar } from "@/lib/financeiro/renegociacao";
import { totaisReceber } from "@/lib/listagem/totais-selecao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_obra_vencida_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("parcela da obra vencida: a regra", () => {
  it("a conta da obra e a parcela de uma conta da obra valem como cobrança combinada; a previsão solta não", () => {
    expect([{ projetoId: "o" }, { projetoId: null, lancamento: { projetoId: "o" } }, { projetoId: null, lancamento: null }].map(contaDeObra)).toEqual([true, true, false]);
    expect(cobrancaCombinada({ medicaoId: "m" })).toBe(true);
    const t = totaisReceber([
      { status: "PREVISTO", dataVencimento: "2026-12-01", valor: 100, projetoId: "o" }, { status: "PREVISTO", dataVencimento: "2026-12-01", valor: 40 },
    ], AGORA);
    expect([t.VENCIDO.v, t.A_VENCER.v]).toEqual([100, 40]);
  });

  it("vencida, a da obra pode ir a perda e ser renegociada; a previsão solta não", () => {
    const c = { status: "PREVISTO", valor: 100, projetoId: "o" };
    expect([motivoNaoMarcarPerda(c), motivoNaoRenegociar(c)]).toEqual([null, null]);
    expect(motivoNaoMarcarPerda({ ...c, projetoId: null })).toBe("Ainda é previsão: não é cobrança.");
  });
});

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("parcela da obra vencida (PostgreSQL real)", () => {
  let prisma: any;
  const cr = (id: string, dados: Record<string, unknown>) => prisma.contaReceber.create({ data: {
    id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: "Obra (fictícia)", valor: 100, status: "PREVISTO", dataVencimento: d("2026-12-01"), ...dados,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12345678000190", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11222333000181" } });
    await prisma.projeto.create({ data: { id: "ob1", empresaId: "e1", numero: "OBR-1", titulo: "Instalação (fictícia)", clienteId: "c1" } });
    await cr("entrada", { projetoId: "ob1", valor: 1000 });
    await cr("futura", { projetoId: "ob1", valor: 500, dataVencimento: d("2027-01-10") });
    await cr("hoje", { projetoId: "ob1", valor: 50, dataVencimento: d("2026-12-11") });
    await cr("dividida", { projetoId: "ob1", status: "PARCELADO", valor: 200 });
    await cr("parte", { lancamentoId: "dividida", parcelaNumero: 1, parcelaTotal: 1, valor: 200 });
    await cr("previsao", { valor: 700 });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ids = async (cond: object) => (await prisma.contaReceber.findMany({ where: { AND: [{ empresaId: "e1", excluidaEm: null }, cond] }, select: { id: true }, orderBy: { id: "asc" } })).map((c: any) => c.id);

  it("os cards e os filtros do banco são os da regra da tela, cada conta num card só", async () => {
    const { condCardPeriodoReceber, condStatusVisualReceber } = await import("@/lib/listas/filtros");
    expect(await ids(condStatusVisualReceber("VENCIDO", AGORA)!)).toEqual(["entrada", "parte"]);
    expect(await ids(condStatusVisualReceber("PREVISTO", AGORA)!)).toEqual(["futura", "hoje", "previsao"]);
    const todas = await prisma.contaReceber.findMany({ where: { status: { not: "PARCELADO" } }, include: { lancamento: { select: { medicaoId: true, projetoId: true } } } });
    const esperado = { VENCIDO: ["entrada", "parte"], VENCE_HOJE: ["hoje"], A_VENCER: ["futura", "previsao"] } as const;
    for (const card of ["VENCIDO", "VENCE_HOJE", "A_VENCER"] as const) {
      expect(await ids(condCardPeriodoReceber(card, AGORA)!)).toEqual(esperado[card]);
      expect(todas.filter((c: any) => cardEmAbertoReceber(c.status, c.dataVencimento, AGORA, cobrancaCombinada(c)) === card).map((c: any) => c.id).sort()).toEqual(esperado[card]);
    }
    // O filtro "só as de fatura" continua sendo de fatura
    const { condFaturaReceber } = await import("@/lib/financeiro/lista-receber");
    expect(await ids(condFaturaReceber())).toEqual([]);
  });

  it("Inadimplentes e o Início contam a mesma coisa, sem dizer que falta a nota", async () => {
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const { dadosFinanceiro } = await import("@/lib/dashboard/dados");
    const a = await inadimplentesDaEmpresa("e1", AGORA);
    expect(a.total).toBe(1200);
    expect(a.clientes[0].parcelas.map((p) => [p.id, !!p.semNota]).sort()).toEqual([["entrada", false], ["parte", false]]);
    expect((await dadosFinanceiro("e1", AGORA)).vencidos).toEqual({ valor: 1200, quantidade: 2, clientes: 1 });
  });

  it("no Extrato é Vencido; na Relação de contas, valor vencido; o detalhe da parte sabe da obra", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { parcelasDaPosicao } = await import("@/lib/financeiro/relacao-contas-server");
    const { valoresDaParcela } = await import("@/lib/financeiro/relacao-contas");
    const { detalhesDaConta } = await import("@/lib/financeiro/conta-receber-server");
    const e: any = await extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31" }, AGORA);
    const linhas = e.linhas ?? e.extrato?.linhas;
    const situacao = (id: string) => linhas.find((l: any) => l.conta?.id === id || l.contaId === id || String(l.id).includes(id))?.situacao;
    expect(situacao("entrada")).toBe("VENCIDO");
    const vencido = (await parcelasDaPosicao("e1", null, "receber")).reduce((s, p: any) => s + valoresDaParcela(p, "2026-12-11").vencido, 0);
    expect(vencido / 100).toBe(1200);
    expect(cobrancaCombinada(await detalhesDaConta("e1", "parte") as any)).toBe(true);
  });

  it("nas situações de venda e na régua: o atraso aparece, a régua segue só com a liberada e o banco não muda", async () => {
    const { lerSituacoes } = await import("@/lib/financeiro/vendas-leitura");
    expect((await lerSituacoes("e1", ["entrada", "parte", "previsao"], prisma)).map(cobrancaCombinada)).toEqual([true, true, false]);
    const { marcarContasReceberVencidas } = await import("@/lib/financeiro-server");
    await marcarContasReceberVencidas("e1");
    expect(await ids({ status: { in: ["A_RECEBER", "ATRASADO"] } })).toEqual([]);
  });

  it("marcar como perda aceita a da obra (e a parte dela); a previsão solta é recusada", async () => {
    const { marcarPerda } = await import("@/lib/financeiro/perda-estorno-server");
    const perder = (contaId: string) => prisma.$transaction((tx: any) => marcarPerda(tx, { empresaId: "e1", contaId, motivo: "Teste", usuarioId: "uA" }));
    await expect(perder("previsao")).rejects.toThrow("Ainda é previsão");
    await perder("parte");
    expect((await prisma.contaReceber.findUnique({ where: { id: "parte" } })).status).toBe("PERDA");
  });
});
