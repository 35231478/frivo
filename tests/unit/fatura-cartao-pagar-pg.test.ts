/**
 * Cobrança C7 — Pagar fatura (PostgreSQL real), pela rota POST /api/contas-bancarias/[id]/pagar-fatura:
 *  - grava a transferência da conta corrente para o cartão, ligada à fatura escolhida (fatura_mes), com a descrição;
 *  - a fatura escolhida vale mesmo quando a data cairia em outra (pagar a fatura aberta antes do fechamento);
 *  - pagamento em parte; o que passa do que falta vira crédito no cartão e abate a próxima fatura (respostas do Edione,
 *    padrão Conta Azul); a fatura paga não aceita mais;
 *  - recusa: origem cartão, conta de outra empresa, cartão de outra empresa, fatura que não existe, mês inválido,
 *    data depois de hoje, cartão sem os dias, conta que não é cartão, sem a permissão Fluxo de caixa;
 *  - na conta corrente, o pagamento é candidato da conciliação (a transferência de sempre).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fatura-cartao-pagar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { MSG_PAGAR_FATURA } from "@/lib/financeiro/fatura-cartao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pagar_fatura_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2027-01-20T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (o: { empresaId?: string; fluxo?: boolean } = {}) => {
  const p = permissoesTotais();
  if (o.fluxo === false) p.financeiro.fluxoCaixa = false;
  const empresaId = o.empresaId ?? "e1";
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: p, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Cobrança C7: Pagar fatura (PostgreSQL real)", () => {
  let prisma: any;
  let faturasDaConta: typeof import("@/lib/financeiro/fatura-cartao-server").faturasDaConta;
  let candidatosDaConta: typeof import("@/lib/financeiro/conciliacao-server").candidatosDaConta;

  async function pagar(cartaoId: string, corpo: unknown) {
    const mod = await import("@/app/api/contas-bancarias/[id]/pagar-fatura/route");
    const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const res = await mod.POST(req, { params: Promise.resolve({ id: cartaoId }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const fatura = async (mes: string) => {
    const r = await faturasDaConta("e1", "cartao", AGORA);
    if (!r.ok) throw new Error(r.erro);
    return r.faturas.find((f) => f.mes === mes)!;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ faturasDaConta } = await import("@/lib/financeiro/fatura-cartao-server"));
    ({ candidatosDaConta } = await import("@/lib/financeiro/conciliacao-server"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cc", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "cartao", empresaId: "e1", nome: "Visa Empresa", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc", diaFechamento: 5, diaVencimento: 12 },
      { id: "cartaoB", empresaId: "e1", nome: "Master", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc", diaFechamento: 5, diaVencimento: 12 },
      { id: "semdias", empresaId: "e1", nome: "Elo antigo", tipo: "CARTAO_CREDITO" },
      { id: "cc2", empresaId: "e2", nome: "Conta da outra", tipo: "CORRENTE" },
      { id: "cartao2", empresaId: "e2", nome: "Cartão da outra", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc2", diaFechamento: 5, diaVencimento: 12 },
    ] });
    const compra = async (id: string, valor: number, d: string) => {
      await prisma.contaPagar.create({ data: {
        id, empresaId: "e1", numero: id.toUpperCase(), fornecedor: "Posto Sol", descricao: `Compra ${id}`, valorTotal: valor, saldoRestante: 0,
        status: "PAGO_TOTAL", valorPago: valor, dataVencimento: dia(d),
      } });
      await prisma.pagamentoContaPagar.create({ data: { contaPagarId: id, valor, dataPagamento: dia(d), contaBancariaId: "cartao" } });
    };
    // Fatura de jan/2027 (fechou 05/01, venceu 12/01): 300,30. Fatura de fev/2027 (aberta): 50,00
    await compra("cp1", 100.1, "2026-12-20");
    await compra("cp2", 200.2, "2027-01-04");
    await compra("cp3", 50, "2027-01-05");
    // "Hoje" é 20/01/2027 (só a data; o banco e as promessas seguem normais)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /** As faturas fechadas do cartão B, da mais nova para a mais antiga */
  const faturasB = async (n: number) => {
    const r = await faturasDaConta("e1", "cartaoB", AGORA);
    return (r as any).faturas.filter((f: any) => f.situacao !== "ABERTA").slice(0, n);
  };

  it("antes: jan/2027 vencida com 300,30 a pagar; fev/2027 aberta com 50,00", async () => {
    expect(await fatura("2027-01")).toMatchObject({ total: 300.3, pago: 0, aPagar: 300.3, situacao: "VENCIDA" });
    expect(await fatura("2027-02")).toMatchObject({ total: 50, pago: 0, aPagar: 50, situacao: "ABERTA" });
  });

  it("paga parte da fatura de jan: a transferência da conta corrente para o cartão, ligada à fatura e com a descrição", async () => {
    const r = await pagar("cartao", { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-18", valor: 100 });
    expect(r.status).toBe(201);
    const t = await prisma.transferenciaConta.findUnique({ where: { id: r.json.id } });
    expect(t).toMatchObject({ empresaId: "e1", contaOrigemId: "cc", contaDestinoId: "cartao", faturaMes: "2027-01", descricao: "Pagamento da fatura jan/2027 — Visa Empresa", criadoPorId: "u1" });
    expect(Number(t.valor)).toBe(100);
    expect(await fatura("2027-01")).toMatchObject({ pago: 100, aPagar: 200.3, situacao: "PAGA_PARCIAL" });
  });

  it("paga a fatura aberta de fev antes do fechamento: vale a fatura escolhida, não a da data", async () => {
    // Pela data (19/01), o pagamento iria para jan (a última que fechou); escolhido fev, vai para fev
    const r = await pagar("cartao", { mes: "2027-02", contaOrigemId: "cc", data: "2027-01-19", valor: 50 });
    expect(r.status).toBe(201);
    expect(await fatura("2027-02")).toMatchObject({ pago: 50, aPagar: 0 });
    expect(await fatura("2027-01")).toMatchObject({ pago: 100, aPagar: 200.3 });
  });

  it("o que passa do que falta vira crédito no cartão e abate a próxima fatura; a fatura paga não aceita mais", async () => {
    // Faltam 200,30 em jan; paga 200,40: quita jan e sobram 0,10 de crédito, que passam para fev
    expect((await pagar("cartao", { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-20", valor: 200.4 })).status).toBe(201);
    expect(await fatura("2027-01")).toMatchObject({ pago: 300.4, aPagar: 0, credito: 0.1, situacao: "PAGA" });
    // fev: 50 de compras, 50 pagos e 0,10 de crédito de jan: nada a pagar e o crédito segue adiante
    expect(await fatura("2027-02")).toMatchObject({ total: 50, pago: 50, creditoAnterior: 0.1, aPagar: 0, credito: 0.1 });
    const deNovo = await pagar("cartao", { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-20", valor: 1 });
    expect(deNovo).toMatchObject({ status: 400, json: { erro: MSG_PAGAR_FATURA.jaPaga } });
  });

  it("saldo inicial devedor e o que faltou somam na fatura seguinte; a que passou manda pagar pela nova", async () => {
    await prisma.contaBancaria.update({ where: { id: "cartaoB" }, data: { saldoInicial: -250, saldoInicialEm: dia("2026-11-20") } });
    const [jan, dez] = await faturasB(2);
    expect(dez).toMatchObject({ saldoAnterior: 250, total: 250, passou: 250, aPagar: 0, situacao: "PASSOU" });
    expect(jan).toMatchObject({ saldoAnterior: 250, aPagar: 250, situacao: "VENCIDA" });
    expect(await pagar("cartaoB", { mes: "2026-12", contaOrigemId: "cc", data: "2027-01-18", valor: 250 })).toMatchObject({ status: 400, json: { erro: MSG_PAGAR_FATURA.passou } });
    expect((await pagar("cartaoB", { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-18", valor: 250 })).status).toBe(201);
    expect((await faturasB(1))[0]).toMatchObject({ aPagar: 0, situacao: "PAGA" });
    await prisma.transferenciaConta.deleteMany({ where: { contaDestinoId: "cartaoB" } });
    await prisma.contaBancaria.update({ where: { id: "cartaoB" }, data: { saldoInicial: null, saldoInicialEm: null } });
  });

  it("recusas: fatura que não existe, mês inválido, valor zero, sem a conta de origem", async () => {
    // Estas recusas vêm antes de olhar o valor da fatura
    const corpo = { mes: "2027-02", contaOrigemId: "cc", data: "2027-01-20", valor: 1 };
    expect((await pagar("cartao", { ...corpo, mes: "2026-06" })).json).toMatchObject({ erro: MSG_PAGAR_FATURA.faturaNaoEncontrada });
    expect((await pagar("cartao", { ...corpo, mes: "2027-13" })).json).toMatchObject({ erro: MSG_PAGAR_FATURA.mes });
    expect((await pagar("cartao", { ...corpo, valor: 0 })).json).toMatchObject({ erro: MSG_PAGAR_FATURA.valor });
    expect((await pagar("cartao", { ...corpo, contaOrigemId: "" })).json).toMatchObject({ erro: MSG_PAGAR_FATURA.origem });
    // Nenhuma dessas gravou nada
    expect(await prisma.transferenciaConta.count()).toBe(3);
  });

  it("recusas com fatura a pagar: origem cartão, conta de outra empresa e data futura (nada grava)", async () => {
    // Uma compra nova abre o que pagar em fev
    await prisma.contaPagar.create({ data: {
      id: "cp4", empresaId: "e1", numero: "CP4", fornecedor: "Posto Sol", descricao: "Compra cp4", valorTotal: 40, saldoRestante: 0, status: "PAGO_TOTAL", valorPago: 40, dataVencimento: dia("2027-01-15"),
    } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "cp4", valor: 40, dataPagamento: dia("2027-01-15"), contaBancariaId: "cartao" } });
    const corpo = { mes: "2027-02", contaOrigemId: "cc", data: "2027-01-20", valor: 10 };
    expect((await pagar("cartao", { ...corpo, contaOrigemId: "cartaoB" })).json).toMatchObject({ erro: MSG_PAGAR_FATURA.origemCartao });
    expect((await pagar("cartao", { ...corpo, contaOrigemId: "cc2" })).json).toMatchObject({ campos: { contaOrigemId: "Conta não encontrada. Atualize a página." } });
    expect((await pagar("cartao", { ...corpo, data: "2027-01-21" })).json).toMatchObject({ erro: "A data vai até hoje." });
    expect(await prisma.transferenciaConta.count()).toBe(3);
  });

  it("cartão de outra empresa: 404; cartão sem os dias e conta que não é cartão: 400; sem Fluxo de caixa: 403", async () => {
    const corpo = { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-20", valor: 10 };
    expect((await pagar("cartao2", corpo)).status).toBe(404);
    expect((await pagar("semdias", corpo)).status).toBe(400);
    expect((await pagar("cc", corpo)).status).toBe(400);
    logar({ empresaId: "e2" });
    expect((await pagar("cartao", corpo)).status).toBe(404);
    logar({ fluxo: false });
    expect((await pagar("cartao", corpo)).status).toBe(403);
    expect(await prisma.transferenciaConta.count()).toBe(3);
  });

  it("na conta corrente, cada pagamento é candidato da conciliação (a saída da transferência)", async () => {
    const lista = await candidatosDaConta("e1", "cc", "2027-01-01", "2027-01-31");
    const pags = lista.filter((c) => c.origem === "TRANSFERENCIA").map((c) => [c.tipo, c.valor, c.nome, c.descricao]).sort();
    expect(pags).toEqual([
      ["SAIDA", 100, "Visa Empresa", "Pagamento da fatura jan/2027 — Visa Empresa"],
      ["SAIDA", 200.4, "Visa Empresa", "Pagamento da fatura jan/2027 — Visa Empresa"],
      ["SAIDA", 50, "Visa Empresa", "Pagamento da fatura fev/2027 — Visa Empresa"],
    ].sort());
  });
});
