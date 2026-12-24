/**
 * A fatura que passou do vencimento sem a NFS-e (conta ainda PREVISTO, ligada à fatura) aparece como vencida, como no
 * Conta Azul: na lista e nos cards de Contas a receber, no Início, nos Inadimplentes, no Extrato (Fluxo de caixa) e nos
 * relatórios. A previsão do contrato que ninguém faturou continua Previsto; a régua de cobrança continua só com a liberada.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/fatura-vencida-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { cardEmAbertoReceber, contaDeFatura, statusVisualReceber } from "@/lib/financeiro-status";
import { motivoNaoMarcarPerda } from "@/lib/financeiro/perda-estorno";
import { motivoNaoRenegociar } from "@/lib/financeiro/renegociacao";
import { situacaoPagamento } from "@/lib/os/central";
import { totaisReceber } from "@/lib/listagem/totais-selecao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fatura_vencida_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("fatura vencida sem a nota: a regra", () => {
  it("a de fatura vence; a previsão do contrato, a de hoje e a do futuro não", () => {
    const sv = (venc: string | null, faturada: boolean) => statusVisualReceber("PREVISTO", venc && d(venc), AGORA, faturada);
    expect(sv("2026-12-01", true)).toMatchObject({ chave: "VENCIDO", diasAtraso: 10, linhaVermelha: true });
    expect(sv("2026-12-01", false).chave).toBe("PREVISTO");
    expect(sv("2026-12-11", true).chave).toBe("PREVISTO");
    expect(sv("2026-12-20", true).chave).toBe("PREVISTO");
    expect(sv(null, true).chave).toBe("PREVISTO");
    expect(cardEmAbertoReceber("PREVISTO", d("2026-12-01"), AGORA, true)).toBe("VENCIDO");
    expect(cardEmAbertoReceber("PREVISTO", d("2026-12-01"), AGORA)).toBe("A_VENCER");
    expect(cardEmAbertoReceber("PREVISTO", d("2026-12-11"), AGORA, true)).toBe("VENCE_HOJE");
    expect(cardEmAbertoReceber("CANCELADO", d("2026-12-01"), AGORA, true)).toBeNull();
  });

  it("a parcela segue a fatura do lançamento; os totais da seleção batem com os cards", () => {
    expect([contaDeFatura({ medicaoId: "m" }), contaDeFatura({ medicaoId: null, lancamento: { medicaoId: "m" } }), contaDeFatura({ medicaoId: null, lancamento: null })]).toEqual([true, true, false]);
    const t = totaisReceber([
      { status: "PREVISTO", dataVencimento: "2026-12-01", valor: 100, medicaoId: "m" }, { status: "PREVISTO", dataVencimento: "2026-12-01", valor: 40 },
    ], AGORA);
    expect([t.VENCIDO.v, t.A_VENCER.v]).toEqual([100, 40]);
  });

  it("perda e renegociação dizem o que falta: a nota", () => {
    const c = { status: "PREVISTO", valor: 100, medicaoId: "m" };
    expect(motivoNaoMarcarPerda(c)).toBe("Fatura sem NFS-e: emita a nota antes de marcar como perda.");
    expect(motivoNaoRenegociar(c)).toBe("Fatura sem NFS-e: emita a nota antes de renegociar.");
    expect(motivoNaoRenegociar({ ...c, medicaoId: null })).toBe("Ainda é previsão: não é cobrança.");
  });

  it("a OS da fatura vencida diz Vencido no pagamento", () => {
    const os = (venc: string) => ({ medicoes: [{ status: "APROVADA", valorTotal: 100, contasReceber: [{ status: "PREVISTO", dataVencimento: d(venc) }] }] }) as any;
    expect(situacaoPagamento(os("2020-01-01"), 0)).toBe("VENCIDO");
    expect(situacaoPagamento(os("2999-01-01"), 0)).toBe("PREVISTO");
  });
});

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("fatura vencida sem a nota (PostgreSQL real)", () => {
  let prisma: any;
  const fatura = (id: string) => prisma.medicao.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `F-${id}`, descricao: "Manutenção", status: "APROVADA", valorTotal: 100, tokenPublico: `tok-${id}` } });
  const cr = (id: string, dados: Record<string, unknown>) => prisma.contaReceber.create({ data: {
    id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: "Manutenção", valor: 100, status: "PREVISTO", dataVencimento: d("2026-12-01"), ...dados,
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
    for (const id of ["m1", "m2", "m3", "m4"]) await fatura(id);
    await cr("fatura", { medicaoId: "m1", valor: 1000 });                                     // vencida, sem nota
    await cr("parcelado", { medicaoId: "m2", status: "PARCELADO", valor: 400 });
    await cr("p1", { lancamentoId: "parcelado", parcelaNumero: 1, parcelaTotal: 2, valor: 200 }); // vencida, sem nota
    await cr("p2", { lancamentoId: "parcelado", parcelaNumero: 2, parcelaTotal: 2, valor: 200, dataVencimento: d("2027-01-01") });
    await cr("hoje", { medicaoId: "m3", valor: 50, dataVencimento: d("2026-12-11") });
    await cr("semdata", { medicaoId: "m4", valor: 30, dataVencimento: null });
    await cr("previsao", { valor: 700 });                                                       // o mês que ninguém faturou
    await cr("liberada", { status: "A_RECEBER", valor: 10 });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ids = async (cond: object) => (await prisma.contaReceber.findMany({ where: { AND: [{ empresaId: "e1", excluidaEm: null }, cond] }, select: { id: true }, orderBy: { id: "asc" } })).map((c: any) => c.id);

  it("os cards e os filtros do banco são os da regra da tela, cada conta num card só", async () => {
    const { condCardPeriodoReceber, condStatusVisualReceber } = await import("@/lib/listas/filtros");
    expect(await ids(condCardPeriodoReceber("VENCIDO", AGORA)!)).toEqual(["fatura", "liberada", "p1"]);
    expect(await ids(condCardPeriodoReceber("VENCE_HOJE", AGORA)!)).toEqual(["hoje"]);
    expect(await ids(condCardPeriodoReceber("A_VENCER", AGORA)!)).toEqual(["p2", "previsao", "semdata"]);
    expect(await ids(condStatusVisualReceber("PREVISTO", AGORA)!)).toEqual(["hoje", "p2", "previsao", "semdata"]);
    const todas = await prisma.contaReceber.findMany({ where: { status: { not: "PARCELADO" } }, include: { lancamento: { select: { medicaoId: true } } } });
    for (const card of ["VENCIDO", "VENCE_HOJE", "A_VENCER"] as const) {
      expect(todas.filter((c: any) => cardEmAbertoReceber(c.status, c.dataVencimento, AGORA, contaDeFatura(c)) === card).map((c: any) => c.id).sort()).toEqual(await ids(condCardPeriodoReceber(card, AGORA)!));
    }
  });

  it("Inadimplentes e o Início contam a mesma coisa; a linha diz que a nota falta", async () => {
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const { dadosFinanceiro } = await import("@/lib/dashboard/dados");
    const a = await inadimplentesDaEmpresa("e1", AGORA);
    expect(a.total).toBe(1210);
    expect(a.clientes[0].parcelas.map((p) => [p.id, !!p.semNota]).sort()).toEqual([["fatura", true], ["liberada", false], ["p1", true]]);
    const inicio = await dadosFinanceiro("e1", AGORA);
    expect(inicio.vencidos).toEqual({ valor: 1210, quantidade: 3, clientes: 1 });
    expect(inicio.aReceber).toEqual({ valor: 1210, quantidade: 3 });
  });

  it("o lembrete feito à mão fica no histórico da fatura; a previsão não aceita", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    try {
      const { registrarLembreteCliente } = await import("@/lib/financeiro/inadimplentes-server");
      expect(await registrarLembreteCliente({ empresaId: "e1", clienteId: "c1", contas: ["fatura", "previsao", "p2"], canal: "whatsapp", usuarioId: "uA" })).toEqual({ registradas: 1 });
    } finally { vi.useRealTimers(); }
  });

  it("no Fluxo de caixa (Extrato) a fatura é Vencido; na Relação de contas, valor vencido", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { parcelasDaPosicao } = await import("@/lib/financeiro/relacao-contas-server");
    const { valoresDaParcela } = await import("@/lib/financeiro/relacao-contas");
    const e: any = await extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31" }, AGORA);
    const linhas = e.linhas ?? e.extrato?.linhas;
    expect(linhas.find((l: any) => l.conta?.id === "fatura" || l.contaId === "fatura" || String(l.id).includes("fatura"))?.situacao).toBe("VENCIDO");
    const vencido = (await parcelasDaPosicao("e1", null, "receber")).reduce((s, p: any) => s + valoresDaParcela(p, "2026-12-11").vencido, 0);
    expect(vencido / 100).toBe(1210);
  });

  it("a régua de cobrança não muda: só a liberada, e o banco continua com a conta Previsto", async () => {
    const { marcarContasReceberVencidas } = await import("@/lib/financeiro-server");
    await marcarContasReceberVencidas("e1");
    expect(await ids({ status: { in: ["A_RECEBER", "ATRASADO"] } })).toEqual(["liberada"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "fatura" } })).status).toBe("PREVISTO");
    const { condVencidaSemAviso } = await import("@/lib/listas/filtros");
    expect(await ids(condVencidaSemAviso(AGORA))).toEqual(["liberada"]);
  });

  it("nas cobranças do contrato e da fatura, a conta sabe que é de fatura", async () => {
    const { contasVinculadas } = await import("@/lib/financeiro/conta-receber-server");
    expect((await contasVinculadas("e1", { medicaoId: "m2" })).map((c) => [c.id, c.faturada])).toEqual([["p1", true], ["p2", true]]);
  });

  it("o detalhe da parcela sabe que ela é de fatura, mesmo quando só o lançamento tem a fatura", async () => {
    const { detalhesDaConta } = await import("@/lib/financeiro/conta-receber-server");
    const d: any = await detalhesDaConta("e1", "p2");
    expect(contaDeFatura(d)).toBe(true);
    expect(d.lancamento.medicaoId).toBe("m2");
  });
});
