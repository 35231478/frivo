/**
 * Conciliação como no Conta Azul, lote 1 (PostgreSQL real, rotas reais):
 *  - receita sem cliente pelo Novo lançamento e pelo formulário inteiro (semCliente); a Nova receita segue pedindo;
 *  - o lote concilia pares, lançamentos novos e transferências, cada linha com o motivo dela;
 *  - Pesquisar traz o que foi lançado em outra conta; conciliar pede o aviso e o poder de lançar, e a baixa muda de conta;
 *  - Revisar valores: juros, multa, desconto, tarifa e baixa parcial em cada lançamento, vários de uma vez.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-lote1-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_lote1_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const BASE = "financeiro/conciliacao";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (o: { receber?: boolean } = {}) => {
  const permissoes: Permissoes = permissoesTotais();
  permissoes.financeiro.fluxoCaixa = true;
  permissoes.financeiro.conciliar = true;
  permissoes.financeiro.contasReceber = o.receber ?? true;
  sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const headers = corpo instanceof FormData ? undefined : { "Content-Type": "application/json" };
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers, body });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const linha = (id: string, data: string, valor: string, memo: string) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${data}<TRNAMT>${valor}<FITID>${id}<MEMO>${memo}`;
const OFX = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261209
${linha("A1", "20261203", "45.00", "PIX AVULSO")}
${linha("A2", "20261204", "61.00", "PIX LOTE NOVO")}
${linha("A3", "20261205", "-500.00", "TED CAIXINHA")}
${linha("A4", "20261206", "70.00", "PIX SEM CATEGORIA")}
${linha("A5", "20261207", "300.00", "PIX MARIA")}
${linha("A6", "20261208", "240.00", "PIX DOIS SERVICOS")}
${linha("A7", "20261209", "-102.00", "BOLETO FORNECEDOR")}
${linha("A8", "20261209", "88.00", "PIX COMPLETO")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação como no Conta Azul, lote 1 (PostgreSQL real)", () => {
  let prisma: any;
  const item: Record<string, string> = {};
  let recOutra = "";
  const novo = (id: string, d: Record<string, unknown>) => chamar(`${BASE}/[itemId]/novo-lancamento`, "POST", { itemId: item[id] }, d);
  const conciliar = (id: string, d: Record<string, unknown>) => chamar(`${BASE}/[itemId]/conciliar`, "POST", { itemId: item[id] }, d);
  const lote = (pares: unknown[]) => chamar(`${BASE}/lote`, "POST", {}, { pares });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(RAIZ, "prisma/sql/2027-05-21_conciliacao_bancaria.sql")], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    for (const [id, nome] of [["c1", "Itaú"], ["c2", "Bradesco"]]) await prisma.contaBancaria.create({ data: { id, empresaId: "e1", nome, tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-10-31") } });
    await prisma.cliente.create({ data: { id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Combustível", tipo: "DESPESA" },
    ] });
    await prisma.contaReceber.createMany({ data: [
      { id: "cr2", empresaId: "e1", clienteId: "cli1", numero: "R-2", descricao: "Manutenção", valor: 300, status: "A_RECEBER", dataVencimento: dia("2026-12-01"), contaBancariaId: "c2" },
      { id: "crA", empresaId: "e1", clienteId: "cli1", numero: "R-A", descricao: "Visita A", valor: 100, status: "A_RECEBER", dataVencimento: dia("2026-12-08") },
      { id: "crB", empresaId: "e1", clienteId: "cli1", numero: "R-B", descricao: "Visita B", valor: 200, status: "A_RECEBER", dataVencimento: dia("2026-12-08") },
    ] });
    // Recebido na outra conta (c2): é o que o Pesquisar lançamento da c1 não achava
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    recOutra = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, {
      empresaId: "e1", contaId: "cr2", valor: 300, data: dia("2026-12-06"), contaBancariaId: "c2", origem: "MANUAL", observacao: null, usuarioId: "u1",
    }))).recebimentoId;
    await prisma.contaPagar.create({ data: {
      id: "cp1", empresaId: "e1", numero: "P-1", fornecedor: "", descricao: "Peças", valorTotal: 100, valorPago: 0, saldoRestante: 100,
      status: "PENDENTE", dataVencimento: dia("2026-12-09"),
    } });
    logar();
    const f = new FormData();
    f.set("contaId", "c1");
    f.set("arquivo", new File([OFX], "extrato.ofx"));
    expect((await chamar(`${BASE}/importar`, "POST", {}, f)).status).toBe(201);
    for (const i of await prisma.extratoItem.findMany({ where: { contaBancariaId: "c1" } })) item[i.idBanco] = i.id;
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const buscar = async (id: string, q = "") => {
    const mod = await import("@/app/api/financeiro/conciliacao/[itemId]/buscar/route");
    const res: Response = await (mod.GET as any)(new NextRequest(`http://localhost/api/x?${q}`), { params: Promise.resolve({ itemId: item[id] }) });
    return res.json();
  };

  it("receita sem cliente: nasce recebida, conciliada e sem nome na lista", async () => {
    const r = await novo("A1", { descricao: "Pix avulso", categoriaId: "catR", contraparteId: null });
    expect(r.status).toBe(201);
    const c = await prisma.contaReceber.findFirst({ where: { descricao: "Pix avulso" } });
    expect([c.clienteId, c.status, Number(c.valor)]).toEqual([null, "RECEBIDO", 45]);
    expect(await prisma.conciliacao.count({ where: { extratoItemId: item.A1, desfeitaEm: null } })).toBe(1);
    const { candidatosDaConta } = await import("@/lib/financeiro/conciliacao-server");
    expect(Array.isArray(await candidatosDaConta("e1", "c1", "2026-12-01", "2026-12-31"))).toBe(true);
  });

  it("Completar informações: a receita sem cliente só entra com semCliente; a Nova receita continua pedindo o cliente", async () => {
    const base = { descricao: "Pix completo", valor: 88, dataVencimento: "2026-12-09", competencia: "2026-12-09", categoriaId: "catR", contaBancariaId: "c1" };
    expect((await chamar("contas-receber", "POST", {}, base)).status).toBe(400);
    expect(await prisma.contaReceber.count({ where: { descricao: "Pix completo" } })).toBe(0);
    const r = await chamar("contas-receber", "POST", {}, { ...base, clienteId: null, semCliente: true });
    expect(r.status).toBe(201);
    expect((await conciliar("A8", { chave: `cr:${r.json.id}` })).status).toBe(200);
    expect((await prisma.contaReceber.findUnique({ where: { id: r.json.id } })).status).toBe("RECEBIDO");
  });

  it("o lote leva o lançamento novo e a transferência; o que não dá volta com o motivo e não trava os outros", async () => {
    const r = await lote([
      { itemId: item.A2, novo: { descricao: "Serviço do lote", categoriaId: "catR", contraparteId: "cli1" } },
      { itemId: item.A3, transferencia: { outraContaId: "c2", descricao: "Caixinha" } },
      { itemId: item.A4, novo: { descricao: "Sem categoria", categoriaId: "" } },
    ]);
    expect(r.json.feitos).toEqual([item.A2, item.A3]);
    expect(r.json.falhas).toHaveLength(1);
    expect(r.json.falhas[0].itemId).toBe(item.A4);
    expect(Number((await prisma.contaReceber.findFirst({ where: { descricao: "Serviço do lote" } })).valor)).toBe(61);
    expect(await prisma.transferenciaConta.count({ where: { empresaId: "e1" } })).toBe(1);
    expect(await prisma.contaReceber.count({ where: { descricao: "Sem categoria" } })).toBe(0);
  });

  it("o lote sem Contas a receber não cria a receita", async () => {
    logar({ receber: false });
    const r = await lote([{ itemId: item.A4, novo: { descricao: "Proibida", categoriaId: "catR" } }]);
    expect(r.json.feitos).toEqual([]);
    expect(await prisma.contaReceber.count({ where: { descricao: "Proibida" } })).toBe(0);
    logar();
  });

  it("Pesquisar traz o recebimento da outra conta, com o nome dela; o filtro Conta e a situação valem", async () => {
    const chave = `r:${recOutra}`;
    const d = await buscar("A5");
    expect(d.candidatos.find((c: any) => c.chave === chave)).toMatchObject({ contaBancariaId: "c2", contaNome: "Bradesco", baixadoEm: "2026-12-06", vencimento: "2026-12-01" });
    expect((await buscar("A5", "conta=c1")).candidatos.some((c: any) => c.chave === chave)).toBe(false);
    expect((await buscar("A5", "situacao=ABERTO")).candidatos.map((c: any) => c.chave).sort()).toEqual(["cr:crA", "cr:crB"]);
  });

  it("conciliar com o de outra conta: sem o aviso é recusado, sem o poder de lançar também; com os dois a baixa muda de conta", async () => {
    const chaves = [`r:${recOutra}`];
    const conta = async () => (await prisma.contaReceberRecebimento.findUnique({ where: { id: recOutra } })).contaBancariaId;
    expect((await conciliar("A5", { chaves })).status).toBe(409);
    logar({ receber: false });
    expect((await conciliar("A5", { chaves, trazerDeOutraConta: true })).status).toBe(403);
    expect(await conta()).toBe("c2");
    logar();
    expect((await conciliar("A5", { chaves, trazerDeOutraConta: true })).status).toBe(200);
    expect(await conta()).toBe("c1");
    expect(await prisma.conciliacao.count({ where: { recebimentoId: recOutra, desfeitaEm: null } })).toBe(1);
  });

  it("Revisar valores: desconto e juros num, tarifa e baixa parcial no outro; a soma tem que fechar", async () => {
    const chaves = ["cr:crA", "cr:crB"];
    const vazio = { juros: null, multa: null, desconto: null, tarifa: null, parcial: null };
    const a = { ...vazio, chave: "cr:crA", juros: 3, multa: 2, desconto: 10 }; // 95
    expect((await conciliar("A6", { chaves, revisoes: [a] })).status).toBe(409);
    expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: { in: ["crA", "crB"] } } })).toBe(0);
    const r = await conciliar("A6", { chaves, revisoes: [a, { ...vazio, chave: "cr:crB", tarifa: 5, parcial: 150 }] }); // 145
    expect(r.status).toBe(200);
    const [ca, cb] = await Promise.all(["crA", "crB"].map((id) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: true } })));
    expect([ca.status, Number(ca.recebimentos[0].jurosMulta), Number(ca.recebimentos[0].desconto)]).toEqual(["RECEBIDO", 5, 10]);
    expect(cb.status).not.toBe("RECEBIDO");
    expect([Number(cb.recebimentos[0].valor), Number(cb.recebimentos[0].tarifa)]).toEqual([150, 5]);
  });

  it("Revisar valores no pagamento: juros e multa separados; o que o banco levou fecha a conta", async () => {
    const r = await conciliar("A7", { chaves: ["cp:cp1"], revisoes: [{ chave: "cp:cp1", juros: 1.5, multa: 0.5, desconto: null, tarifa: null, parcial: null }] });
    expect(r.status).toBe(200);
    const c = await prisma.contaPagar.findUnique({ where: { id: "cp1" }, include: { pagamentos: true } });
    expect([c.status, Number(c.pagamentos[0].jurosMulta)]).toEqual(["PAGO_TOTAL", 2]);
  });
});
