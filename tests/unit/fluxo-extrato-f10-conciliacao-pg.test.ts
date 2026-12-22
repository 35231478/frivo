/**
 * F10 (docs/fluxo-extrato/proposta.md, Parte 7), PostgreSQL real e rotas reais: Conciliação bancária.
 *  - importar o OFX na conta da empresa: a linha que a conta já tem não entra de novo; arquivo que não é OFX e conta
 *    de outra empresa não passam;
 *  - Conciliações pendentes: o lançamento encontrado de cada linha (recebimento, pagamento, transferência e conta em
 *    aberto), o aviso do mês anterior, os contadores;
 *  - Conciliar: liga; a conta em aberto ganha a baixa na data e na conta do banco; o mesmo par não liga duas vezes;
 *    valor diferente não liga;
 *  - Novo lançamento (receita pede cliente; despesa sem fornecedor vale) e Nova transferência, já conciliados;
 *  - estornar o recebimento devolve a linha às pendentes (a ligação velha fica desfeita ao conciliar de novo);
 *  - Arquivar e Restaurar (linha do banco não se exclui); preferências; nada da outra empresa; a conta com extrato não se
 *    exclui; a lista mostra as pendências.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fluxo-extrato-f10-conciliacao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f10_conc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const DEZ = { de: "2026-12-01", ate: "2026-12-31" };

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const BASE = "financeiro/conciliacao";
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const headers = corpo instanceof FormData ? undefined : { "Content-Type": "application/json" };
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers, body });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
function importar(contaId: string, texto: string) {
  const f = new FormData();
  f.set("contaId", contaId);
  f.set("arquivo", new File([texto], "extrato.ofx"));
  return chamar(`${BASE}/importar`, "POST", {}, f);
}
const conciliarRota = (itemId: string, chave: string) => chamar(`${BASE}/[itemId]/conciliar`, "POST", { itemId }, { chave });
const itens = (acao: string, ids: string[]) => chamar(`${BASE}/itens`, "POST", {}, { acao, ids });

const ofx = (linhas: [string, string, string, string][]) => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261101<DTEND>20261209
${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const EXTRATO = ofx([
  ["N1", "20261120", "-5.00", "TARIFA NOVEMBRO"],
  ["A1", "20261203", "1250.00", "PIX JOAO"],
  ["A2", "20261204", "300.00", "PIX MARIA"],
  ["A3", "20261207", "-6.50", "TARIFA PACOTE"],
  ["A4", "20261205", "500.00", "TED CAIXA"],
  ["A5", "20261208", "-80.00", "POSTO GASOLINA"],
  ["A6", "20261209", "45.00", "PIX AVULSO"],
  ["A7", "20261209", "-200.00", "ENVIO CAIXA"],
  ["A8", "20261202", "-1.00", "LINHA REPETIDA"],
]);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F10: Conciliação bancária (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/conciliacao-server");
  const item: Record<string, string> = {};
  let recA2 = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    // Os índices únicos parciais e as travas que só o SQL do PR tem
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
      { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-10-31") },
      { id: "c2", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXINHA", saldoInicial: 0, saldoInicialEm: dia("2026-10-31") },
      { id: "c9", empresaId: "e2", nome: "Conta da outra", tipo: "CORRENTE" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" },
      { id: "cli9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "55566677788" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Combustível", tipo: "DESPESA" },
    ] });
    // O Frivo: conta a receber em aberto (sem conta), recebimento já feito, conta a pagar em aberto e uma transferência
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "cli1", numero: "R-1", descricao: "Instalação", valor: 1250, status: "A_RECEBER", dataVencimento: dia("2026-12-03") },
      { id: "cr2", empresaId: "e1", clienteId: "cli1", numero: "R-2", descricao: "Manutenção", valor: 300, status: "A_RECEBER", dataVencimento: dia("2026-12-01"), contaBancariaId: "c1" },
    ] });
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    recA2 = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, {
      empresaId: "e1", contaId: "cr2", valor: 300, data: dia("2026-12-04"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1",
    }))).recebimentoId;
    await prisma.contaPagar.create({ data: {
      id: "cp1", empresaId: "e1", numero: "P-1", fornecedor: "", descricao: "Tarifa", valorTotal: 6.5, valorPago: 0, saldoRestante: 6.5,
      status: "PENDENTE", dataVencimento: dia("2026-12-07"), contaBancariaId: "c1",
    } });
    await prisma.transferenciaConta.create({ data: { id: "t1", empresaId: "e1", contaOrigemId: "c2", contaDestinoId: "c1", valor: 500, data: dia("2026-12-05"), descricao: "Depósito do caixa" } });
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("importar: entra uma vez; de novo, nada repete; arquivo errado e conta da outra empresa não passam", async () => {
    const r = await importar("c1", EXTRATO);
    expect([r.status, r.json]).toEqual([201, { novos: 9, repetidos: 0, inicio: "2026-11-01", fim: "2026-12-09" }]);
    expect((await importar("c1", EXTRATO)).json).toMatchObject({ novos: 0, repetidos: 9 });
    expect((await importar("c1", "data;valor")).status).toBe(400);
    expect((await importar("c9", EXTRATO)).status).toBe(404);
    for (const i of await prisma.extratoItem.findMany({ where: { contaBancariaId: "c1" } })) item[i.idBanco] = i.id;
    expect(await prisma.extratoImportacao.count({ where: { contaBancariaId: "c1" } })).toBe(2);
  });

  it("pendentes de dezembro: o par de cada linha, o aviso de novembro e os contadores", async () => {
    const t = await srv.conciliacaoDaConta("e1", "c1", DEZ);
    const pares = Object.fromEntries(t.pares.map((p) => [p.linha.descricao, p.par?.chave ?? null]));
    expect(pares).toEqual({
      "LINHA REPETIDA": null, "PIX JOAO": "cr:cr1", "PIX MARIA": `r:${recA2}`, "TED CAIXA": "t:t1", "TARIFA PACOTE": "cp:cp1",
      "POSTO GASOLINA": null, "PIX AVULSO": null, "ENVIO CAIXA": null,
    });
    expect(t.aviso?.texto).toBe("Existe 1 lançamento do banco não conciliado em novembro de 2026.");
    expect(t.resumo).toMatchObject({ todos: 8, recebimentos: 4, pagamentos: 4 });
  });

  it("conciliar: o recebimento, o pagamento em aberto (com a baixa) e a transferência; o mesmo par não liga duas vezes", async () => {
    expect((await conciliarRota(item.A2, `r:${recA2}`)).status).toBe(200);
    expect((await conciliarRota(item.A2, `r:${recA2}`)).json.erro).toBe("Este lançamento do banco já foi conciliado.");
    expect((await conciliarRota(item.A1, `r:${recA2}`)).status).toBe(409);
    expect((await conciliarRota(item.A3, "cp:cp1")).status).toBe(200);
    const cp = await prisma.contaPagar.findUnique({ where: { id: "cp1" }, include: { pagamentos: true } });
    expect([cp.status, cp.pagamentos.length, cp.pagamentos[0].contaBancariaId, cp.pagamentos[0].dataPagamento.toISOString().slice(0, 10)]).toEqual(["PAGO_TOTAL", 1, "c1", "2026-12-07"]);
    expect((await conciliarRota(item.A4, "t:t1")).status).toBe(200);
  });

  it("conciliar a conta a receber em aberto (sem conta): a baixa sai na data e na conta do banco", async () => {
    expect((await conciliarRota(item.A1, "cr:cr1")).status).toBe(200);
    const cr = await prisma.contaReceber.findUnique({ where: { id: "cr1" }, include: { recebimentos: true } });
    expect([cr.status, cr.recebimentos[0].contaBancariaId, cr.recebimentos[0].data.toISOString().slice(0, 10), Number(cr.recebimentos[0].valor)]).toEqual(["RECEBIDO", "c1", "2026-12-03", 1250]);
    expect(await prisma.conciliacao.count({ where: { empresaId: "e1", desfeitaEm: null } })).toBe(4);
  });

  it("valor diferente não liga", async () => {
    await prisma.contaPagar.create({ data: { id: "cp2", empresaId: "e1", numero: "P-2", fornecedor: "", descricao: "Outra", valorTotal: 81, valorPago: 0, saldoRestante: 81, status: "PENDENTE", dataVencimento: dia("2026-12-08") } });
    const r = await conciliarRota(item.A5, "cp:cp2");
    expect([r.status, r.json.erro]).toEqual([409, "O valor do lançamento do Frivo é diferente do valor do banco."]);
    expect((await prisma.contaPagar.findUnique({ where: { id: "cp2" } })).status).toBe("PENDENTE");
  });

  it("novo lançamento: a despesa sem fornecedor; a receita pede o cliente", async () => {
    const d = await srv.novoLancamento({ empresaId: "e1", usuarioId: "u1", itemId: item.A5, dados: { descricao: "Gasolina", categoriaId: "catD" } }, AGORA);
    expect(d.ok).toBe(true);
    const cp = await prisma.contaPagar.findUnique({ where: { id: (d as any).contaId }, include: { pagamentos: true } });
    expect([cp.status, Number(cp.valorTotal), cp.categoriaId, cp.pagamentos[0].contaBancariaId]).toEqual(["PAGO_TOTAL", 80, "catD", "c1"]);
    // VF-17: a despesa nasce com a competência na data do banco, como a receita (o Clonar abria com ela vazia)
    expect(cp.dataCompetencia?.toISOString()).toBe(cp.dataVencimento?.toISOString());

    const semCliente = await srv.novoLancamento({ empresaId: "e1", usuarioId: "u1", itemId: item.A6, dados: { descricao: "Avulso", categoriaId: "catR" } }, AGORA);
    expect(semCliente).toMatchObject({ ok: false, status: 400, campos: { clienteId: "Escolha o cliente." } });
    const daOutra = await srv.novoLancamento({ empresaId: "e1", usuarioId: "u1", itemId: item.A6, dados: { descricao: "Avulso", categoriaId: "catR", contraparteId: "cli9" } }, AGORA);
    expect(daOutra).toMatchObject({ ok: false, status: 400 });
    const r = await srv.novoLancamento({ empresaId: "e1", usuarioId: "u1", itemId: item.A6, dados: { descricao: "Avulso", categoriaId: "catR", contraparteId: "cli1" } }, AGORA);
    expect(r.ok).toBe(true);
    const cr = await prisma.contaReceber.findUnique({ where: { id: (r as any).contaId } });
    expect([cr.status, Number(cr.valor), cr.contaBancariaId]).toEqual(["RECEBIDO", 45, "c1"]);
    expect(cr.dataCompetencia?.toISOString()).toBe(cr.dataVencimento?.toISOString());
  });

  it("nova transferência: da linha de saída, desta conta para a outra; a mesma conta não vale", async () => {
    expect(await srv.novaTransferencia({ empresaId: "e1", usuarioId: "u1", itemId: item.A7, outraContaId: "c1" }, AGORA)).toMatchObject({ ok: false, status: 400 });
    const r = await srv.novaTransferencia({ empresaId: "e1", usuarioId: "u1", itemId: item.A7, outraContaId: "c2" }, AGORA);
    expect(r.ok).toBe(true);
    const t = await prisma.transferenciaConta.findUnique({ where: { id: (r as any).transferenciaId } });
    expect([t.contaOrigemId, t.contaDestinoId, Number(t.valor), t.descricao]).toEqual(["c1", "c2", 200, "ENVIO CAIXA"]);
  });

  it("a outra empresa não vê nem mexe", async () => {
    logar("e2");
    expect((await conciliarRota(item.A8, "cp:cp2")).status).toBe(404);
    expect((await itens("arquivar", [item.A8])).status).toBe(409);
    expect((await chamar(`${BASE}/arquivados`, "GET", {})).status).toBe(400);
    expect(await srv.conciliacaoDaConta("e2", "c1", DEZ)).toMatchObject({ pares: [] });
    expect((await srv.resumoConciliacaoDasContas("e2")).size).toBe(0);
  });

  it("arquivar e restaurar; linha do banco não se exclui (nem arquivada)", async () => {
    expect((await itens("excluir", [item.A8])).status).toBe(400);
    expect((await itens("arquivar", [item.A8])).json).toEqual({ feitos: 1 });
    expect((await srv.conciliacaoDaConta("e1", "c1", DEZ)).pares.map((p) => p.linha.descricao)).toEqual([]);
    expect((await srv.arquivadosDaConta("e1", "c1", DEZ)).linhas.map((l) => l.descricao)).toEqual(["LINHA REPETIDA"]);
    expect((await conciliarRota(item.A8, "cp:cp2")).json.erro).toMatch(/arquivado/);
    expect((await itens("restaurar", [item.A8])).json).toEqual({ feitos: 1 });
    expect((await srv.conciliacaoDaConta("e1", "c1", DEZ)).resumo.todos).toBe(1);
    await itens("arquivar", [item.A8]);
    expect((await itens("excluir", [item.A8])).status).toBe(400);
    expect(await prisma.extratoItem.count({ where: { id: item.A8 } })).toBe(1);
  });

  it("estornar o recebimento devolve a linha às pendentes; conciliar de novo desfaz a ligação velha", async () => {
    await prisma.contaReceberRecebimento.update({ where: { id: recA2 }, data: { estornadoEm: AGORA } });
    const t = await srv.conciliacaoDaConta("e1", "c1", DEZ);
    expect(t.pares.map((p) => [p.linha.descricao, p.par])).toEqual([["PIX MARIA", null]]);
    expect((await srv.resumoConciliacaoDasContas("e1")).get("c1")?.pendencias).toBe(2); // a de novembro e esta
    const r = await srv.novoLancamento({ empresaId: "e1", usuarioId: "u1", itemId: item.A2, dados: { descricao: "Manutenção", categoriaId: "catR", contraparteId: "cli1" } }, AGORA);
    expect(r.ok).toBe(true);
    const ligacoes = await prisma.conciliacao.findMany({ where: { extratoItemId: item.A2 }, orderBy: { criadoEm: "asc" } });
    expect(ligacoes.map((l: any) => [l.recebimentoId === recA2, !!l.desfeitaEm])).toEqual([[true, true], [false, false]]);
  });

  it("preferências: gravam por empresa", async () => {
    expect((await chamar(`${BASE}/preferencias`, "PUT", {}, { exata: true, aproximada: false })).status).toBe(200);
    expect((await chamar(`${BASE}/preferencias`, "GET")).json).toMatchObject({ exata: true, aproximada: false });
    expect(await srv.preferenciasDaEmpresa("e2")).toEqual({ exata: true, aproximada: true });
  });

  it("a conta com extrato importado não se exclui; a lista mostra as pendências", async () => {
    const r = await chamar("contas-bancarias/[id]", "DELETE", { id: "c1" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/extrato/);
    const { contasFinanceirasDaEmpresa } = await import("@/lib/financeiro/contas-financeiras-server");
    const d = await contasFinanceirasDaEmpresa("e1", AGORA);
    expect(d.contas.map((c) => [c.id, c.conciliacao])).toEqual([["c2", null], ["c1", { pendencias: 1 }]]);
  });
});
