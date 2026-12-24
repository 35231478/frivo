/**
 * Fluxo e extrato, F5 (docs/fluxo-extrato/proposta.md, Parte 2), PostgreSQL real: as ações em lote do extrato.
 *  - Definir como quitado: receita e despesa em aberto viram recebida e paga, pelas regras das listas;
 *  - Definir como em aberto: o recebimento e o pagamento são estornados, com o motivo;
 *  - Alterar data prevista: a data da conta em aberto;
 *  - Alterar conta: a conta do recebimento sem conta ("(Em branco)") e o saldo das contas acompanham;
 *  - só da empresa; sem acesso a Contas a receber, as receitas ficam de fora.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f5-acoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f5_acoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F5: ações em lote do extrato (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/extrato-lote-server");
  let mov: typeof import("@/lib/financeiro/movimentos-server");
  let ext: typeof import("@/lib/financeiro/extrato-server");
  const base = { empresaId: "e1", usuarioId: "u1", podeReceber: true };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/extrato-lote-server");
    mov = await import("@/lib/financeiro/movimentos-server");
    ext = await import("@/lib/financeiro/extrato-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Marina", email: "m@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Outro cliente", cpfCnpj: "11222333000262" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2026-11-30") },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
    const cr = (id: string, empresaId: string, extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: "Manutenção", valor: 1000, status: "A_RECEBER", ...extra,
    } });
    await cr("aberta", "e1", { dataVencimento: dia("2026-12-15"), contaBancariaId: "inter" });
    await cr("mudar", "e1", { valor: 200, dataVencimento: dia("2026-12-18") });
    // Recebida sem conta (de antes): "(Em branco)" no extrato
    await cr("branco", "e1", { status: "RECEBIDO", valor: 70, valorRecebido: 70 });
    await prisma.contaReceberRecebimento.create({ data: { id: "rb", empresaId: "e1", contaReceberId: "branco", valor: 70, data: dia("2026-12-03") } });
    await cr("da-outra", "e2", { dataVencimento: dia("2026-12-15") });
    await prisma.contaPagar.create({ data: {
      id: "aluguel", empresaId: "e1", numero: "CP-aluguel", fornecedor: "Imobiliária", descricao: "Aluguel", valorTotal: 800, saldoRestante: 800,
      status: "PENDENTE", dataVencimento: dia("2026-12-12"), contaBancariaId: "itau",
    } });
    await prisma.contaPagar.create({ data: {
      id: "luz", empresaId: "e1", numero: "CP-luz", fornecedor: "Energia", descricao: "Conta de luz", valorTotal: 300, saldoRestante: 300,
      status: "PENDENTE", dataVencimento: dia("2026-12-20"), contaBancariaId: "itau",
    } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("Definir como quitado: a receita e a despesa viram realizadas, cada uma na conta dela; a transferência fica de fora", async () => {
    const r = await srv.executarLoteExtrato({ ...base, acao: "quitar", linhas: ["ar-aberta", "ap-aluguel", "ts-x", "r-rb"], data: "2026-12-10" });
    expect(r.feitas.map((f) => f.id).sort()).toEqual(["ap-aluguel", "ar-aberta"]);
    expect(r.ignoradas.map((i) => i.id).sort()).toEqual(["r-rb", "ts-x"]);
    const c = await prisma.contaReceber.findUnique({ where: { id: "aberta" } });
    expect(c.status).toBe("RECEBIDO");
    const p = await prisma.contaPagar.findUnique({ where: { id: "aluguel" }, include: { pagamentos: true } });
    expect([p.status, p.pagamentos.length, p.pagamentos[0].contaBancariaId]).toEqual(["PAGO_TOTAL", 1, "itau"]);
    const s = await mov.saldosDaEmpresa("e1", AGORA);
    expect([s.porConta.get("inter"), s.porConta.get("itau")]).toEqual([2000, -300]);
  });

  it("Definir como em aberto: estorna com o motivo e as duas voltam para em aberto", async () => {
    const e = await ext.extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31" }, AGORA);
    const realizadas = e.linhas.filter((l) => l.realizada && (l.contaId === "aberta" || l.contaId === "aluguel")).map((l) => l.id);
    expect(realizadas).toHaveLength(2);
    const sem = await srv.executarLoteExtrato({ ...base, acao: "abrir", linhas: realizadas, motivo: "Baixa errada" });
    expect(sem.feitas).toHaveLength(2);
    expect((await prisma.contaReceber.findUnique({ where: { id: "aberta" } })).status).not.toBe("RECEBIDO");
    expect((await prisma.contaPagar.findUnique({ where: { id: "aluguel" } })).status).not.toBe("PAGO_TOTAL");
    const est = await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: "aberta" } });
    expect([est.motivoEstorno, est.estornadoPorId]).toEqual(["Baixa errada", "u1"]);
  });

  it("Alterar data prevista: a data da conta em aberto muda; a realizada fica de fora", async () => {
    const r = await srv.executarLoteExtrato({ ...base, acao: "data", linhas: ["ar-mudar", "r-rb"], data: "2026-12-28" });
    expect(r.feitas.map((f) => f.id)).toEqual(["ar-mudar"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "mudar" } })).dataVencimento.toISOString().slice(0, 10)).toBe("2026-12-28");
  });

  it("Alterar conta: o recebimento sem conta vai para o Itaú, e o saldo do Itaú acompanha", async () => {
    const antes = await mov.saldosDaEmpresa("e1", AGORA);
    const r = await srv.executarLoteExtrato({ ...base, acao: "conta", linhas: ["r-rb", "ar-mudar"], contaBancariaId: "itau" });
    expect(r.feitas.map((f) => f.id).sort()).toEqual(["ar-mudar", "r-rb"]);
    expect(r.feitas.find((f) => f.id === "r-rb")!.detalhe).toMatch(/\(Em branco\) → Itaú/);
    const s = await mov.saldosDaEmpresa("e1", AGORA);
    expect(s.porConta.get("itau")).toBe(antes.porConta.get("itau")! + 70);
    expect((await prisma.contaReceber.findUnique({ where: { id: "mudar" } })).contaBancariaId).toBe("itau");
    // A despesa em aberto aparece na conta de pagamento dela; trocada no lote, o extrato acompanha
    await srv.executarLoteExtrato({ ...base, acao: "conta", linhas: ["ap-aluguel"], contaBancariaId: "inter" });
    const e = await ext.extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31", contas: "inter" }, AGORA);
    expect(e.linhas.find((l) => l.id === "ap-aluguel")?.contaBancariaId).toBe("inter");
  });

  it("multiempresa: a conta e os registros de outra empresa não entram", async () => {
    const r = await srv.executarLoteExtrato({ ...base, acao: "data", linhas: ["ar-da-outra"], data: "2026-12-30" });
    expect(r.feitas).toEqual([]);
    expect(r.ignoradas[0].motivo).toMatch(/não encontrad/);
    expect((await prisma.contaReceber.findUnique({ where: { id: "da-outra" } })).dataVencimento.toISOString().slice(0, 10)).toBe("2026-12-15");
    await expect(srv.executarLoteExtrato({ ...base, acao: "conta", linhas: ["ar-mudar"], contaBancariaId: "outra" })).rejects.toThrow(/Conta não encontrada/);
  });

  it("sem acesso a Contas a receber: as receitas ficam de fora, a despesa entra", async () => {
    const r = await srv.executarLoteExtrato({ ...base, podeReceber: false, acao: "data", linhas: ["ar-mudar", "ap-aluguel"], data: "2026-12-20" });
    expect(r.feitas.map((f) => f.id)).toEqual(["ap-aluguel"]);
    expect(r.ignoradas).toEqual([{ id: "ar-mudar", numero: "", motivo: "Sem acesso a Contas a receber." }]);
  });

  it("Marcar e Desmarcar como agendado: o lote do pagar marca quando e quem, sem mexer no saldo; a receita fica de fora", async () => {
    const r = await srv.executarLoteExtrato({ ...base, acao: "agendar", linhas: ["ap-luz", "ar-mudar"] });
    expect(r.feitas.map((f) => f.id)).toEqual(["ap-luz"]);
    expect(r.ignoradas).toEqual([{ id: "ar-mudar", numero: "", motivo: "Agendado só existe na despesa." }]);
    let luz = await prisma.contaPagar.findUnique({ where: { id: "luz" } });
    expect(luz.agendadoEm).toBeInstanceOf(Date);
    expect(luz.agendadoPorId).toBe("u1");
    expect([luz.status, Number(luz.saldoRestante)]).toEqual(["PENDENTE", 300]);
    // De novo: já está agendada (a regra do lote do pagar)
    const de = await srv.executarLoteExtrato({ ...base, acao: "agendar", linhas: ["ap-luz"] });
    expect(de.ignoradas.map((i) => i.motivo)).toEqual(["Já está agendada."]);
    await srv.executarLoteExtrato({ ...base, acao: "desagendar", linhas: ["ap-luz"] });
    luz = await prisma.contaPagar.findUnique({ where: { id: "luz" } });
    expect([luz.agendadoEm, luz.agendadoPorId]).toEqual([null, null]);
  });

  it("caçada FI4-1 e FI4-2: Alterar conta respeita o boleto emitido e a liquidação do boleto, e anota a troca na despesa e no pagamento", async () => {
    await prisma.contaReceber.create({ data: {
      id: "boleto", empresaId: "e1", clienteId: "c1", numero: "CR-boleto", descricao: "Manutenção", valor: 500, status: "A_RECEBER",
      dataVencimento: dia("2026-12-22"), contaBancariaId: "inter", boletoStatus: "EMITIDO",
    } });
    await prisma.contaReceber.create({ data: {
      id: "liquidada", empresaId: "e1", clienteId: "c1", numero: "CR-liq", descricao: "Manutenção", valor: 90, valorRecebido: 90, status: "RECEBIDO", contaBancariaId: "inter",
    } });
    await prisma.contaReceberRecebimento.create({ data: { id: "rbol", empresaId: "e1", contaReceberId: "liquidada", valor: 90, data: dia("2026-12-05"), contaBancariaId: "inter", origem: "BOLETO" } });
    const r = await srv.executarLoteExtrato({ ...base, acao: "conta", linhas: ["ar-boleto", "r-rbol"], contaBancariaId: "itau" });
    expect(r.feitas).toEqual([]);
    expect(r.ignoradas.map((i: any) => i.motivo)).toEqual(["Boleto emitido: a conta é a do boleto.", srv.MSG_RECEBIMENTO_BOLETO]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "boleto" } })).contaBancariaId).toBe("inter");
    expect((await prisma.contaReceberRecebimento.findUnique({ where: { id: "rbol" } })).contaBancariaId).toBe("inter");

    // A despesa e o pagamento: a troca aparece na linha do tempo da despesa
    await prisma.contaPagar.create({ data: {
      id: "gas", empresaId: "e1", numero: "CP-gas", fornecedor: "Posto", descricao: "Combustível", valorTotal: 150, valorPago: 150, saldoRestante: 0,
      status: "PAGO_TOTAL", dataVencimento: dia("2026-12-04"), contaBancariaId: "itau",
    } });
    await prisma.pagamentoContaPagar.create({ data: { id: "pgas", contaPagarId: "gas", valor: 150, dataPagamento: dia("2026-12-04"), contaBancariaId: "itau" } });
    const d = await srv.executarLoteExtrato({ ...base, acao: "conta", linhas: ["ap-luz", "p-pgas"], contaBancariaId: "inter" });
    expect(d.feitas.length).toBe(2);
    const eventos = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: { in: ["luz", "gas"] } }, orderBy: { criadoEm: "asc" } });
    expect(eventos.map((e: any) => [e.contaPagarId, e.tipo, e.detalhe])).toEqual([
      ["luz", "EDITADA", "Conta: Itaú → Inter PJ (ação em lote do extrato)"],
      ["gas", "EDITADA", "Conta: Itaú → Inter PJ (pagamento de 04/12/2026) (ação em lote do extrato)"],
    ]);
  });
});
