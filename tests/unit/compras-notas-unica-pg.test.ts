/**
 * Notas fiscais de compra numa lista só, como no Conta Azul (linhas 660 a 664), num PostgreSQL real:
 *  - NF-e = as notas de compra + as recebidas sem compra, sem repetir nenhuma, na ordem da emissão e página a página;
 *    NFS-e na outra aba; sem o fiscal, só as notas de compra; nunca as da outra empresa;
 *  - a situação de cada aba, "Sem lançar", o nome antigo do filtro e o aviso das que ficaram para trás do mês aberto;
 *  - Gerar compra com a categoria e o Gerar financeiro: desligado, lançar dá entrada no estoque e não cria conta a pagar.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/compras-notas-unica-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_notas_unica_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const K4800 = "35261133444555000162550010000048001000336004";
const XML_4800 = readFileSync(path.join(__dirname, "fixtures/nfe/nfe-4800-refrigas.xml"), "utf8");
const AGORA = new Date("2026-12-21T15:00:00Z");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (p: Record<string, string[]>, empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, empresaNome: "x", role: "OPERADOR", permissoes: montarPermissoes(p as never) } };
};

describe.skipIf(!URL_PG)("Notas fiscais de compra: uma lista só (PostgreSQL real)", () => {
  let prisma: any;
  let lib: typeof import("@/lib/compras/notas-lista-server");
  let seq = 0;
  const chave = () => `NFE${String(++seq).padStart(41, "0")}`;
  const compra = (id: string, dia: string, o: Record<string, unknown> = {}) => prisma.notaCompra.create({ data: {
    id, empresaId: "e1", fornecedorId: "f1", chaveAcesso: chave(), numero: id, serie: "1", dataEmissao: new Date(`${dia}T12:00:00Z`),
    valorTotal: 100, xml: "<nfeProc/>", emitenteNome: "Polo Norte", emitenteCnpj: "11222333000181", ...o,
  } });
  const recebida = (id: string, dia: string, o: Record<string, unknown> = {}) => prisma.notaRecebida.create({ data: {
    id, empresaId: "e1", tipo: "NFE", chave: chave(), ambiente: "HOMOLOGACAO", emitenteCnpj: "33444555000162", emitenteNome: "Refrigas", numero: id, serie: "1",
    dataEmissao: new Date(`${dia}T12:00:00Z`), valor: 50, xml: null, xmlCompleto: false, ...o,
  } });
  const lista = (sp: Record<string, string> = {}, comRecebidas = true, empresaId = "e1") => lib.carregarListaNotas(empresaId, sp, { comRecebidas, agora: AGORA });
  const ids = async (sp: Record<string, string> = {}, comRecebidas = true) => (await lista(sp, comRecebidas)).linhas.map((l) => l.id);
  async function chamar(rota: string, metodo: string, id: string, corpo?: unknown) {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const req = new NextRequest("http://localhost/api/x", { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lib = await import("@/lib/compras/notas-lista-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: "12345678000190", email: "a@x.com" }, { id: "e2", nome: "Outra Ltda", cnpj: "98765432000110", email: "b@x.com" },
    ] });
    await prisma.usuario.createMany({ data: ["e1", "e2"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x" })) });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Polo Norte", documento: "11222333000181" }, { id: "f2", empresaId: "e2", nome: "Outro", documento: "11222333000181" }] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cat-nota", empresaId: "e1", nome: "Nota de compra", tipo: "DESPESA" }, { id: "cat-pecas", empresaId: "e1", nome: "Peças", tipo: "DESPESA" }, { id: "cat-e2", empresaId: "e2", nome: "Peças", tipo: "DESPESA" },
    ] });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "NOTA_COMPRA", categoriaId: "cat-nota" } });
    await prisma.contaPagar.create({ data: { id: "cp1", empresaId: "e1", numero: "CP-1", fornecedor: "Refrigas", descricao: "Gás", valorTotal: 50, saldoRestante: 50, status: "PENDENTE", dataVencimento: AGORA } });

    await compra("c18", "2026-12-18"); await compra("c10", "2026-12-10", { status: "LANCADA", lancadaEm: AGORA }); await compra("c05", "2026-12-05", { status: "CONCILIADA" });
    await compra("cNov", "2026-11-12"); await compra("cOut", "2026-10-02", { status: "LANCADA", lancadaEm: AGORA });
    await compra("cE2", "2026-12-15", { empresaId: "e2", fornecedorId: "f2" });
    await recebida("r20", "2026-12-20"); await recebida("r12", "2026-12-12", { situacao: "VINCULADA", contaPagarId: "cp1" });
    await recebida("r08", "2026-12-08", { situacaoFiscal: "CANCELADA" }); await recebida("rNov", "2026-11-20");
    // A recebida que já virou a compra c18: aparece uma vez, pela compra
    await recebida("r18", "2026-12-18", { situacao: "IMPORTADA", notaCompraId: "c18", manifestacao: "CIENCIA", manifestacaoSituacao: "REGISTRADA" });
    await recebida("rE2", "2026-12-15", { empresaId: "e2" });
    await recebida("s14", "2026-12-14", { tipo: "NFSE", emitenteNome: "Oficina" }); await recebida("s02", "2026-11-02", { tipo: "NFSE", emitenteNome: "Oficina" });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("abre no mês atual, com as duas origens juntas pela emissão, sem repetir e sem a outra empresa", async () => {
    const r = await lista();
    expect(r.linhas.map((l) => l.id)).toEqual(["r20", "c18", "r12", "c10", "r08", "c05"]);
    expect([r.tipo, r.total, r.porTipo, r.periodo.tipo]).toEqual(["NFE", 6, { NFE: 6, NFSE: 1 }, "mes"]);
    // A compra traz a nota recebida dela (a manifestação); a importada à mão, não
    const de = (id: string) => r.linhas.find((l) => l.id === id)!;
    expect([de("c18").recebida?.id, de("c18").recebida?.manifestacao?.atual, de("c05").recebida]).toEqual(["r18", "CIENCIA", null]);
    // cNov (importada) e rNov (a informar) ficaram para trás; a lançada de outubro, não
    expect(r.pendentesAntes).toBe(2);
    expect((await lista({}, true, "e2")).linhas.map((l) => l.id).sort()).toEqual(["cE2", "rE2"]);
  });

  it("página a página: a mesma ordem, sem pular nem repetir", async () => {
    const p1 = await ids({ periodo: "todos", por: "25" });
    expect(p1).toEqual(["r20", "c18", "r12", "c10", "r08", "c05", "rNov", "cNov", "cOut"]);
    for (let i = 0; i < 30; i++) await compra(`z${String(i).padStart(2, "0")}`, "2025-03-10");
    const a = await ids({ periodo: "todos", por: "25" }), b = await ids({ periodo: "todos", por: "25", pagina: "2" });
    expect([a.length, b.length, new Set([...a, ...b]).size]).toEqual([25, 14, 39]);
    await prisma.notaCompra.deleteMany({ where: { id: { startsWith: "z" } } });
  });

  it("a aba NFS-e, e a lista sem o fiscal (só as notas de compra)", async () => {
    const s = await lista({ tipo: "nfse" });
    expect([s.linhas.map((l) => l.id), s.porTipo, s.pendentesAntes]).toEqual([["s14"], { NFE: 6, NFSE: 1 }, 1]);
    const so = await lista({ tipo: "nfse" }, false);
    expect([so.tipo, so.linhas.map((l) => l.id), so.pendentesAntes]).toEqual(["NFE", ["c18", "c10", "c05"], 1]);
  });

  it("situação por aba, Sem lançar, o nome antigo do filtro, a busca e o período pela entrada", async () => {
    expect(await ids({ situacao: "A_INFORMAR" })).toEqual(["r20", "r08"]);
    expect(await ids({ situacao: "VINCULADA" })).toEqual(["r12"]);
    expect(await ids({ situacao: "IMPORTADA" })).toEqual(["c18"]);
    expect(await ids({ status: "LANCADA" })).toEqual(["c10"]);
    expect(await ids({ situacao: "PENDENTES", periodo: "todos" })).toEqual(["r20", "c18", "c05", "rNov", "cNov"]);
    expect(await ids({ situacao: "LANCADA", tipo: "nfse" })).toEqual(["s14"]); // não é situação da NFS-e: sem filtro
    expect(await ids({ q: "refrigas" })).toEqual(["r20", "r12", "r08"]);
    expect(await ids({ data: "entrada" })).toEqual(["c10", "cOut"]);
  });

  it("Gerar compra com a categoria e sem gerar financeiro: lançar dá entrada no estoque e não cria conta a pagar", async () => {
    const n = await recebida("r4800", "2026-12-19", { chave: K4800, numero: "4800", xml: XML_4800, xmlCompleto: true });
    const rota = "fiscal/recebidas/[id]/compra";
    logar({ estoque: ["visualizar", "gerenciar"], financeiro: ["visualizar"] });
    expect(await chamar(rota, "GET", n.id)).toEqual({ status: 200, json: { categoriaId: "cat-nota" } });
    expect((await chamar(rota, "POST", n.id, { categoriaId: "cat-pecas", gerarFinanceiro: false })).status).toBe(403);
    logar({ estoque: ["visualizar", "gerenciar"] }, "e2");
    expect((await chamar(rota, "GET", n.id)).status).toBe(404);
    logar({ estoque: ["visualizar", "gerenciar"], financeiro: ["visualizar", "fluxoCaixa"] });
    // Categoria da outra empresa: recusa antes de importar
    expect((await chamar(rota, "POST", n.id, { categoriaId: "cat-e2" })).status).toBe(400);
    expect(await prisma.notaCompra.count({ where: { chaveAcesso: K4800 } })).toBe(0);

    const r = await chamar(rota, "POST", n.id, { categoriaId: "cat-pecas", gerarFinanceiro: false });
    expect(r).toMatchObject({ status: 201, json: { nova: true, pronta: false } });
    const nota = await prisma.notaCompra.findUnique({ where: { id: r.json.notaCompraId }, include: { itens: true } });
    expect(nota).toMatchObject({ categoriaId: "cat-pecas", gerarFinanceiro: false });
    const contas = () => prisma.contaPagar.count({ where: { empresaId: "e1" } });
    const antes = await contas();
    const itens = nota.itens.map((i: any) => ({ itemId: i.id, novo: { nome: i.descricaoFornecedor.slice(0, 60), unidade: i.unidade } }));
    const l = await chamar("compras/notas/[id]/lancar", "POST", nota.id, { itens });
    expect([l.status, l.json.contas]).toEqual([201, []]);
    expect(await contas()).toBe(antes);
    expect(await prisma.movimentacaoEstoque.count({ where: { empresaId: "e1", refId: nota.id, tipo: "ENTRADA" } })).toBe(nota.itens.length);
  });

  it("a nota do mesmo fornecedor com os itens conhecidos já sai pronta, e lançar com o financeiro ligado cria as contas", async () => {
    const { dvChave } = await import("@/lib/compras/nfe");
    const base = `3526113344455500016255001000005001100005001`.slice(0, 43);
    const k = base + dvChave(base);
    const n = await recebida("r5001", "2026-12-19", { chave: k, numero: "5001", xml: XML_4800.replaceAll(K4800, k), xmlCompleto: true });
    const r = await chamar("fiscal/recebidas/[id]/compra", "POST", n.id, { categoriaId: "cat-pecas", gerarFinanceiro: true });
    expect(r).toMatchObject({ status: 201, json: { nova: true, pronta: true } });
    const l = await chamar("compras/notas/[id]/lancar", "POST", r.json.notaCompraId, {});
    expect(l.status).toBe(201);
    expect(l.json.contas.length).toBeGreaterThan(0);
    expect(await prisma.contaPagar.count({ where: { notaCompraId: r.json.notaCompraId, categoriaId: "cat-pecas" } })).toBe(l.json.contas.length);
  });
});
