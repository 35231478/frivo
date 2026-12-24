/**
 * Conciliação bancária, PR3 (Revisar valores e N:1), PostgreSQL real, pela rota de conciliar:
 *  - o banco com valor diferente da conta em aberto fecha com juros e multa, desconto, tarifa do banco ou baixa
 *    parcial; a baixa sai com as partes certas e a conta quitada (ou com o resto em aberto, na parcial);
 *  - N:1: a parcial deixa a conta em aberto e outra linha do banco quita o resto;
 *  - com outros lançamentos escolhidos, a diferença vai para a (única) conta em aberto;
 *  - recusas: parcial com boleto emitido, tarifa num pagamento, ajuste que não fecha, nenhuma ou duas contas em aberto,
 *    os outros escolhidos passando do banco, ajuste desconhecido, outra empresa; nada fica gravado quando recusa;
 *  - desfazer e estornar (PR2) a segunda linha devolve só aquela parte à conta.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-revisar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_revisar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const ofx = (linhas: [string, string, string, string][]) => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261209
${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const LINHAS: [string, string, string, string][] = [
  ["J", "20261203", "105.00", "PIX ATRASADO"],     // R-J (100): 5 de juros e multa
  ["D", "20261203", "190.00", "PIX COM DESCONTO"], // R-D (200): 10 de desconto
  ["T", "20261203", "297.50", "COBRANCA"],         // R-T (300): o banco tirou 2,50 de tarifa
  ["P1", "20261204", "150.00", "PIX PARTE 1"],     // R-P (400): parcial de 150
  ["P2", "20261208", "250.00", "PIX PARTE 2"],     // R-P: o resto (N:1)
  ["B", "20261204", "200.00", "PIX COM BOLETO"],   // R-B (500, boleto emitido): parcial recusada
  ["X", "20261205", "260.00", "DEPOSITO MISTO"],   // R-O (100, já recebido) + R-X (150): 10 de juros na R-X
  ["Y", "20261205", "80.00", "DEPOSITO MENOR"],    // R-O2 (120, já recebido) + R-Y: os outros passam do banco
  ["Z", "20261205", "75.00", "PIX DUAS ABERTAS"],  // R-Z1 (50) + R-Z2 (50): duas em aberto
  ["K", "20261206", "97.50", "LIQ COBRANCA"],      // R-K (100, já recebido pelo boleto): 2,50 de tarifa
  ["PJ", "20261206", "-104.00", "PAGTO ATRASADO"], // P-J (100): 4 de juros
  ["PD", "20261206", "-195.00", "PAGTO DESCONTO"], // P-D (200): 5 de desconto
  ["PP", "20261206", "-100.00", "PAGTO PARTE"],    // P-P (300): parcial de 100
  ["PT", "20261206", "-58.00", "PAGTO TARIFA"],    // P-T (60): tarifa não serve a pagamento
];

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação: revisar valores e N:1 (PostgreSQL real)", () => {
  let prisma: any;
  const item: Record<string, string> = {};
  const rec: Record<string, string> = {};
  const conciliar = (linha: string, chaves: string[], ajuste?: string) =>
    chamar("financeiro/conciliacao/[itemId]/conciliar", "POST", { itemId: item[linha] }, { chaves, ...(ajuste && { ajuste }) });
  const situacao = async (linha: string) => (await prisma.extratoItem.findUnique({ where: { id: item[linha] } })).situacao;
  const receita = (id: string) => prisma.contaReceber.findUnique({ where: { id } });
  const despesa = (id: string) => prisma.contaPagar.findUnique({ where: { id } });
  const baixas = (contaReceberId: string) => prisma.contaReceberRecebimento.findMany({ where: { contaReceberId, estornadoEm: null }, orderBy: { criadoEm: "asc" } });
  const pagamentos = (contaPagarId: string) => prisma.pagamentoContaPagar.findMany({ where: { contaPagarId }, orderBy: { criadoEm: "asc" } });
  const n = (v: unknown) => Number(v);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO ${SCHEMA};`, "-f", path.join(RAIZ, "prisma/sql/2027-05-21_conciliacao_bancaria.sql")], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const srv = await import("@/lib/financeiro/conciliacao-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") } });
    await prisma.cliente.create({ data: { id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" } });
    const aReceber = (id: string, numero: string, valor: number, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", clienteId: "cli1", numero, descricao: `Serviço ${numero}`, valor, status: "A_RECEBER", dataVencimento: dia("2026-12-05"), contaBancariaId: "c1", ...extra });
    await prisma.contaReceber.createMany({ data: [
      aReceber("crJ", "R-J", 100), aReceber("crD", "R-D", 200), aReceber("crT", "R-T", 300), aReceber("crP", "R-P", 400),
      aReceber("crB", "R-B", 500, { boletoStatus: "EMITIDO", boletoId: "bol-b", formaPagamento: "BOLETO" }),
      aReceber("crO", "R-O", 100), aReceber("crK", "R-K", 100), aReceber("crX", "R-X", 150), aReceber("crO2", "R-O2", 120), aReceber("crY", "R-Y", 40),
      aReceber("crZ1", "R-Z1", 50), aReceber("crZ2", "R-Z2", 50),
    ] });
    const aPagar = (id: string, numero: string, valor: number) =>
      ({ id, empresaId: "e1", numero, fornecedor: "", descricao: `Despesa ${numero}`, valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE", dataVencimento: dia("2026-12-05"), contaBancariaId: "c1" });
    await prisma.contaPagar.createMany({ data: [aPagar("cpJ", "P-J", 100), aPagar("cpD", "P-D", 200), aPagar("cpP", "P-P", 300), aPagar("cpT", "P-T", 60)] });

    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    for (const [chave, contaId, valor] of [["O", "crO", 100], ["O2", "crO2", 120], ["K", "crK", 100]] as const) {
      rec[chave] = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId, valor, data: dia("2026-12-05"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1" }))).recebimentoId;
    }
    expect(await srv.importarExtrato({ empresaId: "e1", contaId: "c1", usuarioId: "u1", arquivoNome: "extrato.ofx", bytes: new TextEncoder().encode(ofx(LINHAS)) })).toMatchObject({ ok: true });
    for (const i of await prisma.extratoItem.findMany({})) item[i.idBanco] = i.id;
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem ajuste, o valor diferente continua recusado como antes", async () => {
    const r = await conciliar("J", ["cr:crJ"]);
    expect(r).toMatchObject({ status: 409, json: { erro: "O valor do lançamento do Frivo é diferente do valor do banco." } });
    expect(await situacao("J")).toBe("PENDENTE");
    expect(await baixas("crJ")).toHaveLength(0);
  });

  it("juros e multa: a conta quita com o valor dela e os 5 a mais entram como juros", async () => {
    expect(await conciliar("J", ["cr:crJ"], "JUROS")).toMatchObject({ status: 200 });
    expect(await situacao("J")).toBe("CONCILIADO");
    const [b] = await baixas("crJ");
    expect([n(b.valor), n(b.jurosMulta), n(b.desconto), n(b.tarifa)]).toEqual([100, 5, 0, 0]);
    expect((await receita("crJ")).status).toBe("RECEBIDO");
  });

  it("desconto e tarifa do banco: a conta quita e a diferença fica no campo certo", async () => {
    expect(await conciliar("D", ["cr:crD"], "DESCONTO")).toMatchObject({ status: 200 });
    const [d] = await baixas("crD");
    expect([n(d.valor), n(d.desconto), n(d.tarifa)]).toEqual([200, 10, 0]);
    expect((await receita("crD")).status).toBe("RECEBIDO");

    expect(await conciliar("T", ["cr:crT"], "TARIFA")).toMatchObject({ status: 200 });
    const [t] = await baixas("crT");
    expect([n(t.valor), n(t.desconto), n(t.tarifa)]).toEqual([300, 0, 2.5]);
    expect((await receita("crT")).status).toBe("RECEBIDO");
  });

  it("um ajuste que não fecha esta diferença é recusado (juros com o banco a menos)", async () => {
    const r = await conciliar("P1", ["cr:crP"], "JUROS");
    expect(r).toMatchObject({ status: 409, json: { erro: "Este ajuste não fecha a diferença entre o banco e a conta." } });
    expect(await situacao("P1")).toBe("PENDENTE");
  });

  it("baixa parcial e N:1: a primeira linha baixa 150, a conta segue em aberto e a segunda linha quita o resto", async () => {
    expect(await conciliar("P1", ["cr:crP"], "PARCIAL")).toMatchObject({ status: 200 });
    let c = await receita("crP");
    expect(n(c.valorRecebido)).toBe(150);
    expect(c.status).not.toBe("RECEBIDO");
    // a busca da segunda linha mostra a conta pelo que falta (250)
    const { buscarLancamentos } = await import("@/lib/financeiro/conciliacao-server");
    const cand: any = await buscarLancamentos("e1", item.P2, { de: "2026-12-01", ate: "2026-12-10" });
    expect((cand.candidatos ?? cand).find((x: any) => x.chave === "cr:crP")?.valor).toBe(250);

    // Um período que não alcança o vencimento: a conta em aberto do mesmo valor vem à parte (a atrasada paga agora)
    const longe: any = await buscarLancamentos("e1", item.P2, { de: "2026-12-20", ate: "2026-12-22" });
    expect(longe.candidatos.some((x: any) => x.chave === "cr:crP")).toBe(false);
    expect(longe.fora.map((x: any) => x.chave)).toEqual(["cr:crP"]);
    expect((cand.fora ?? []).some((x: any) => x.chave === "cr:crP")).toBe(false);
    // O nome procurado que o período não alcança vem à parte também; o nome que não existe e todo o período, nada
    const { descricao } = await receita("crP");
    expect((await buscarLancamentos("e1", item.P2, { de: "2026-12-20", ate: "2026-12-22", q: descricao }) as any).fora.map((x: any) => x.chave)).toEqual(["cr:crP"]);
    expect((await buscarLancamentos("e1", item.P2, { de: "2026-12-01", ate: "2026-12-10", q: descricao }) as any).fora).toEqual([]);
    expect((await buscarLancamentos("e1", item.P2, { de: "2026-12-20", ate: "2026-12-22", q: "não existe" }) as any).fora).toEqual([]);
    expect((await buscarLancamentos("e1", item.P2, {}) as any).fora).toEqual([]);

    expect(await conciliar("P2", ["cr:crP"])).toMatchObject({ status: 200 });
    c = await receita("crP");
    expect([n(c.valorRecebido), c.status]).toEqual([400, "RECEBIDO"]);
    expect((await baixas("crP")).map((b: any) => n(b.valor))).toEqual([150, 250]);
  });

  it("desfazer e estornar a segunda linha devolve só os 250 à conta; a primeira continua conciliada", async () => {
    const segunda = (await baixas("crP"))[1];
    const r = await chamar("financeiro/conciliacao/desfazer", "POST", {}, { movimento: `r-${segunda.id}`, modo: "ESTORNAR", motivo: "Estorno pelo banco" });
    expect(r).toMatchObject({ status: 200, json: { ok: true, estornados: 1 } });
    const c = await receita("crP");
    expect(n(c.valorRecebido)).toBe(150);
    expect(c.status).not.toBe("RECEBIDO");
    expect(await situacao("P2")).toBe("PENDENTE");
    expect(await situacao("P1")).toBe("CONCILIADO");
  });

  it("parcial com boleto emitido é recusada pela regra de sempre (cancelar o boleto antes), sem gravar nada", async () => {
    const r = await conciliar("B", ["cr:crB"], "PARCIAL");
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/boleto/i);
    expect(await situacao("B")).toBe("PENDENTE");
    expect(await baixas("crB")).toHaveLength(0);
    expect((await receita("crB")).boletoStatus).toBe("EMITIDO");
  });

  it("com um recebimento já feito e uma conta em aberto, a diferença vai para a conta em aberto", async () => {
    expect(await conciliar("X", [`r:${rec.O}`, "cr:crX"], "JUROS")).toMatchObject({ status: 200 });
    expect(await situacao("X")).toBe("CONCILIADO");
    const [b] = await baixas("crX");
    expect([n(b.valor), n(b.jurosMulta)]).toEqual([150, 10]);
  });

  it("os outros escolhidos passando do banco, nenhuma ou duas contas em aberto: recusado, nada gravado", async () => {
    expect(await conciliar("Y", [`r:${rec.O2}`, "cr:crY"], "PARCIAL")).toMatchObject({ status: 409, json: { erro: "Os outros lançamentos escolhidos já passam do valor do banco." } });
    expect(await situacao("Y")).toBe("PENDENTE");
    expect(await baixas("crY")).toHaveLength(0);

    const umaAberta = "Para revisar valores, escolha uma conta em aberto (a diferença vai para ela).";
    expect(await conciliar("Z", ["cr:crZ1", "cr:crZ2"], "DESCONTO")).toMatchObject({ status: 409, json: { erro: umaAberta } });
    expect(await conciliar("Y", [`r:${rec.O2}`], "DESCONTO")).toMatchObject({ status: 409, json: { erro: umaAberta } });
    expect(await baixas("crZ1")).toHaveLength(0);
  });

  it("ajuste desconhecido é 400; outra empresa não concilia a linha (404)", async () => {
    expect((await conciliar("Z", ["cr:crZ1"], "BONUS")).status).toBe(400);
    logar("e2");
    expect((await conciliar("Z", ["cr:crZ1"], "PARCIAL")).status).toBe(404);
    logar();
    expect(await situacao("Z")).toBe("PENDENTE");
  });

  it("pagamento: juros (o que saiu inclui os juros), desconto e parcial (o resto fica a pagar)", async () => {
    expect(await conciliar("PJ", ["cp:cpJ"], "JUROS")).toMatchObject({ status: 200 });
    const [pj] = await pagamentos("cpJ");
    expect([n(pj.valor), n(pj.jurosMulta)]).toEqual([104, 4]);
    expect((await despesa("cpJ")).status).toBe("PAGO_TOTAL");

    expect(await conciliar("PD", ["cp:cpD"], "DESCONTO")).toMatchObject({ status: 200 });
    const [pd] = await pagamentos("cpD");
    expect([n(pd.valor), n(pd.desconto)]).toEqual([195, 5]);
    expect((await despesa("cpD")).status).toBe("PAGO_TOTAL");

    expect(await conciliar("PP", ["cp:cpP"], "PARCIAL")).toMatchObject({ status: 200 });
    const pp = await despesa("cpP");
    expect([pp.status, n(pp.saldoRestante)]).toEqual(["PAGO_PARCIAL", 200]);
  });

  it("conta já recebida: a tarifa entra no recebimento, desfazer a tira e conciliar de novo a põe; a informada na baixa não sai", async () => {
    const revisar = (m: object) => chamar("financeiro/conciliacao/[itemId]/conciliar", "POST", { itemId: item.K }, {
      chaves: [`r:${rec.K}`], revisoes: [{ chave: `r:${rec.K}`, juros: null, multa: null, desconto: null, tarifa: null, parcial: null, ...m }] });
    const baixa = async () => { const [b] = await baixas("crK"); return [n(b.valor), n(b.desconto), n(b.tarifa)]; };
    const eventos = async () => (await prisma.contaReceberEvento.findMany({ where: { contaReceberId: "crK", tipo: { startsWith: "TARIFA" } }, orderBy: { criadoEm: "asc" } })).map((e: any) => e.tipo);
    expect(await revisar({ desconto: 2.5 })).toMatchObject({ status: 409, json: { erro: "O que já foi recebido aceita só a tarifa do banco." } });
    expect((await revisar({ tarifa: 2 })).status).toBe(409);
    expect([await baixa(), await eventos(), await situacao("K")]).toEqual([[100, 0, 0], [], "PENDENTE"]);

    const { previaDesfazer, desfazerComModo } = await import("@/lib/financeiro/conciliacao-desfazer-server");
    expect((await revisar({ tarifa: 2.5 })).status).toBe(200);
    expect([await baixa(), await situacao("K")]).toEqual([[100, 0, 2.5], "CONCILIADO"]);
    expect(await previaDesfazer({ empresaId: "e1", itemId: item.K, podeReceber: true })).toMatchObject({ ok: true, previa: { tarifa: 2.5 } });
    expect(await desfazerComModo({ empresaId: "e1", usuarioId: "u1", itemId: item.K, modo: "MANTER", podeReceber: true })).toMatchObject({ ok: true });
    expect([await baixa(), await situacao("K"), await eventos()]).toEqual([[100, 0, 0], "PENDENTE", ["TARIFA_LANCADA", "TARIFA_RETIRADA"]]);
    expect((await receita("crK")).status).toBe("RECEBIDO");

    // A tarifa que a pessoa informou na baixa: concilia pelo líquido e continua lá depois de desfazer
    await prisma.contaReceberEvento.deleteMany({ where: { contaReceberId: "crK", tipo: { startsWith: "TARIFA" } } });
    await prisma.contaReceberRecebimento.update({ where: { id: rec.K }, data: { tarifa: 2.5 } });
    expect((await conciliar("K", [`r:${rec.K}`])).status).toBe(200);
    expect(await previaDesfazer({ empresaId: "e1", itemId: item.K, podeReceber: true })).toMatchObject({ previa: { tarifa: 0 } });
    await desfazerComModo({ empresaId: "e1", usuarioId: "u1", itemId: item.K, modo: "MANTER", podeReceber: true });
    expect(await baixa()).toEqual([100, 0, 2.5]);
  });

  it("tarifa do banco não serve a pagamento (vira despesa à parte): recusado", async () => {
    expect(await conciliar("PT", ["cp:cpT"], "TARIFA")).toMatchObject({ status: 409, json: { erro: "Este ajuste não fecha a diferença entre o banco e a conta." } });
    expect(await situacao("PT")).toBe("PENDENTE");
    expect(await pagamentos("cpT")).toHaveLength(0);
  });
});
