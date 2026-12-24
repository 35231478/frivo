/**
 * Fluxo e extrato, F3 (docs/fluxo-extrato/proposta.md, Parte 3), PostgreSQL real: a transferência entre contas.
 *  - criar grava uma linha e mexe no saldo das duas contas (F1) e no extrato (F2), sem receita nem despesa;
 *  - editar troca contas, data e valor; a conta inativa que já estava pode continuar;
 *  - excluir guarda quem e quando, e a transferência sai de todas as somas;
 *  - só da empresa: conta de outra empresa não entra; transferência de outra empresa responde "não encontrada";
 *  - a conta com transferência não se exclui (a mensagem diz por quê; o banco barra também).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f3-transferencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f3_transf_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F3: a transferência entre contas (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/transferencias-server");
  let mov: typeof import("@/lib/financeiro/movimentos-server");
  let ext: typeof import("@/lib/financeiro/extrato-server");
  let regras: typeof import("@/lib/financeiro/transferencias");
  const dados = (extra: Record<string, unknown> = {}) =>
    regras.transferenciaSchema.parse({ contaOrigemId: "inter", contaDestinoId: "itau", descricao: "Reserva", data: "2026-12-05", valor: 300, ...extra });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/transferencias-server");
    mov = await import("@/lib/financeiro/movimentos-server");
    ext = await import("@/lib/financeiro/extrato-server");
    regras = await import("@/lib/financeiro/transferencias");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Marina", email: "m@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2026-11-30") },
      { id: "velha", empresaId: "e1", nome: "Conta velha", saldoInicial: 0, saldoInicialEm: dia("2026-11-30"), ativo: false },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 5000, saldoInicialEm: dia("2026-11-30") },
      { id: "outra2", empresaId: "e2", nome: "Conta 2 da outra", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let id = "";

  it("criar: grava quem lançou; o saldo sai do Inter e entra no Itaú; o total da empresa não muda", async () => {
    const antes = await mov.saldosDaEmpresa("e1", AGORA);
    const r = await srv.criarTransferencia("e1", "u1", dados(), AGORA);
    expect(r.ok).toBe(true);
    id = (r as { id: string }).id;
    const t = await prisma.transferenciaConta.findUnique({ where: { id } });
    expect([t.empresaId, t.criadoPorId, Number(t.valor), t.data.toISOString().slice(0, 10), t.excluidaEm]).toEqual(["e1", "u1", 300, "2026-12-05", null]);
    const s = await mov.saldosDaEmpresa("e1", AGORA);
    expect([s.porConta.get("inter"), s.porConta.get("itau"), s.total]).toEqual([700, 800, antes.total]);
  });

  it("no extrato: duas linhas Transferido; os totais de receitas e despesas não contam; uma conta só vê o lado dela", async () => {
    const e = await ext.extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31" }, AGORA);
    expect(e.linhas.map((l) => [l.id, l.situacao, l.tipo, l.valor, l.nome, l.saldo])).toEqual([
      [`te-${id}`, "TRANSFERIDO", "ENTRADA", 300, "Inter PJ", 1800],
      [`ts-${id}`, "TRANSFERIDO", "SAIDA", 300, "Itaú", 1500],
    ]);
    expect(e.totais.total).toEqual({ v: 0, q: 0 });
    const itau = await ext.extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31", contas: "itau" }, AGORA);
    expect(itau.linhas.map((l) => [l.id, l.saldo])).toEqual([[`te-${id}`, 800]]);
    // O fluxo diário (F4) mostra a transferência nas colunas dela; com as duas contas, se anula
    const fc = await import("@/lib/financeiro/fluxo-caixa-server");
    const f = await fc.fluxoDiarioDaEmpresa("e1", { mes: "2026-12" }, AGORA);
    expect(f.totais).toEqual({ recebimentos: 0, pagamentos: 0, transferenciasEntrada: 300, transferenciasSaida: 300 });
    expect(f.saldoFinal).toBe(f.saldoAnterior);
  });

  it("criar barra: conta de outra empresa, conta inativa e data depois de hoje, cada erro no campo dele", async () => {
    const r1 = await srv.criarTransferencia("e1", "u1", dados({ contaDestinoId: "outra" }), AGORA);
    expect(r1).toMatchObject({ ok: false, status: 400, campos: { contaDestinoId: regras.MSG_CONTA_NAO_ENCONTRADA } });
    const r2 = await srv.criarTransferencia("e1", "u1", dados({ contaOrigemId: "velha" }), AGORA);
    expect(r2).toMatchObject({ ok: false, campos: { contaOrigemId: regras.MSG_CONTA_INATIVA } });
    const r3 = await srv.criarTransferencia("e1", "u1", dados({ data: "2026-12-11" }), AGORA);
    expect(r3).toMatchObject({ ok: false, campos: { data: regras.MSG_DATA_FUTURA } });
    // A outra empresa não usa as contas da e1
    const r4 = await srv.criarTransferencia("e2", null, dados({ contaOrigemId: "outra", contaDestinoId: "inter" }), AGORA);
    expect(r4).toMatchObject({ ok: false, campos: { contaDestinoId: regras.MSG_CONTA_NAO_ENCONTRADA } });
    expect(await prisma.transferenciaConta.count()).toBe(1);
  });

  it("editar: troca valor e data; outra empresa não acha; a conta inativa que já estava pode continuar", async () => {
    expect(await srv.editarTransferencia("e2", id, dados(), AGORA)).toMatchObject({ ok: false, status: 404 });
    expect(await srv.transferenciaParaEditar("e2", id)).toBeNull();
    expect(await srv.editarTransferencia("e1", id, dados({ valor: 250, data: "2026-12-04" }), AGORA)).toEqual({ ok: true, id });
    expect(await srv.transferenciaParaEditar("e1", id)).toEqual({ id, contaOrigemId: "inter", contaDestinoId: "itau", data: "2026-12-04", valor: 250, descricao: "Reserva" });
    // Uma transferência com a conta que depois foi inativada
    await prisma.contaBancaria.update({ where: { id: "velha" }, data: { ativo: true } });
    const v = await srv.criarTransferencia("e1", "u1", dados({ contaOrigemId: "velha", valor: 10 }), AGORA);
    await prisma.contaBancaria.update({ where: { id: "velha" }, data: { ativo: false } });
    const idV = (v as { id: string }).id;
    expect(await srv.editarTransferencia("e1", idV, dados({ contaOrigemId: "velha", valor: 20 }), AGORA)).toEqual({ ok: true, id: idV });
    expect(await srv.editarTransferencia("e1", idV, dados({ contaOrigemId: "inter", contaDestinoId: "velha", valor: 20 }), AGORA))
      .toMatchObject({ ok: false, campos: { contaDestinoId: regras.MSG_CONTA_INATIVA } });
    expect(await srv.excluirTransferencia("e1", idV, "u1", AGORA)).toEqual({ ok: true, id: idV });
  });

  it("a transferência invertida se corrige em Editar, e o Histórico guarda quem mudou e o que mudou", async () => {
    const auto = regras.descricaoDaTransferencia;
    const c = await srv.criarTransferencia("e1", "u1", dados({ valor: 33, descricao: auto("Itaú", "Inter"), contaOrigemId: "itau", contaDestinoId: "inter" }), AGORA);
    const idI = (c as { id: string }).id;
    const nomes = Object.fromEntries((await prisma.contaBancaria.findMany({ where: { id: { in: ["inter", "itau"] } } })).map((b: { id: string; nome: string }) => [b.id, b.nome]));
    const antes = await prisma.empresaEvento.count({ where: { empresaId: "e1", tipo: "TRILHA_TRANSFERENCIA" } });
    expect(await srv.editarTransferencia("e1", idI, dados({ valor: 33, descricao: "Reserva do mês" }), AGORA, undefined, "u1")).toEqual({ ok: true, id: idI });
    const eventos = await prisma.empresaEvento.findMany({ where: { empresaId: "e1", tipo: "TRILHA_TRANSFERENCIA" }, orderBy: { criadoEm: "asc" } });
    expect(eventos.length).toBe(antes + 1);
    expect(eventos.at(-1)).toMatchObject({ usuarioId: "u1" });
    expect(eventos.at(-1).detalhe).toContain(`Editou a transferência “Reserva do mês”\nConta de origem: ${nomes.itau} → ${nomes.inter}\nConta de destino: ${nomes.inter} → ${nomes.itau}`);
    // Salvar sem mudar nada não cria linha
    await srv.editarTransferencia("e1", idI, dados({ valor: 33, descricao: "Reserva do mês" }), AGORA, undefined, "u1");
    expect(await prisma.empresaEvento.count({ where: { empresaId: "e1", tipo: "TRILHA_TRANSFERENCIA" } })).toBe(antes + 1);
    expect(await srv.excluirTransferencia("e1", idI, "u1", AGORA)).toEqual({ ok: true, id: idI });
  });

  it("excluir: outra empresa não acha; guarda quem e quando; sai do saldo; excluir de novo não acha", async () => {
    expect(await srv.excluirTransferencia("e2", id, null, AGORA)).toMatchObject({ ok: false, status: 404 });
    expect(await srv.excluirTransferencia("e1", id, "u1", AGORA)).toEqual({ ok: true, id });
    const t = await prisma.transferenciaConta.findUnique({ where: { id } });
    expect([t.excluidaPorId, t.excluidaEm?.toISOString()]).toEqual(["u1", AGORA.toISOString()]);
    const s = await mov.saldosDaEmpresa("e1", AGORA);
    expect([s.porConta.get("inter"), s.porConta.get("itau")]).toEqual([1000, 500]);
    expect(await srv.excluirTransferencia("e1", id, "u1", AGORA)).toMatchObject({ ok: false, status: 404 });
    expect(await srv.editarTransferencia("e1", id, dados(), AGORA)).toMatchObject({ ok: false, status: 404 });
  });

  it("a conta com transferência (mesmo excluída) não se exclui: a mensagem diz por quê, e o banco barra", async () => {
    const { motivoNaoExcluirConta } = await import("@/lib/financeiro/contas-bancarias-server");
    expect(await motivoNaoExcluirConta("e1", "itau")).toMatch(/transferências passam por ela/);
    expect(await motivoNaoExcluirConta("e2", "outra")).toBeNull();
    await expect(prisma.contaBancaria.delete({ where: { id: "itau" } })).rejects.toThrow();
  });

  it("caçada FI4-5: a conta de um contrato ou de uma recorrência não se exclui (antes ficavam sem conta, sem aviso)", async () => {
    const { motivoNaoExcluirConta } = await import("@/lib/financeiro/contas-bancarias-server");
    await prisma.contaBancaria.create({ data: { id: "livre", empresaId: "e1", nome: "Conta livre", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") } });
    expect(await motivoNaoExcluirConta("e1", "livre")).toBeNull();
    await prisma.cliente.create({ data: { id: "cli-fi45", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    await prisma.contrato.create({ data: { id: "ct-fi45", empresaId: "e1", clienteId: "cli-fi45", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: dia("2026-01-01"), contaBancariaId: "livre" } });
    await prisma.contaPagarRecorrencia.create({ data: { id: "rp-fi45", empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária", diaVencimento: 10, valor: 800, inicioAno: 2026, inicioMes: 1, contaBancariaId: "livre" } });
    expect(await motivoNaoExcluirConta("e1", "livre")).toBe(
      "Excluir bloqueado: 1 contrato recebe nela e 1 recorrência usa esta conta. Inative para tirá-la dos lançamentos novos.");
    // outra empresa: o mesmo id de conta não conta os contratos de e1
    expect(await motivoNaoExcluirConta("e2", "livre")).toBeNull();
    await prisma.contaPagarRecorrencia.delete({ where: { id: "rp-fi45" } });
    await prisma.contrato.delete({ where: { id: "ct-fi45" } });
  });
});
