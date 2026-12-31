/**
 * Conciliação › a regra da linha pendente (lib/financeiro/conciliacao-server › ITEM_PENDENTE), PostgreSQL real.
 * A regra foi reescrita sem OR para o banco responder rápido com anos de extrato. Aqui, a forma antiga (PENDENTE, ou
 * CONCILIADO sem nenhuma ligação que ainda valha) e a nova escolhem as mesmas linhas, em todos os estados da ligação.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/conciliacao-pendente-regra-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_regra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA = new Date("2026-12-10T00:00:00Z");

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Linha pendente do extrato: a mesma escolha nas duas formas (PostgreSQL real)", () => {
  let prisma: any;
  let server: typeof import("@/lib/financeiro/conciliacao-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    server = await import("@/lib/financeiro/conciliacao-server");

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa", cnpj: "12345678000190", email: "e1@x.com" } });
    await prisma.cliente.create({ data: { id: "cli", empresaId: "e1", nome: "Cliente", cpfCnpj: "11222333000181" } });
    for (const id of ["itau", "caixa"]) await prisma.contaBancaria.create({ data: { id, empresaId: "e1", nome: id } });
    const imp = await prisma.extratoImportacao.create({ data: { empresaId: "e1", contaBancariaId: "itau", arquivoNome: "extrato.ofx" } });

    // Cada tipo de ligação, valendo ou não
    const receber = async (id: string, conta: object, baixa: object) => {
      await prisma.contaReceber.create({ data: { id: `cr-${id}`, empresaId: "e1", clienteId: "cli", numero: `CR-${id}`, descricao: id, valor: 10, status: "RECEBIDO", dataVencimento: DIA, ...conta } });
      await prisma.contaReceberRecebimento.create({ data: { id: `r-${id}`, empresaId: "e1", contaReceberId: `cr-${id}`, valor: 10, data: DIA, contaBancariaId: "itau", ...baixa } });
      return { recebimentoId: `r-${id}` };
    };
    const pagar = async (id: string, conta: object, baixa: object) => {
      await prisma.contaPagar.create({ data: { id: `cp-${id}`, empresaId: "e1", numero: `CP-${id}`, fornecedor: "Fornecedor", descricao: id, valorTotal: 10, valorPago: 10, saldoRestante: 0, status: "PAGO_TOTAL", dataVencimento: DIA, ...conta } });
      await prisma.pagamentoContaPagar.create({ data: { id: `p-${id}`, contaPagarId: `cp-${id}`, valor: 10, dataPagamento: DIA, contaBancariaId: "itau", formaPagamento: "PIX", ...baixa } });
      return { pagamentoId: `p-${id}` };
    };
    const transferir = async (id: string, dados: object) => {
      await prisma.transferenciaConta.create({ data: { id: `t-${id}`, empresaId: "e1", contaOrigemId: "itau", contaDestinoId: "caixa", descricao: id, valor: 10, data: DIA, ...dados } });
      return { transferenciaId: `t-${id}` };
    };
    const ligacoes: Record<string, object[]> = {
      semLigacao: [],
      recebimento: [await receber("ok", {}, {})],
      recebimentoEstornado: [await receber("est", {}, { estornadoEm: DIA })],
      receberExcluida: [await receber("exc", { excluidaEm: DIA }, {})],
      receberCancelada: [await receber("can", { status: "CANCELADO" }, {})],
      pagamento: [await pagar("ok", {}, {})],
      pagamentoEstornado: [await pagar("est", {}, { estornadoEm: DIA })],
      pagarCancelada: [await pagar("can", { status: "CANCELADO" }, {})],
      transferencia: [await transferir("ok", {})],
      transferenciaExcluida: [await transferir("exc", { excluidaEm: DIA })],
      desfeita: [{ ...(await receber("desf", {}, {})), desfeitaEm: DIA }],
      umaValeOutraNao: [{ recebimentoId: "r-est" }, { pagamentoId: "p-ok" }],
      vaziaDosTres: [{}],
    };
    let n = 0;
    for (const situacao of ["PENDENTE", "CONCILIADO", "ARQUIVADO"]) for (const [nome, ls] of Object.entries(ligacoes)) {
      const id = `${situacao}-${nome}`;
      await prisma.extratoItem.create({ data: { id, empresaId: "e1", contaBancariaId: "itau", importacaoId: imp.id, data: DIA, valor: 10, descricao: nome, idBanco: `b${n++}`, situacao } });
      for (const l of ls) await prisma.conciliacao.create({ data: { empresaId: "e1", extratoItemId: id, ...l } });
    }
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const escolhidas = async (where: object) => ((await prisma.extratoItem.findMany({ where: { empresaId: "e1", ...where }, select: { id: true } })) as { id: string }[]).map((i) => i.id).sort();

  it("a forma nova escolhe as mesmas linhas da antiga", async () => {
    const antiga = await escolhidas({ OR: [{ situacao: "PENDENTE" }, { situacao: "CONCILIADO", conciliacoes: { none: server.LIGACAO_VALENDO } }] });
    const nova = await escolhidas(server.ITEM_PENDENTE);
    expect(nova).toEqual(antiga);
    // As 13 PENDENTE (com ou sem ligação), as 9 CONCILIADO sem ligação que valha, nenhuma arquivada
    expect(nova.filter((id) => id.startsWith("PENDENTE"))).toHaveLength(13);
    expect(nova.filter((id) => id.startsWith("CONCILIADO"))).toEqual([
      "CONCILIADO-desfeita", "CONCILIADO-pagamentoEstornado", "CONCILIADO-pagarCancelada", "CONCILIADO-receberCancelada",
      "CONCILIADO-receberExcluida", "CONCILIADO-recebimentoEstornado", "CONCILIADO-semLigacao", "CONCILIADO-transferenciaExcluida", "CONCILIADO-vaziaDosTres",
    ]);
    expect(nova.filter((id) => id.startsWith("ARQUIVADO"))).toEqual([]);
  });

  it("a coluna Conciliações conta as mesmas linhas", async () => {
    const resumo = await server.resumoConciliacaoDasContas("e1");
    expect(resumo.get("itau")?.pendencias).toBe((await escolhidas(server.ITEM_PENDENTE)).length);
  });
});
