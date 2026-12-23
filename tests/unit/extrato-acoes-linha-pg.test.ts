/**
 * Extrato › Ações da linha (paridade, Parte 1): PostgreSQL real, rotas de verdade.
 *  - Despesa e receita conciliadas: o Editar só aceita a descrição (o resto volta 409 com o motivo); a despesa paga e
 *    conciliada ainda troca a descrição; desfeita a conciliação, o Editar volta a valer.
 *  - Ver comprovante: entrega o arquivo do pagamento, só da empresa de quem chama.
 *  - Clonar: os campos da conta para a Nova, só da empresa; nada é gravado.
 *  - A linha do extrato marca o comprovante.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/extrato-acoes-linha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { MSG_CONCILIADO } from "@/lib/financeiro/lancamento-conciliado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_extrato_acoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return res;
}
const json = async (r: Response) => ({ status: r.status, json: await r.json().catch(() => null) });
const dia = (s: string) => new Date(`${s}T12:00:00Z`);
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 comprovante").toString("base64")}`;

describe.skipIf(!URL_PG)("Extrato › Ações da linha (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const r of ["contas-pagar/[id]", "contas-receber/[id]", "financeiro/extrato/comprovante"]) await import(/* @vite-ignore */ `@/app/api/${r}/route`);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.createMany({ data: [{ id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Clínica Vitta", cpfCnpj: "11.111.111/0001-11" }] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Imobiliária Centro" }] });

    // Despesa paga (com comprovante) e conciliada; receita recebida em parte e conciliada
    await prisma.contaPagar.create({ data: { id: "cp1", empresaId: "e1", numero: "CP-1", fornecedorId: "f1", fornecedor: "Imobiliária Centro", descricao: "Aluguel",
      valorTotal: 1000, valorPago: 1000, saldoRestante: 0, status: "PAGO_TOTAL", dataVencimento: dia("2026-12-05"), contaBancariaId: "inter" } });
    await prisma.pagamentoContaPagar.create({ data: { id: "pg1", contaPagarId: "cp1", valor: 1000, dataPagamento: dia("2026-12-05"), contaBancariaId: "inter", comprovante: PDF } });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", numero: "CR-1", clienteId: "c1", descricao: "PMOC dezembro",
      valor: 800, valorRecebido: 300, status: "A_RECEBER", dataVencimento: dia("2026-12-10"), contaBancariaId: "inter" } });
    await prisma.contaReceberRecebimento.create({ data: { id: "rc1", empresaId: "e1", contaReceberId: "cr1", valor: 300, data: dia("2026-12-06"), contaBancariaId: "inter" } });
    await prisma.extratoImportacao.create({ data: { id: "imp1", empresaId: "e1", contaBancariaId: "inter", arquivoNome: "dez.ofx" } });
    await prisma.extratoItem.createMany({ data: [
      { id: "b1", empresaId: "e1", contaBancariaId: "inter", importacaoId: "imp1", data: dia("2026-12-05"), valor: -1000, descricao: "PIX ALUGUEL", idBanco: "1", situacao: "CONCILIADO" },
      { id: "b2", empresaId: "e1", contaBancariaId: "inter", importacaoId: "imp1", data: dia("2026-12-06"), valor: 300, descricao: "PIX VITTA", idBanco: "2", situacao: "CONCILIADO" },
    ] });
    await prisma.conciliacao.createMany({ data: [
      { id: "k1", empresaId: "e1", extratoItemId: "b1", pagamentoId: "pg1" },
      { id: "k2", empresaId: "e1", extratoItemId: "b2", recebimentoId: "rc1" },
    ] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });
  beforeEach(() => como());

  it("despesa paga e conciliada: só a descrição muda; o resto volta com o motivo", async () => {
    expect(await json(await chamar("contas-pagar/[id]", "PUT", { valorTotal: 900 }, { id: "cp1" }))).toMatchObject({ status: 409, json: { erro: MSG_CONCILIADO } });
    expect(await json(await chamar("contas-pagar/[id]", "PUT", { descricao: "Aluguel", valorTotal: 1000 }, { id: "cp1" }))).toMatchObject({ status: 409 });
    expect((await chamar("contas-pagar/[id]", "PUT", { descricao: "Aluguel da sala" }, { id: "cp1" })).status).toBe(200);
    const c = await prisma.contaPagar.findUnique({ where: { id: "cp1" } });
    expect([c.descricao, Number(c.valorTotal), c.status]).toEqual(["Aluguel da sala", 1000, "PAGO_TOTAL"]);
  });

  it("receita conciliada: só a descrição; desfeita a conciliação, o Editar volta a valer", async () => {
    expect(await json(await chamar("contas-receber/[id]", "PUT", { observacao: "ver contrato" }, { id: "cr1" }))).toMatchObject({ status: 409, json: { erro: MSG_CONCILIADO } });
    expect((await chamar("contas-receber/[id]", "PUT", { descricao: "PMOC de dezembro" }, { id: "cr1" })).status).toBe(200);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).descricao).toBe("PMOC de dezembro");
    await prisma.conciliacao.update({ where: { id: "k2" }, data: { desfeitaEm: new Date() } });
    expect((await chamar("contas-receber/[id]", "PUT", { observacao: "ver contrato" }, { id: "cr1" })).status).toBe(200);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).observacao).toBe("ver contrato");
  });

  it("Ver comprovante: o arquivo do pagamento, só da empresa de quem chama", async () => {
    const r = await chamar("financeiro/extrato/comprovante", "GET", undefined, {}, "?pagamento=pg1");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("%PDF-1.4 comprovante");
    como("e2");
    expect((await chamar("financeiro/extrato/comprovante", "GET", undefined, {}, "?pagamento=pg1")).status).toBe(404);
  });

  it("Clonar: os campos da conta para a Nova, só da empresa; nada é gravado", async () => {
    const { camposParaClonar } = await import("@/lib/financeiro/clonar-lancamento-server");
    const antes = await prisma.contaPagar.count();
    expect(await camposParaClonar("e1", "pagar", "cp1")).toMatchObject({ contraparteId: "f1", descricao: "Aluguel da sala", valor: 1000, vencimento: "2026-12-05", contaBancariaId: "inter" });
    expect(await camposParaClonar("e1", "receber", "cr1")).toMatchObject({ contraparteId: "c1", descricao: "PMOC de dezembro", valor: 800, vencimento: "2026-12-10" });
    expect(await camposParaClonar("e2", "pagar", "cp1")).toBeNull();
    expect(await prisma.contaPagar.count()).toBe(antes);
  });

  it("Clonar uma parcela: o lançamento inteiro, com o mesmo parcelamento, na receita e na despesa", async () => {
    const { camposParaClonar } = await import("@/lib/financeiro/clonar-lancamento-server");
    const base = { empresaId: "e1", clienteId: "c1" };
    await prisma.contaReceber.create({ data: { ...base, id: "rl", numero: "CR-9", descricao: "Troca do chiller", valor: 1000, status: "PARCELADO", parcelaTotal: 3, dataVencimento: dia("2026-12-01") } });
    await prisma.contaReceber.createMany({ data: [[334, "2026-12-10"], [333, "2027-01-20"], [333, "2027-02-10"]].map(([valor, v], i) => ({
      ...base, id: `rl${i + 1}`, numero: `CR-9/${i + 1}`, descricao: `Troca do chiller (${i + 1}/3)`, valor: valor as number, status: "A_RECEBER" as const, dataVencimento: dia(v as string), lancamentoId: "rl", parcelaNumero: i + 1, parcelaTotal: 3,
    })) });
    const receita = { descricao: "Troca do chiller", valor: 1000, vencimento: "2026-12-10",
      parcelas: [{ vencimento: "2026-12-10", valor: 334 }, { vencimento: "2027-01-20", valor: 333 }, { vencimento: "2027-02-10", valor: 333 }] };
    expect(await camposParaClonar("e1", "receber", "rl2")).toMatchObject(receita);
    expect(await camposParaClonar("e2", "receber", "rl2")).toBeNull();

    const desp = (n: number, valor: number, v: string) => ({ id: `pl${n}`, empresaId: "e1", numero: `CP-9/${n}`, fornecedorId: "f1", fornecedor: "Imobiliária Centro", descricao: "Compressor", valorTotal: valor, saldoRestante: valor, dataVencimento: dia(v), lancamentoId: "pl1", parcelaNumero: n, parcelaTotal: 2 });
    await prisma.contaPagar.create({ data: desp(1, 700.5, "2026-12-15") });
    await prisma.contaPagar.create({ data: desp(2, 299.5, "2027-01-15") });
    const cat = await prisma.categoriaFinanceira.create({ data: { empresaId: "e1", nome: "Peças do chiller", tipo: "DESPESA" } });
    const cat2 = await prisma.categoriaFinanceira.create({ data: { empresaId: "e1", nome: "Frete do chiller", tipo: "DESPESA" } });
    await prisma.contaPagarRateio.createMany({ data: [
      { empresaId: "e1", contaPagarId: "pl2", categoriaId: cat.id, valor: 239.6, percentual: 80, ordem: 0 }, { empresaId: "e1", contaPagarId: "pl2", categoriaId: cat2.id, valor: 59.9, percentual: 20, ordem: 1 },
    ] });
    const d = (await camposParaClonar("e1", "pagar", "pl2"))!;
    expect(d).toMatchObject({ contraparteId: "f1", descricao: "Compressor", valor: 1000, vencimento: "2026-12-15", parcelas: [{ vencimento: "2026-12-15", valor: 700.5 }, { vencimento: "2027-01-15", valor: 299.5 }] });
    // o rateio da parcela vai para o total, na mesma proporção
    expect(d.rateio!.map((l) => l.valor)).toEqual([800, 200]);
    // a conta avulsa continua sem parcelamento
    expect((await camposParaClonar("e1", "receber", "cr1"))!.parcelas).toBeUndefined();
  });

  it("Clonar a despesa sem vínculo: leva o fornecedor cadastrado com o mesmo CNPJ ou o mesmo nome; na dúvida, em branco", async () => {
    const { camposParaClonar } = await import("@/lib/financeiro/clonar-lancamento-server");
    await prisma.fornecedor.createMany({ data: [
      { id: "fx1", empresaId: "e1", nome: "Aluguéis do Norte", documento: "11.222.333/0001-81" },
      { id: "fx2", empresaId: "e1", nome: "Gases do Sul" }, { id: "fx3", empresaId: "e1", nome: "Gases do Sul" },
      { id: "fx4", empresaId: "e2", nome: "Só da outra" }, { id: "fx5", empresaId: "e1", nome: "Parado", ativo: false },
    ] });
    const conta = (id: string, fornecedor: string, fornecedorCnpj: string | null = null) => ({
      id, empresaId: "e1", numero: id, descricao: "Conta antiga", fornecedor, fornecedorCnpj, valorTotal: 10, saldoRestante: 10, dataVencimento: dia("2026-12-05"),
    });
    await prisma.contaPagar.createMany({ data: [
      conta("cx1", "Outro nome", "11222333000181"), conta("cx2", "aluguéis do norte "), conta("cx3", "Gases do Sul"),
      conta("cx4", "Só da outra"), conta("cx5", "Parado"),
    ] });
    const quem = async (id: string) => (await camposParaClonar("e1", "pagar", id))!.contraparteId;
    expect(await quem("cx1")).toBe("fx1");
    expect(await quem("cx2")).toBe("fx1");
    expect(await quem("cx3")).toBe("");
    expect(await quem("cx4")).toBe("");
    expect(await quem("cx5")).toBe("");
    await prisma.contaPagar.deleteMany({ where: { id: { startsWith: "cx" } } });
    await prisma.fornecedor.deleteMany({ where: { id: { startsWith: "fx" } } });
  });

  it("a linha do extrato marca o pagamento com comprovante", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31" }, dia("2026-12-11"));
    const linha = e.linhas.find((l: any) => l.id === "p-pg1");
    expect(linha).toMatchObject({ comprovante: true, conciliada: true });
  });
});
