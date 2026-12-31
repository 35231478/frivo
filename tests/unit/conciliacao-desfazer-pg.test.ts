/**
 * Conciliação bancária, PR2 (Desfazer com as 3 opções do Conta Azul), PostgreSQL real, pelas rotas:
 *  - MANTER: a linha do banco volta para as pendentes; o lançamento continua pago/recebido;
 *  - ESTORNAR: a baixa ligada é estornada (o valor volta a faltar), numa transação com o desfazer;
 *  - EXCLUIR: estorna e exclui (receita e despesa, como o Excluir lançamento), com o motivo no histórico;
 *  - lançamento de fatura ou de NF de compra não se exclui pela conciliação; a transferência não volta para em aberto
 *    e, excluída, leva a linha da outra conta de volta às pendentes;
 *  - nunca cancela boleto: a baixa do boleto pago no banco não se estorna; a conta com boleto emitido não se exclui;
 *  - motivo obrigatório; sem acesso a Contas a receber, a receita só desfaz; nada da outra empresa;
 *  - os casos que dão problema: conciliou no lançamento errado, pagamento em duplicidade, Pix com boleto aberto,
 *    transferência D+1, um depósito que paga duas contas.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-desfazer-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_desfazer_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", semReceber = false) => {
  const permissoes = permissoesTotais();
  if (semReceber) permissoes.financeiro.contasReceber = false;
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const previa = (movimento: string) => chamar("financeiro/conciliacao/desfazer", "GET", {}, undefined, `?movimento=${encodeURIComponent(movimento)}`);
const desfazer = (movimento: string, modo?: string, motivo: string | null = "Conciliei no lançamento errado") =>
  chamar("financeiro/conciliacao/desfazer", "POST", {}, { movimento, ...(modo && { modo }), ...(modo && modo !== "MANTER" && motivo !== null && { motivo }) });

const ofx = (linhas: [string, string, string, string][]) => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261209
${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const ITAU: [string, string, string, string][] = [
  ["B1", "20261203", "300.00", "PIX JOAO"],           // R-1 (manual): só desfazer
  ["B2", "20261209", "150.00", "PIX CARLOS"],         // conciliada no lançamento errado (R-5 em vez de R-6)
  ["B3", "20261204", "-80.00", "PAGTO FORNECEDOR"],   // P-1 (manual): desfazer e excluir
  ["B4", "20261204", "200.00", "PIX MARIA"],          // R-2 (manual): desfazer e excluir
  ["B5", "20261205", "400.00", "TED FATURA"],         // R-3 (da fatura): não se exclui pela conciliação
  ["B6", "20261205", "-90.00", "PAGTO NF COMPRA"],    // P-5 (da NF de compra): não se exclui pela conciliação
  ["B7", "20261206", "500.00", "TED DO CAIXA"],       // transferência D+1 (do dia 5), conciliada nas duas contas
  ["B8", "20261207", "100.00", "BOLETO PAGO"],        // R-4: baixa do boleto pago no banco
  ["B9", "20261207", "220.00", "PIX COM BOLETO"],     // R-7: Pix de quem tinha boleto aberto (o boleto segue emitido)
  ["B10", "20261208", "250.00", "DEPOSITO 2 CONTAS"], // R-8 (100) + R-9 (150): um depósito, duas contas
  ["B11", "20261208", "-40.00", "PAGTO PARCIAL"],     // P-2: dois pagamentos (40 + 60); a linha é do de 40
  ["B12", "20261209", "-60.00", "PAGTO LUZ"],         // pago uma vez no banco; no Frivo, duas (P-3 e P-4)
];

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação: desfazer com as 3 opções (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/conciliacao-server");
  const item: Record<string, string> = {};
  const rec: Record<string, string> = {};
  const pag: Record<string, string> = {};
  const conciliar = async (linha: string, chaves: string[]) => {
    const r = await srv.conciliar({ empresaId: "e1", usuarioId: "u1", itemId: item[linha], chaves }, AGORA);
    expect(r).toMatchObject({ ok: true });
  };
  const situacao = async (linha: string) => (await prisma.extratoItem.findUnique({ where: { id: item[linha] } })).situacao;
  const recebimento = (id: string) => prisma.contaReceberRecebimento.findUnique({ where: { id } });
  const receita = (id: string) => prisma.contaReceber.findUnique({ where: { id } });
  const despesa = (id: string) => prisma.contaPagar.findUnique({ where: { id } });
  const importar = async (conta: string, texto: string) => srv.importarExtrato({ empresaId: "e1", contaId: conta, usuarioId: "u1", arquivoNome: "extrato.ofx", bytes: new TextEncoder().encode(texto) });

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
      { id: "c2", empresaId: "e1", nome: "Caixa da loja", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" }] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Frigelar", documento: "11222333000181" }] });
    await prisma.medicao.create({ data: { id: "med1", empresaId: "e1", clienteId: "cli1", numero: "MED-1", tokenPublico: "tk-med-1", status: "APROVADA" } });
    await prisma.notaCompra.create({ data: {
      id: "nf1", empresaId: "e1", fornecedorId: "f1", chaveAcesso: "9".repeat(44), numero: "4601", serie: "1", dataEmissao: dia("2026-12-01"),
      valorTotal: 90, xml: "<x/>", emitenteNome: "FRIGELAR SA", emitenteCnpj: "11222333000181",
    } });
    const aReceber = (id: string, numero: string, valor: number, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", clienteId: "cli1", numero, descricao: `Serviço ${numero}`, valor, status: "A_RECEBER", dataVencimento: dia("2026-12-05"), contaBancariaId: "c1", ...extra });
    await prisma.contaReceber.createMany({ data: [
      aReceber("cr1", "R-1", 300), aReceber("cr2", "R-2", 200), aReceber("cr3", "R-3", 400, { medicaoId: "med1" }),
      aReceber("cr4", "R-4", 100, { boletoStatus: "EMITIDO", boletoId: "bol-4", formaPagamento: "BOLETO" }),
      aReceber("cr5", "R-5", 150), aReceber("cr6", "R-6", 150),
      aReceber("cr7", "R-7", 220, { boletoStatus: "EMITIDO", boletoId: "bol-7", formaPagamento: "BOLETO" }),
      aReceber("cr8", "R-8", 100), aReceber("cr9", "R-9", 150),
    ] });
    const aPagar = (id: string, numero: string, valor: number, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", numero, fornecedor: "", descricao: `Despesa ${numero}`, valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE", dataVencimento: dia("2026-12-05"), contaBancariaId: "c1", ...extra });
    await prisma.contaPagar.createMany({ data: [
      aPagar("cp1", "P-1", 80), aPagar("cp2", "P-2", 100), aPagar("cp3", "P-3", 60), aPagar("cp4", "P-4", 60),
      aPagar("cp5", "P-5", 90, { notaCompraId: "nf1", fornecedorId: "f1" }),
    ] });
    await prisma.transferenciaConta.create({ data: { id: "t1", empresaId: "e1", contaOrigemId: "c2", contaDestinoId: "c1", valor: 500, data: dia("2026-12-05"), descricao: "Depósito do caixa" } });

    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    const receber = async (chave: string, contaId: string, valor: number, d: string, origem: "MANUAL" | "BOLETO" = "MANUAL") => {
      rec[chave] = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId, valor, data: dia(d), contaBancariaId: "c1", origem, observacao: null, usuarioId: "u1" }))).recebimentoId;
    };
    const pagar = async (chave: string, contaId: string, valor: number, d: string) => {
      await prisma.$transaction((tx: any) => registrarPagamentoPagar(tx, { empresaId: "e1", contaId, pagamento: { valor, dataPagamento: dia(d), contaBancariaId: "c1", banco: "Itaú" } }));
      pag[chave] = (await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: contaId }, orderBy: { criadoEm: "desc" } })).id;
    };
    await receber("R1", "cr1", 300, "2026-12-03");
    await receber("R5", "cr5", 150, "2026-12-09");
    await receber("R2", "cr2", 200, "2026-12-04");
    await receber("R3", "cr3", 400, "2026-12-05");
    await receber("R4", "cr4", 100, "2026-12-07", "BOLETO");
    await receber("R7", "cr7", 220, "2026-12-07");
    await receber("R8", "cr8", 100, "2026-12-08");
    await receber("R9", "cr9", 150, "2026-12-08");
    await pagar("P1", "cp1", 80, "2026-12-04");
    await pagar("P5", "cp5", 90, "2026-12-05");
    await pagar("P2a", "cp2", 40, "2026-12-08");
    await pagar("P2b", "cp2", 60, "2026-12-09");
    await pagar("P3", "cp3", 60, "2026-12-09");
    await pagar("P4", "cp4", 60, "2026-12-09");

    expect(await importar("c1", ofx(ITAU))).toMatchObject({ ok: true });
    expect(await importar("c2", ofx([["C1", "20261205", "-500.00", "TED PARA ITAU"]]))).toMatchObject({ ok: true });
    for (const i of await prisma.extratoItem.findMany({})) item[i.idBanco] = i.id;
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("conciliar as linhas do banco com o que o Frivo tem (a do pagamento de luz no lançamento repetido, P-4)", async () => {
    await conciliar("B1", [`r:${rec.R1}`]);
    await conciliar("B2", [`r:${rec.R5}`]);
    await conciliar("B3", [`p:${pag.P1}`]);
    await conciliar("B4", [`r:${rec.R2}`]);
    await conciliar("B5", [`r:${rec.R3}`]);
    await conciliar("B6", [`p:${pag.P5}`]);
    await conciliar("B7", ["t:t1"]);
    await conciliar("C1", ["t:t1"]);
    await conciliar("B8", [`r:${rec.R4}`]);
    await conciliar("B9", [`r:${rec.R7}`]);
    await conciliar("B10", [`r:${rec.R8}`, `r:${rec.R9}`]);
    await conciliar("B11", [`p:${pag.P2a}`]);
    await conciliar("B12", [`p:${pag.P4}`]);
    expect(await situacao("B12")).toBe("CONCILIADO");
  });

  it("a prévia: a linha do banco, o lançamento ligado e as 3 opções liberadas para a receita manual", async () => {
    const r = await previa(`r-${rec.R1}`);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({
      linha: { itemId: item.B1, dia: "2026-12-03", valor: 300, descricao: "PIX JOAO", conta: "Itaú" },
      lancamentos: [{ tipo: "RECEITA", id: "cr1", baixaId: rec.R1, numero: "R-1", descricao: "Serviço R-1", valor: 300, estornar: null, excluir: null }],
      bloqueio: { ESTORNAR: null, EXCLUIR: null },
      outrasLinhas: 0, tarifa: 0,
    });
    // pela linha do banco também (a rota da linha)
    const porItem = await chamar("financeiro/conciliacao/[itemId]/desfazer", "GET", { itemId: item.B1 });
    expect(porItem.json).toEqual(r.json);
  });

  it("só desfazer: a linha volta para as pendentes, a ligação fica guardada como desfeita e a receita continua recebida", async () => {
    const r = await desfazer(`r-${rec.R1}`, "MANTER");
    expect(r).toMatchObject({ status: 200, json: { ok: true, modo: "MANTER", estornados: 0, excluidos: 0 } });
    expect(await situacao("B1")).toBe("PENDENTE");
    expect((await recebimento(rec.R1)).estornadoEm).toBeNull();
    expect((await receita("cr1")).status).toBe("RECEBIDO");
    expect(await prisma.conciliacao.findFirst({ where: { extratoItemId: item.B1 } })).toMatchObject({ desfeitaPorId: "u1", desfeitaEm: expect.any(Date) });
    // de novo: não está mais conciliado
    expect((await desfazer(`r-${rec.R1}`, "MANTER")).status).toBe(409);
  });

  it("conciliou no lançamento errado: desfazer e voltar R-5 para em aberto; a linha concilia com R-6", async () => {
    const r = await desfazer(`r-${rec.R5}`, "ESTORNAR");
    expect(r).toMatchObject({ status: 200, json: { ok: true, modo: "ESTORNAR", estornados: 1, excluidos: 0 } });
    expect((await recebimento(rec.R5))).toMatchObject({ estornadoEm: expect.any(Date), motivoEstorno: "Conciliei no lançamento errado", estornadoPorId: "u1" });
    expect(await receita("cr5")).toMatchObject({ status: "A_RECEBER" });
    expect(Number((await receita("cr5")).valorRecebido)).toBe(0);
    expect(await situacao("B2")).toBe("PENDENTE");
    await conciliar("B2", ["cr:cr6"]);
    expect(await receita("cr6")).toMatchObject({ status: "RECEBIDO" });
  });

  it("o motivo é opcional, mas um motivo curto demais volta; nada muda", async () => {
    const r = await desfazer(`p-${pag.P1}`, "ESTORNAR", "x");
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/motivo/i);
    expect(await situacao("B3")).toBe("CONCILIADO");
  });

  it("desfazer e excluir a despesa manual: o pagamento é estornado e a despesa sai de vez, com o motivo", async () => {
    const r = await desfazer(`p-${pag.P1}`, "EXCLUIR", "Despesa lançada em duplicidade");
    expect(r).toMatchObject({ status: 200, json: { modo: "EXCLUIR", estornados: 1, excluidos: 1 } });
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: pag.P1 } })).estornadoEm).not.toBeNull();
    expect(await despesa("cp1")).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Despesa lançada em duplicidade" });
    expect(await prisma.contaPagarEvento.findFirst({ where: { contaPagarId: "cp1", tipo: "EXCLUIDA" } })).toMatchObject({ detalhe: expect.stringContaining("Despesa lançada em duplicidade"), usuarioId: "u1" });
    expect((await chamar("contas-pagar/[id]/detalhe", "GET", { id: "cp1" })).status, "não abre mais").toBe(404);
    expect(await situacao("B3")).toBe("PENDENTE");
  });

  it("parcela de despesa: não sai sozinha pela conciliação, e a prévia já diz por quê", async () => {
    await prisma.contaPagar.update({ where: { id: "cp4" }, data: { lancamentoId: "cp4", parcelaNumero: 1, parcelaTotal: 2 } });
    try {
      const erro = "Parcela: exclua o lançamento parcelado inteiro ou use Cancelar.";
      expect((await previa(`p-${pag.P4}`)).json.bloqueio).toEqual({ ESTORNAR: null, EXCLUIR: erro });
      expect((await desfazer(`p-${pag.P4}`, "EXCLUIR")).status).toBe(409);
      expect(await despesa("cp4")).toMatchObject({ status: "PAGO_TOTAL" });
    } finally {
      await prisma.contaPagar.update({ where: { id: "cp4" }, data: { lancamentoId: null, parcelaNumero: null, parcelaTotal: null } });
    }
  });

  it("desfazer e excluir a receita manual: estorno e exclusão lógica, com o motivo no histórico", async () => {
    const r = await desfazer(`r-${rec.R2}`, "EXCLUIR", "Receita que não existia");
    expect(r).toMatchObject({ status: 200, json: { modo: "EXCLUIR", estornados: 1, excluidos: 1 } });
    expect((await recebimento(rec.R2)).estornadoEm).not.toBeNull();
    expect(await receita("cr2")).toMatchObject({ status: "CANCELADO", excluidaEm: expect.any(Date) });
    expect((await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: "cr2", tipo: "EXCLUIDA" } })).detalhe).toMatch(/Receita que não existia$/);
    expect(await situacao("B4")).toBe("PENDENTE");
  });

  it("lançamento da fatura não se exclui pela conciliação (volta para em aberto, sim); nada muda ao tentar", async () => {
    const p = await previa(`r-${rec.R3}`);
    expect(p.json.bloqueio).toEqual({ ESTORNAR: null, EXCLUIR: "Lançamento de fatura não se exclui pela conciliação: escolha voltar para em aberto." });
    const r = await desfazer(`r-${rec.R3}`, "EXCLUIR");
    expect(r).toMatchObject({ status: 409, json: { erro: p.json.bloqueio.EXCLUIR } });
    expect(await situacao("B5")).toBe("CONCILIADO");
    expect((await recebimento(rec.R3)).estornadoEm).toBeNull();
  });

  it("lançamento da NF de compra não se exclui pela conciliação", async () => {
    const p = await previa(`p-${pag.P5}`);
    expect(p.json.bloqueio.EXCLUIR).toBe("Lançamento de NF de compra não se exclui pela conciliação: escolha voltar para em aberto.");
    expect((await desfazer(`p-${pag.P5}`, "EXCLUIR")).status).toBe(409);
    expect(await despesa("cp5")).toMatchObject({ status: "PAGO_TOTAL" });
  });

  it("transferência D+1: não volta para em aberto; excluir leva também a linha da outra conta para as pendentes", async () => {
    const p = await previa("te-t1");
    expect(p.json).toMatchObject({
      lancamentos: [{ tipo: "TRANSFERENCIA", id: "t1", descricao: "Depósito do caixa", valor: 500 }],
      bloqueio: { ESTORNAR: "Transferência não tem baixa: desfaça só a conciliação ou exclua a transferência.", EXCLUIR: null },
      outrasLinhas: 1,
    });
    expect((await desfazer("te-t1", "ESTORNAR")).status).toBe(409);
    const r = await desfazer("te-t1", "EXCLUIR", "Transferência que não aconteceu");
    expect(r).toMatchObject({ status: 200, json: { modo: "EXCLUIR", estornados: 0, excluidos: 1, outrasLinhas: 1 } });
    expect(await prisma.transferenciaConta.findUnique({ where: { id: "t1" } })).toMatchObject({ excluidaEm: expect.any(Date), excluidaPorId: "u1" });
    expect(await situacao("B7")).toBe("PENDENTE");
    expect(await situacao("C1")).toBe("PENDENTE");
  });

  it("nunca cancela boleto: a baixa do boleto pago no banco não se estorna; só desfazer, e o boleto fica como está", async () => {
    const p = await previa(`r-${rec.R4}`);
    const doBanco = "Pago pelo boleto no banco: o estorno é com o banco, não aqui.";
    expect(p.json.bloqueio).toEqual({ ESTORNAR: doBanco, EXCLUIR: doBanco });
    expect((await desfazer(`r-${rec.R4}`, "ESTORNAR")).status).toBe(409);
    expect((await desfazer(`r-${rec.R4}`, "MANTER")).status).toBe(200);
    expect(await receita("cr4")).toMatchObject({ status: "RECEBIDO", boletoStatus: "EMITIDO", boletoId: "bol-4" });
  });

  it("Pix com boleto aberto: volta para em aberto sem tocar no boleto; excluir pede cancelar o boleto antes", async () => {
    const p = await previa(`r-${rec.R7}`);
    expect(p.json.bloqueio).toEqual({ ESTORNAR: null, EXCLUIR: "Cancele o boleto antes de excluir." });
    const r = await desfazer(`r-${rec.R7}`, "ESTORNAR", "O Pix era de outra cobrança");
    expect(r.status).toBe(200);
    expect(await receita("cr7")).toMatchObject({ status: "A_RECEBER", boletoStatus: "EMITIDO", boletoId: "bol-7" });
  });

  it("um depósito que paga duas contas: voltar para em aberto estorna as duas baixas ligadas", async () => {
    const p = await previa(`r-${rec.R9}`);
    expect(p.json.lancamentos.map((l: any) => l.numero).sort()).toEqual(["R-8", "R-9"]);
    const r = await desfazer(`r-${rec.R9}`, "ESTORNAR");
    expect(r).toMatchObject({ status: 200, json: { estornados: 2 } });
    expect((await recebimento(rec.R8)).estornadoEm).not.toBeNull();
    expect((await recebimento(rec.R9)).estornadoEm).not.toBeNull();
    expect(await situacao("B10")).toBe("PENDENTE");
  });

  it("despesa com outro pagamento: não se exclui pela conciliação; voltar só este pagamento, sim", async () => {
    const p = await previa(`p-${pag.P2a}`);
    expect(p.json.bloqueio).toEqual({ ESTORNAR: null, EXCLUIR: "A despesa tem outro pagamento: estorne-o antes de excluir." });
    expect((await desfazer(`p-${pag.P2a}`, "EXCLUIR")).status).toBe(409);
    expect((await desfazer(`p-${pag.P2a}`, "ESTORNAR")).status).toBe(200);
    expect(await despesa("cp2")).toMatchObject({ status: "PAGO_PARCIAL" });
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: pag.P2b } })).estornadoEm).toBeNull();
  });

  it("pagamento em duplicidade: excluir o lançamento repetido (P-4) e conciliar a linha com o que fica (P-3)", async () => {
    expect((await desfazer(`p-${pag.P4}`, "EXCLUIR", "Conta de luz lançada duas vezes")).status).toBe(200);
    expect(await despesa("cp4")).toMatchObject({ status: "CANCELADO" });
    await conciliar("B12", [`p:${pag.P3}`]);
    expect(await despesa("cp3")).toMatchObject({ status: "PAGO_TOTAL" });
  });

  it("sem acesso a Contas a receber: a receita só desfaz (voltar e excluir recusados com o porquê)", async () => {
    await conciliar("B1", [`r:${rec.R1}`]);
    logar("e1", true);
    const p = await previa(`r-${rec.R1}`);
    const msg = "Voltar para em aberto ou excluir uma receita pede acesso a Contas a receber.";
    expect(p.json.bloqueio).toEqual({ ESTORNAR: msg, EXCLUIR: msg });
    expect(await desfazer(`r-${rec.R1}`, "ESTORNAR")).toMatchObject({ status: 409, json: { erro: msg } });
    expect((await recebimento(rec.R1)).estornadoEm).toBeNull();
    expect(await situacao("B1")).toBe("CONCILIADO");
  });

  it("a rota da linha do banco sem corpo só desfaz (como antes)", async () => {
    const r = await chamar("financeiro/conciliacao/[itemId]/desfazer", "POST", { itemId: item.B1 });
    expect(r).toMatchObject({ status: 200, json: { ok: true, modo: "MANTER" } });
    expect(await situacao("B1")).toBe("PENDENTE");
    expect((await recebimento(rec.R1)).estornadoEm).toBeNull();
  });

  it("nada da outra empresa: nem prévia, nem desfazer", async () => {
    logar("e2");
    expect((await previa(`r-${rec.R3}`)).status).toBe(409);
    expect((await desfazer(`r-${rec.R3}`, "ESTORNAR")).status).toBe(409);
    expect((await chamar("financeiro/conciliacao/[itemId]/desfazer", "GET", { itemId: item.B5 })).status).toBe(404);
    expect((await chamar("financeiro/conciliacao/[itemId]/desfazer", "POST", { itemId: item.B5 }, { modo: "ESTORNAR", motivo: "Tentativa de fora" })).status).toBe(404);
    logar();
    expect(await situacao("B5")).toBe("CONCILIADO");
  });
});
