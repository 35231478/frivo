/**
 * Conciliação bancária, PR1 (integridade), PostgreSQL real: o que está conciliado com uma linha do extrato do banco
 * não se estorna, cancela, exclui, renegocia, marca como perda nem muda de valor, data ou conta sem desfazer a
 * conciliação antes (regra do Conta Azul). "Desfazer conciliação e estornar" faz as duas coisas numa transação só:
 * a linha do banco volta para as pendentes.
 *  - estorno do recebimento e do pagamento: 409 com as linhas do banco; sem acesso ao fluxo de caixa, sem o botão;
 *    desfazer e estornar: a baixa sai, a ligação fica guardada como desfeita e a linha volta para PENDENTE;
 *  - perda, renegociação, exclusão da conta a receber, cancelamento da conta a pagar: recusados;
 *  - lotes (contas a receber, contas a pagar e extrato): a conciliada sai como ignorada, com o motivo; o resto segue;
 *  - transferência conciliada: só a descrição muda; excluir pede desfazer;
 *  - desfazer importação de planilha com conta conciliada: recusado inteiro, com o porquê;
 *  - nada da outra empresa;
 *  - os casos que dão problema: conciliou no lançamento errado, OFX importado em dobro e período sobreposto, estorno
 *    feito pelo banco depois da baixa, Pix com boleto aberto, transferência D+1, pagamento em duplicidade.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-guarda-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_guarda_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const DEZ = { de: "2026-12-01", ate: "2026-12-31" };

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", semFluxo = false) => {
  const permissoes = permissoesTotais();
  if (semFluxo) permissoes.financeiro.fluxoCaixa = false;
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const estornarReceber = (contaId: string, recebimentoId: string, extra: Record<string, unknown> = {}) =>
  chamar("contas-receber/[id]/recebimentos/estornar", "POST", { id: contaId }, { recebimentoId, motivo: "Baixa lançada errada", ...extra });
const estornarPagar = (contaId: string, pagamentoId: string, extra: Record<string, unknown> = {}) =>
  chamar("contas-pagar/[id]/pagamentos/estornar", "POST", { id: contaId }, { pagamentoId, motivo: "Pagamento lançado errado", ...extra });

const ofx = (linhas: [string, string, string, string][], de = "20261201", ate = "20261209") => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>${de}<DTEND>${ate}
${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const LINHAS: [string, string, string, string][] = [
  ["B1", "20261203", "300.00", "PIX JOAO"],            // recebimento de R-1 (conciliado)
  ["B2", "20261204", "-80.00", "BOLETO FORNECEDOR"],    // pagamento de P-1 (conciliado)
  ["B3", "20261205", "100.00", "PIX MARIA PARCIAL"],    // recebimento parcial de R-2 (conciliado)
  ["B4", "20261206", "500.00", "TED DO CAIXA"],         // transferência D+1 (a transferência é do dia 5)
  ["B5", "20261207", "-40.00", "PAGTO PARCIAL"],        // pagamento parcial de P-2 (conciliado)
  ["B6", "20261208", "-300.00", "DEVOLUCAO PIX JOAO"],  // o banco devolveu o Pix de R-1 depois da baixa
  ["B7", "20261208", "200.00", "PIX CLIENTE BOLETO"],   // Pix de quem tinha boleto aberto (R-4)
  ["B8", "20261209", "-60.00", "PAGTO LUZ"],            // pago uma vez no banco; no Frivo, duas vezes (P-3 e P-4)
  ["B9", "20261209", "150.00", "PIX CARLOS"],           // conciliada no lançamento errado (R-5 em vez de R-6)
];

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação: guarda de integridade (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/conciliacao-server");
  const item: Record<string, string> = {};
  const rec: Record<string, string> = {};
  const pag: Record<string, string> = {};
  const conciliar = async (linha: string, chave: string) => {
    const r = await srv.conciliar({ empresaId: "e1", usuarioId: "u1", itemId: item[linha], chave }, AGORA);
    expect(r).toMatchObject({ ok: true });
  };
  const situacao = async (linha: string) => (await prisma.extratoItem.findUnique({ where: { id: item[linha] } })).situacao;
  const importar = async (texto: string) => srv.importarExtrato({ empresaId: "e1", contaId: "c1", usuarioId: "u1", arquivoNome: "extrato.ofx", bytes: new TextEncoder().encode(texto) });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO ${SCHEMA};`, "-f", path.join(RAIZ, "prisma/sql/2027-05-21_conciliacao_bancaria.sql")], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/conciliacao-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "c2", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXINHA", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" }] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Devoluções", tipo: "DESPESA" },
    ] });
    const aReceber = (id: string, numero: string, valor: number, venc: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", clienteId: "cli1", numero, descricao: `Serviço ${numero}`, valor, status: "A_RECEBER", dataVencimento: dia(venc), contaBancariaId: "c1", ...extra });
    await prisma.contaReceber.createMany({ data: [
      aReceber("cr1", "R-1", 300, "2026-12-03"),
      aReceber("cr2", "R-2", 250, "2026-12-05"),
      aReceber("cr4", "R-4", 200, "2026-12-08", { boletoStatus: "EMITIDO", boletoId: "bol-1", formaPagamento: "BOLETO" }),
      aReceber("cr5", "R-5", 150, "2026-12-09"),
      aReceber("cr6", "R-6", 150, "2026-12-09"),
    ] });
    const aPagar = (id: string, numero: string, valor: number, venc: string) =>
      ({ id, empresaId: "e1", numero, fornecedor: "", descricao: `Despesa ${numero}`, valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE", dataVencimento: dia(venc), contaBancariaId: "c1" });
    await prisma.contaPagar.createMany({ data: [
      aPagar("cp1", "P-1", 80, "2026-12-04"), aPagar("cp2", "P-2", 100, "2026-12-07"),
      // a conta de luz lançada duas vezes (P-3 e P-4) e paga nas duas: no banco, um pagamento só
      aPagar("cp3", "P-3", 60, "2026-12-09"), aPagar("cp4", "P-4", 60, "2026-12-09"),
    ] });
    await prisma.transferenciaConta.create({ data: { id: "t1", empresaId: "e1", contaOrigemId: "c2", contaDestinoId: "c1", valor: 500, data: dia("2026-12-05"), descricao: "Depósito do caixa" } });

    // As baixas que o Frivo já tem (parciais e o pagamento em duplicidade)
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    const receber = async (chave: string, contaId: string, valor: number, d: string) => {
      rec[chave] = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId, valor, data: dia(d), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1" }))).recebimentoId;
    };
    const pagar = async (chave: string, contaId: string, valor: number, d: string) => {
      await prisma.$transaction((tx: any) => registrarPagamentoPagar(tx, { empresaId: "e1", contaId, pagamento: { valor, dataPagamento: dia(d), contaBancariaId: "c1", banco: "Itaú" } }));
      pag[chave] = (await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: contaId }, orderBy: { criadoEm: "desc" } })).id;
    };
    await receber("R1", "cr1", 300, "2026-12-03");
    await receber("R2", "cr2", 100, "2026-12-05");
    await receber("R5", "cr5", 150, "2026-12-09");
    await pagar("P1", "cp1", 80, "2026-12-04");
    await pagar("P2", "cp2", 40, "2026-12-07");
    await pagar("P3", "cp3", 60, "2026-12-09");
    await pagar("P4", "cp4", 60, "2026-12-09");

    expect(await importar(ofx(LINHAS))).toMatchObject({ ok: true });
    for (const i of await prisma.extratoItem.findMany({ where: { contaBancariaId: "c1" } })) item[i.idBanco] = i.id;
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("conciliar as linhas do banco com o que o Frivo tem", async () => {
    await conciliar("B1", `r:${rec.R1}`);
    await conciliar("B2", `p:${pag.P1}`);
    await conciliar("B3", `r:${rec.R2}`);
    await conciliar("B4", "t:t1");
    await conciliar("B5", `p:${pag.P2}`);
    expect(await situacao("B1")).toBe("CONCILIADO");
  });

  it("estornar o recebimento conciliado: 409 com a linha do banco e o botão; nada muda", async () => {
    const r = await estornarReceber("cr1", rec.R1);
    expect(r.status).toBe(409);
    expect(r.json).toMatchObject({ codigo: "CONCILIADO", podeDesfazer: true, linhasBanco: [{ itemId: item.B1, dia: "2026-12-03", valor: 300, conta: "Itaú", contaId: "c1", descricao: "PIX JOAO" }] });
    expect(r.json.erro).toMatch(/^Conciliado com o extrato do banco \(Itaú, 03\/12\/2026, R\$\s?300,00\)\. Para estornar, desfaça a conciliação antes ou use “Desfazer conciliação e estornar”\.$/);
    expect((await prisma.contaReceberRecebimento.findUnique({ where: { id: rec.R1 } })).estornadoEm).toBeNull();
    expect(await situacao("B1")).toBe("CONCILIADO");
  });

  it("sem acesso ao fluxo de caixa: o aviso manda para a Conciliação bancária e o desfazer não passa", async () => {
    logar("e1", true);
    const r = await estornarReceber("cr1", rec.R1, { desfazerConciliacao: true });
    expect(r.status).toBe(409);
    expect(r.json).toMatchObject({ codigo: "CONCILIADO", podeDesfazer: false });
    expect(r.json.erro).toMatch(/desfaça a conciliação antes, na Conciliação bancária\.$/);
    expect(await situacao("B1")).toBe("CONCILIADO");
  });

  it("outra empresa não vê nem estorna", async () => {
    logar("e2");
    expect((await estornarReceber("cr1", rec.R1, { desfazerConciliacao: true })).status).toBe(404);
    expect(await situacao("B1")).toBe("CONCILIADO");
    const { exigirSemConciliacao } = await import("@/lib/financeiro/conciliacao-guarda");
    expect(await exigirSemConciliacao(prisma, { empresaId: "e2", alvo: { recebimentos: [rec.R1], contasReceber: ["cr1"] }, acao: "estornar" })).toEqual([]);
  });

  it("perda, renegociação e exclusão da conta a receber conciliada: recusadas", async () => {
    const { marcarPerda } = await import("@/lib/financeiro/perda-estorno-server");
    const { renegociar } = await import("@/lib/financeiro/renegociacao-server");
    const { excluirContaReceber } = await import("@/lib/financeiro/conta-receber-server");
    await expect(prisma.$transaction((tx: any) => marcarPerda(tx, { empresaId: "e1", contaId: "cr2", usuarioId: "u1" })))
      .rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Para marcar como perda, desfaça a conciliação antes/) });
    await expect(prisma.$transaction((tx: any) => renegociar(tx, {
      empresaId: "e1", usuarioId: "u1", contaIds: ["cr2"], plano: [{ vencimento: "2027-01-10", valor: 150 }],
    } as any))).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Para renegociar/) });
    const conta = await prisma.contaReceber.findUnique({ where: { id: "cr2" } });
    await expect(excluirContaReceber(prisma, { empresaId: "e1", usuarioId: "u1", conta })).rejects.toMatchObject({ status: 409 });
    expect(await prisma.contaReceber.findUnique({ where: { id: "cr2" } })).toMatchObject({ status: "A_RECEBER", excluidaEm: null, perdaEm: null, renegociadaEmId: null });
  });

  it("cancelar a conta a pagar com pagamento conciliado: 409 pela rota; a conta continua", async () => {
    // Pacote D: vale a regra mais protetora (#1319): com pagamento lançado, cancelar pede o estorno antes; e o estorno
    // do pagamento conciliado é recusado pela guarda, com a linha do banco
    const { MSG_CANCELAR_COM_PAGAMENTO } = await import("@/lib/cadastros/regras-arquivar");
    const r = await chamar("contas-pagar/[id]", "DELETE", { id: "cp2" }, { motivo: "Lançada em duplicidade" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe(MSG_CANCELAR_COM_PAGAMENTO);
    const e = await estornarPagar("cp2", pag.P2);
    expect(e.status).toBe(409);
    expect(e.json).toMatchObject({ codigo: "CONCILIADO", linhasBanco: [{ itemId: item.B5 }] });
    expect((await prisma.contaPagar.findUnique({ where: { id: "cp2" } })).status).not.toBe("CANCELADO");
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: pag.P2 } })).estornadoEm).toBeNull();
  });

  it("lotes: a conciliada sai como ignorada, com o motivo; a outra segue", async () => {
    const { executarLoteReceber, executarLotePagar } = await import("@/lib/financeiro/lote-server");
    const { executarLoteExtrato } = await import("@/lib/financeiro/extrato-lote-server");
    const { MSG_LOTE_CONCILIADA } = await import("@/lib/financeiro/conciliacao-guarda");
    const rr = await executarLoteReceber({ empresaId: "e1", usuarioId: "u1", acao: "vencimento", ids: ["cr2", "cr6"], vencimento: { campo: "vencimento", modo: "data", data: "2026-12-20" } } as any);
    expect(rr.ignoradas).toEqual([expect.objectContaining({ id: "cr2", motivo: MSG_LOTE_CONCILIADA })]);
    expect(rr.feitas.map((f) => f.id)).toEqual(["cr6"]);
    const rp = await executarLotePagar({ empresaId: "e1", usuarioId: "u1", acao: "emAberto", ids: ["cp1"] } as any);
    expect(rp.ignoradas).toEqual([expect.objectContaining({ id: "cp1", motivo: MSG_LOTE_CONCILIADA })]);
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: pag.P1 } })).estornadoEm).toBeNull();
    const re = await executarLoteExtrato({ empresaId: "e1", usuarioId: "u1", podeReceber: true, acao: "conta", linhas: [`r-${rec.R1}`, `p-${pag.P1}`], contaBancariaId: "c2" });
    expect(re.ignoradas.map((i) => i.motivo)).toEqual([MSG_LOTE_CONCILIADA, MSG_LOTE_CONCILIADA]);
    expect((await prisma.contaReceberRecebimento.findUnique({ where: { id: rec.R1 } })).contaBancariaId).toBe("c1");
  });

  it("transferência conciliada (D+1): só a descrição muda; data, valor e conta pedem desfazer; excluir também", async () => {
    const { editarTransferencia, excluirTransferencia } = await import("@/lib/financeiro/transferencias-server");
    const base = { contaOrigemId: "c2", contaDestinoId: "c1", descricao: "Depósito do caixa (envelope 12)", data: "2026-12-05", valor: 500 };
    expect(await editarTransferencia("e1", "t1", base, AGORA)).toMatchObject({ ok: true });
    const d1 = await editarTransferencia("e1", "t1", { ...base, data: "2026-12-06" }, AGORA);
    expect(d1).toMatchObject({ ok: false, status: 409, erro: expect.stringMatching(/Para alterar, desfaça a conciliação antes/) });
    expect(await editarTransferencia("e1", "t1", { ...base, valor: 450 }, AGORA)).toMatchObject({ ok: false, status: 409 });
    expect(await excluirTransferencia("e1", "t1", "u1", AGORA)).toMatchObject({ ok: false, status: 409, erro: expect.stringMatching(/Para excluir/) });
    expect(await prisma.transferenciaConta.findUnique({ where: { id: "t1" } })).toMatchObject({ descricao: "Depósito do caixa (envelope 12)", excluidaEm: null });
  });

  it("desfazer importação de planilha com conta conciliada: recusado inteiro, com o porquê; sem conciliação, passa", async () => {
    const { previaDesfazer, desfazerLote, ErroDesfazerConciliado } = await import("@/lib/importacao/lotes");
    const ctx = { empresaId: "e1", pode: () => true, temModulo: () => true };
    await prisma.importacaoLote.create({ data: {
      id: "lote1", empresaId: "e1", usuarioId: "u1", entidade: "receitas", arquivo: "receitas.xlsx", criados: 2, criadoEm: new Date("2026-12-01T10:00:00Z"),
      itens: { create: [
        { empresaId: "e1", entidade: "receitas", registroId: "cr1", acao: "CRIADO", linha: 2 },
        { empresaId: "e1", entidade: "receitas", registroId: "cr6", acao: "CRIADO", linha: 3 },
      ] },
    } });
    const p = await previaDesfazer("lote1", ctx);
    expect(p!.bloqueio).toBe("A importação não pode ser desfeita: a conta R-1 tem baixa conciliada com o extrato do banco. Desfaça a conciliação antes, na conta financeira (Conciliação bancária), e desfaça a importação depois.");
    await expect(desfazerLote("lote1", { ...ctx, usuarioId: "u1" })).rejects.toBeInstanceOf(ErroDesfazerConciliado);
    const r = await chamar("importacao/lotes/[id]/desfazer", "POST", { id: "lote1" });
    expect(r).toMatchObject({ status: 409, json: { codigo: "CONCILIADO", erro: p!.bloqueio } });
    // nada foi desfeito: nem a conta sem conciliação (tudo ou nada)
    expect(await prisma.importacaoLote.findUnique({ where: { id: "lote1" } })).toMatchObject({ desfeitoEm: null, apagados: 0 });
    expect(await prisma.contaReceber.count({ where: { id: { in: ["cr1", "cr6"] }, excluidaEm: null } })).toBe(2);
    expect(await situacao("B1")).toBe("CONCILIADO");
    // outra importação, sem conta conciliada: sem bloqueio
    await prisma.importacaoLote.create({ data: {
      id: "lote2", empresaId: "e1", usuarioId: "u1", entidade: "receitas", arquivo: "outras.xlsx", criados: 1, criadoEm: new Date("2026-12-01T10:00:00Z"),
      itens: { create: [{ empresaId: "e1", entidade: "receitas", registroId: "cr6", acao: "CRIADO", linha: 2 }] },
    } });
    expect((await previaDesfazer("lote2", ctx))!.bloqueio).toBeUndefined();
    expect(await previaDesfazer("lote1", { ...ctx, empresaId: "e2" })).toBeNull();
  });

  it("OFX importado em dobro e período sobreposto: nada repete e a conciliada continua conciliada", async () => {
    expect(await importar(ofx(LINHAS))).toMatchObject({ ok: true, novos: 0, repetidos: LINHAS.length });
    const sobreposto = ofx([LINHAS[0], LINHAS[1], ["C1", "20261210", "-12.00", "TARIFA DEZEMBRO"]], "20261203", "20261210");
    expect(await importar(sobreposto)).toMatchObject({ ok: true, novos: 1, repetidos: 2 });
    expect(await prisma.extratoItem.count({ where: { contaBancariaId: "c1", idBanco: "B1" } })).toBe(1);
    expect(await situacao("B1")).toBe("CONCILIADO");
    expect(await prisma.conciliacao.count({ where: { extratoItemId: item.B1, desfeitaEm: null } })).toBe(1);
  });

  it("estorno feito pelo banco depois da baixa: a baixa fica (o dinheiro entrou), a devolução vira despesa conciliada", async () => {
    expect((await estornarReceber("cr1", rec.R1)).status).toBe(409);
    const r = await srv.novoLancamento({ empresaId: "e1", usuarioId: "u1", itemId: item.B6, dados: { descricao: "Devolução do Pix de João", categoriaId: "catD" } as any }, AGORA);
    expect(r).toMatchObject({ ok: true });
    expect(await situacao("B6")).toBe("CONCILIADO");
    expect(await situacao("B1")).toBe("CONCILIADO");
    expect((await prisma.contaReceberRecebimento.findUnique({ where: { id: rec.R1 } })).estornadoEm).toBeNull();
  });

  it("cliente pagou Pix com boleto aberto: a baixa entra, o boleto não é tocado e o estorno pede desfazer", async () => {
    await conciliar("B7", "cr:cr4");
    const c = await prisma.contaReceber.findUnique({ where: { id: "cr4" } });
    expect(c).toMatchObject({ status: "RECEBIDO", boletoStatus: "EMITIDO", boletoId: "bol-1" });
    const rid = (await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: "cr4" } })).id;
    expect((await estornarReceber("cr4", rid)).json).toMatchObject({ codigo: "CONCILIADO" });
  });

  it("pagamento em duplicidade: estornar o que não está no banco passa; o conciliado, não", async () => {
    await conciliar("B8", `p:${pag.P3}`);
    expect((await estornarPagar("cp4", pag.P4)).status).toBe(200);
    expect((await estornarPagar("cp3", pag.P3)).json).toMatchObject({ codigo: "CONCILIADO", linhasBanco: [{ itemId: item.B8 }] });
    expect(await situacao("B8")).toBe("CONCILIADO");
  });

  it("conciliou no lançamento errado: o estorno do errado pede desfazer; desfeito, concilia no certo", async () => {
    await conciliar("B9", `r:${rec.R5}`);
    expect((await estornarReceber("cr5", rec.R5)).status).toBe(409);
    expect(await srv.desfazerConciliacao({ empresaId: "e1", usuarioId: "u1", itemId: item.B9 }, AGORA)).toMatchObject({ ok: true });
    expect(await situacao("B9")).toBe("PENDENTE");
    expect((await estornarReceber("cr5", rec.R5)).status).toBe(200);
    await conciliar("B9", "cr:cr6");
    expect(await situacao("B9")).toBe("CONCILIADO");
  });

  it("desfazer conciliação e estornar (recebimento): uma transação; a linha volta para as pendentes", async () => {
    const r = await estornarReceber("cr2", rec.R2, { desfazerConciliacao: true });
    expect(r.status).toBe(200);
    expect((await prisma.contaReceberRecebimento.findUnique({ where: { id: rec.R2 } })).estornadoEm).not.toBeNull();
    expect(await situacao("B3")).toBe("PENDENTE");
    const lig = await prisma.conciliacao.findFirst({ where: { extratoItemId: item.B3 } });
    expect(lig).toMatchObject({ recebimentoId: rec.R2, desfeitaPorId: "u1" });
    expect(lig.desfeitaEm).not.toBeNull();
    const tela = await srv.conciliacaoDaConta("e1", "c1", DEZ);
    expect(tela.pares.map((p) => p.linha.descricao)).toContain("PIX MARIA PARCIAL");
  });

  it("desfazer conciliação e estornar (pagamento): idem", async () => {
    expect((await estornarPagar("cp2", pag.P2, { desfazerConciliacao: true })).status).toBe(200);
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: pag.P2 } })).estornadoEm).not.toBeNull();
    expect(await situacao("B5")).toBe("PENDENTE");
    // sem conciliação, a conta a pagar já cancela
    expect((await chamar("contas-pagar/[id]", "DELETE", { id: "cp2" }, { motivo: "Lançada em duplicidade" })).status).toBe(200);
  });

  it("linha do banco não se exclui: a ação não existe mais", async () => {
    const r = await chamar("financeiro/conciliacao/itens", "POST", {}, { acao: "excluir", ids: [item.B3] });
    expect(r.status).toBe(400);
    expect(await prisma.extratoItem.count({ where: { id: item.B3 } })).toBe(1);
  });
});
