/**
 * Caçada CO-1 (decisão de 22/12), PostgreSQL real e rotas reais: conciliar sozinho não dá poder de lançar.
 *  - com Conciliar e Fluxo de caixa, SEM Contas a receber: o Novo lançamento numa entrada (cria a receita e a baixa)
 *    e o conciliar com a conta a receber em aberto (registra o recebimento) respondem 403, e nada é gravado;
 *  - a mesma pessoa liga a linha ao recebimento que já foi baixado, e a saída (despesa) segue como antes;
 *  - o lote devolve o par recusado com o motivo e concilia os outros;
 *  - com Contas a receber, cria e baixa como antes.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-lancar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { SEM_PERMISSAO_RECEITA_CONCILIACAO } from "@/lib/financeiro/conciliacao-permissao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_lancar_${process.pid}`;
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
${linha("A1", "20261203", "1250.00", "PIX JOAO")}
${linha("A2", "20261204", "300.00", "PIX MARIA")}
${linha("A3", "20261205", "45.00", "PIX AVULSO")}
${linha("A4", "20261207", "-6.50", "TARIFA PACOTE")}
${linha("A5", "20261208", "-80.00", "POSTO GASOLINA")}
${linha("A6", "20261209", "70.00", "PIX LOTE")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Caçada CO-1: lançar pela conciliação pede o poder de lançar (PostgreSQL real)", () => {
  let prisma: any;
  const item: Record<string, string> = {};
  let recA2 = "";
  const novo = (id: string, d: Record<string, unknown>) => chamar(`${BASE}/[itemId]/novo-lancamento`, "POST", { itemId: item[id] }, d);
  const conciliar = (id: string, chave: string) => chamar(`${BASE}/[itemId]/conciliar`, "POST", { itemId: item[id] }, { chave });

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
    await prisma.contaBancaria.create({ data: { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-10-31") } });
    await prisma.cliente.create({ data: { id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Combustível", tipo: "DESPESA" },
    ] });
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "cli1", numero: "R-1", descricao: "Instalação", valor: 1250, status: "A_RECEBER", dataVencimento: dia("2026-12-03") },
      { id: "cr2", empresaId: "e1", clienteId: "cli1", numero: "R-2", descricao: "Manutenção", valor: 300, status: "A_RECEBER", dataVencimento: dia("2026-12-01"), contaBancariaId: "c1" },
      { id: "cr3", empresaId: "e1", clienteId: "cli1", numero: "R-3", descricao: "Visita", valor: 70, status: "A_RECEBER", dataVencimento: dia("2026-12-09") },
    ] });
    // O recebimento que já foi baixado (em Contas a receber, por quem pode): é o que quem só concilia pode ligar
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    recA2 = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, {
      empresaId: "e1", contaId: "cr2", valor: 300, data: dia("2026-12-04"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1",
    }))).recebimentoId;
    await prisma.contaPagar.create({ data: {
      id: "cp1", empresaId: "e1", numero: "P-1", fornecedor: "", descricao: "Tarifa", valorTotal: 6.5, valorPago: 0, saldoRestante: 6.5,
      status: "PENDENTE", dataVencimento: dia("2026-12-07"), contaBancariaId: "c1",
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

  it("sem Contas a receber: o Novo lançamento numa entrada é recusado e nada é criado", async () => {
    logar({ receber: false });
    const antes = await prisma.contaReceber.count();
    const r = await novo("A3", { descricao: "Pix avulso", categoriaId: "catR", contraparteId: "cli1" });
    expect(r).toEqual({ status: 403, json: { erro: SEM_PERMISSAO_RECEITA_CONCILIACAO } });
    expect(await prisma.contaReceber.count()).toBe(antes);
    expect(await prisma.conciliacao.count({ where: { extratoItemId: item.A3 } })).toBe(0);
  });

  it("sem Contas a receber: conciliar com a conta a receber EM ABERTO (que daria a baixa) é recusado", async () => {
    logar({ receber: false });
    const r = await conciliar("A1", "cr:cr1");
    expect(r).toEqual({ status: 403, json: { erro: SEM_PERMISSAO_RECEITA_CONCILIACAO } });
    expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: "cr1" } })).toBe(0);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).status).toBe("A_RECEBER");
  });

  it("sem Contas a receber: liga a linha ao recebimento JÁ BAIXADO; a despesa segue como antes", async () => {
    logar({ receber: false });
    expect((await conciliar("A2", `r:${recA2}`)).status).toBe(200);
    expect(await prisma.conciliacao.count({ where: { extratoItemId: item.A2, recebimentoId: recA2, desfeitaEm: null } })).toBe(1);
    // a saída: o Fluxo de caixa (que o Conciliar já exige) é o que cria e paga a conta a pagar
    expect((await conciliar("A4", "cp:cp1")).status).toBe(200);
    expect((await novo("A5", { descricao: "Combustível", categoriaId: "catD" })).status).toBe(201);
  });

  it("o lote: o par com a conta a receber em aberto volta com o motivo", async () => {
    logar({ receber: false });
    const r = await chamar(`${BASE}/lote`, "POST", {}, { pares: [{ itemId: item.A6, chave: "cr:cr3" }] });
    expect(r.json).toEqual({ feitos: [], falhas: [{ itemId: item.A6, erro: SEM_PERMISSAO_RECEITA_CONCILIACAO }] });
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr3" } })).status).toBe("A_RECEBER");
  });

  it("com Contas a receber: cria a receita e dá a baixa pela conciliação, como antes", async () => {
    logar({ receber: true });
    expect((await conciliar("A1", "cr:cr1")).status).toBe(200);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).status).toBe("RECEBIDO");
    expect((await novo("A3", { descricao: "Pix avulso", categoriaId: "catR", contraparteId: "cli1" })).status).toBe(201);
    expect((await chamar(`${BASE}/lote`, "POST", {}, { pares: [{ itemId: item.A6, chave: "cr:cr3" }] })).json).toEqual({ feitos: [item.A6], falhas: [] });
  });
});
