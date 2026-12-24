/**
 * Fluxo e extrato, F2 (docs/fluxo-extrato/proposta.md, Parte 2), PostgreSQL real: o extrato da empresa.
 *  - as linhas são só da empresa (recebimentos, pagamentos, contas a receber e a pagar em aberto);
 *  - a conta inativa fica fora do "Selecionar todas", como fica fora do saldo das contas ativas (F1);
 *  - a vencida em aberto fica na data dela e fora do saldo; a parcelada entra pelas parcelas; a excluída fica fora;
 *  - sem o que está em aberto, o saldo final do extrato até hoje é o total do F1 (contas ativas e "(Em branco)").
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f2-extrato-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f2_extrato_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F2: o extrato da empresa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Outro cliente", cpfCnpj: "11222333000262" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 0, saldoInicialEm: dia("2026-12-01"), ativo: false },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 5000, saldoInicialEm: dia("2026-11-30") },
    ] });

    const cr = (id: string, empresaId: string, extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: "Manutenção", valor: 1000, status: "A_RECEBER", ...extra,
    } });
    const rec = (crId: string, empresaId: string, contaBancariaId: string, valor: number, d: string) =>
      prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId: crId, contaBancariaId, valor, data: dia(d) } });

    // Recebida em parte: o recebimento e o saldo (duas linhas)
    await cr("parcial", "e1", { valorRecebido: 300, dataVencimento: dia("2026-12-20"), contaBancariaId: "inter" });
    await rec("parcial", "e1", "inter", 300, "2026-12-02");
    await cr("itau", "e1", { status: "RECEBIDO", valorRecebido: 100 });
    await rec("itau", "e1", "itau", 100, "2026-12-04");
    await cr("vencida", "e1", { status: "ATRASADO", valor: 400, dataVencimento: dia("2026-11-20"), contaBancariaId: "inter" });
    await cr("excluida", "e1", { dataVencimento: dia("2026-12-15"), excluidaEm: dia("2026-12-05") });
    // A parcelada: o lançamento fica fora, a parcela entra
    await cr("lanc", "e1", { status: "PARCELADO", valor: 900, dataVencimento: dia("2026-12-18") });
    await cr("parc", "e1", { valor: 450, dataVencimento: dia("2026-12-18"), lancamentoId: "lanc", parcelaNumero: 1, parcelaTotal: 2 });

    const cp = (id: string, empresaId: string, extra: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
      id, empresaId, numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: "Gás", valorTotal: 120, saldoRestante: 0, status: "PAGO_TOTAL", ...extra,
    } });
    // Parcelada: a paga e a em aberto mostram o número da parcela
    await cp("gas", "e1", { parcelaNumero: 1, parcelaTotal: 3 });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "gas", valor: 120, dataPagamento: dia("2026-12-05") } });
    await cp("aluguel", "e1", { valorTotal: 800, saldoRestante: 800, status: "PENDENTE", dataVencimento: dia("2026-12-12") });

    // A outra empresa: nada disso pode aparecer na e1
    await cr("da-outra", "e2", { dataVencimento: dia("2026-12-15") });
    await rec("da-outra", "e2", "outra", 7777, "2026-12-02");
    await cp("da-outra-p", "e2", { valorTotal: 3333, saldoRestante: 3333, status: "PENDENTE", dataVencimento: dia("2026-12-12") });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("as linhas do mês: só da empresa, também da conta inativada, e com a parcela no lugar do lançamento", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { mes: "2026-12" }, AGORA);
    expect(e.saldoAnterior).toBe(1000);
    expect(e.linhas.map((l) => [l.numero, l.dia, l.situacao, l.valor, l.contaBancariaId, l.parcela, l.saldo])).toEqual([
      ["CR-parcial", "2026-12-02", "RECEBIDO", 300, "inter", null, 1300],
      // Recebido na conta que foi inativada depois: continua no mês em que aconteceu
      ["CR-itau", "2026-12-04", "RECEBIDO", 100, "itau", null, 1400],
      ["CP-gas", "2026-12-05", "PAGO", 120, null, "1/3", 1280],
      ["CP-aluguel", "2026-12-12", "EM_ABERTO", 800, null, null, 480],
      ["CR-parc", "2026-12-18", "EM_ABERTO", 450, null, "1/2", 930],
      ["CR-parcial", "2026-12-20", "EM_ABERTO", 700, "inter", null, 1630],
    ]);
    expect(e.totais.total).toEqual({ v: 630, q: 6 });
    // Os cards seguem os filtros (menos o próprio card): só as despesas dão −920 em 2 lançamentos
    const despesas = await extratoDaEmpresa("e1", { mes: "2026-12", tipo: "DESPESA" }, AGORA);
    expect(despesas.totais.receitasEmAberto).toEqual({ v: 0, q: 0 });
    expect(despesas.totais.despesasEmAberto).toEqual({ v: 800, q: 1 });
    expect(despesas.totais.total).toEqual({ v: -920, q: 2 });
    const comCard = await extratoDaEmpresa("e1", { mes: "2026-12", card: "DESPESAS_ABERTO" }, AGORA);
    expect(comCard.visiveis.map((l) => l.numero)).toEqual(["CP-aluguel"]);
    expect(comCard.totais).toEqual(e.totais);
  });

  it("a vencida em aberto: no mês dela, com o selo Vencido, sem mexer no saldo", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { mes: "2026-11" }, AGORA);
    expect(e.linhas.map((l) => [l.numero || l.descricao, l.situacao, l.saldo])).toEqual([
      ["CR-vencida", "VENCIDO", 0], ["Saldo inicial de Inter PJ", "SALDO_INICIAL", 1000],
    ]);
  });

  it("sem o que está em aberto, o saldo até hoje é o total do F1", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const e = await extratoDaEmpresa("e1", { de: "2026-11-01", ate: "2026-12-10" }, AGORA);
    const { entraNoSaldo } = await import("@/lib/financeiro/extrato");
    const aberto = e.linhas.filter((l) => !l.realizada && entraNoSaldo(l)).reduce((t, l) => t + (l.tipo === "ENTRADA" ? l.valor : -l.valor), 0);
    const s = await saldosDaEmpresa("e1", AGORA);
    // A conta inativada aqui ficou com 100,00 (dado antigo: hoje ela só se inativa com saldo zero, D-15)
    expect(s.porConta.get("itau")).toBe(100);
    expect(Math.round((e.saldoFinal - aberto - 100) * 100)).toBe(Math.round(s.total * 100));
  });

  it("a outra empresa vê só o dela", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e2", { mes: "2026-12" }, AGORA);
    expect(e.linhas.map((l) => l.numero)).toEqual(["CR-da-outra", "CP-da-outra-p", "CR-da-outra"]);
    expect(e.contas.map((c) => c.id)).toEqual(["outra"]);
  });

  it("conta de outra empresa na URL não entra", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { mes: "2026-12", contas: "outra" }, AGORA);
    expect(e.linhas).toEqual([]);
    expect([...e.escolhidas]).toEqual([]);
  });

  // Por último: muda as contas da e1 (forma, previsão, agendado, cadastro)
  it("Mais filtros e colunas do CA: forma, origem, previsão, recorrência, agendamento e cadastro vêm da conta da linha", async () => {
    await prisma.contaReceber.update({ where: { id: "parcial" }, data: { formaPagamento: "PIX", previsaoRecebimento: dia("2026-12-22"), criadoEm: new Date("2026-11-10T13:00:00Z") } });
    await prisma.contaPagar.update({ where: { id: "aluguel" }, data: { formaPagamento: "BOLETO", agendadoEm: new Date("2026-12-09T12:00:00Z"), criadoEm: new Date("2026-12-01T02:30:00Z") } });
    await prisma.contaPagar.update({ where: { id: "gas" }, data: { agendadoEm: new Date("2026-12-04T12:00:00Z") } });
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { marcarDadosDoLancamento } = await import("@/lib/financeiro/extrato-lancamento-server");

    // Sem esses filtros o extrato não busca nada a mais (o Fluxo usa o mesmo extrato); a página marca as linhas que mostra
    const e = await extratoDaEmpresa("e1", { mes: "2026-12" }, AGORA);
    expect(e.linhas.every((l) => !l.lancamento)).toBe(true);
    await marcarDadosDoLancamento("e1", e.linhas);
    expect(e.linhas.map((l) => [l.numero, l.lancamento?.forma, l.lancamento?.origem, l.lancamento?.previsao, l.lancamento?.agendado, l.lancamento?.recorrente])).toEqual([
      ["CR-parcial", "PIX", "MANUAL", "2026-12-22", false, false],
      ["CR-itau", null, "MANUAL", null, false, false],
      // O pagamento feito não é mais agendamento, mesmo com a conta marcada antes
      ["CP-gas", null, "MANUAL", null, false, false],
      ["CP-aluguel", "BOLETO", "MANUAL", null, true, false],
      ["CR-parc", null, "MANUAL", null, false, false],
      ["CR-parcial", "PIX", "MANUAL", "2026-12-22", false, false],
    ]);
    // O cadastro é o dia de Brasília: 01/12 às 02:30 UTC é 30/11 à noite
    expect(e.linhas.find((l) => l.numero === "CP-aluguel")!.lancamento!.cadastro).toBe("2026-11-30");

    // Com um desses filtros, o extrato marca todas as linhas antes de filtrar
    const num = async (sp: Record<string, string>) => (await extratoDaEmpresa("e1", { mes: "2026-12", ...sp }, AGORA)).visiveis.map((l) => l.numero);
    expect(await num({ forma: "PIX" })).toEqual(["CR-parcial", "CR-parcial"]);
    expect(await num({ agendamento: "AGENDADO" })).toEqual(["CP-aluguel"]);
    expect(await num({ prevDe: "2026-12-20", prevAte: "2026-12-31" })).toEqual(["CR-parcial", "CR-parcial"]);
    expect(await num({ cadAte: "2026-11-30" })).toEqual(["CR-parcial", "CP-aluguel", "CR-parcial"]);
    expect(await num({ origem: "MANUAL", recorrencia: "NAO", forma: "BOLETO" })).toEqual(["CP-aluguel"]);
    expect(await num({ recorrencia: "SIM" })).toEqual([]);
    // A outra empresa não enxerga a conta da e1 nem pelo id
    const linhaDaE1 = { ...e.linhas[0], lancamento: undefined };
    await marcarDadosDoLancamento("e2", [linhaDaE1]);
    expect(linhaDaE1.lancamento).toBeUndefined();
  });
});
