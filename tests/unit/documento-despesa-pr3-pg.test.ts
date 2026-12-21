/**
 * FRIVO IA, FASE 2 (PR3) — com PostgreSQL real, pelas rotas de verdade:
 *  - a CATEGORIA SUGERIDA pelo histórico do fornecedor na empresa (POST /api/contas-pagar/ler-documento): a mais usada
 *    nas últimas contas dele; as parcelas de um lançamento contam uma vez; canceladas, categoria inativa, grupo ou de
 *    receita ficam de fora; no empate, a da conta mais recente; sem histórico, nada; outra empresa não entra;
 *  - o DOCUMENTO ANEXADO: o XML de uma NF-e válida é aceito como anexo da conta a pagar (application/xml, até 2 MB) e
 *    baixa sempre como download (nunca abre na tela, nem com ?inline=1); outro XML (HTML, SVG, XML qualquer) é recusado
 *    como antes, e nada é gravado; conta de outra empresa: 404.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/documento-despesa-pr3-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_doc_despesa_pr3_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const xml = (nome: string) => readFileSync(path.resolve(__dirname, "fixtures/nfe", nome));

async function ler(arquivo: Uint8Array | Buffer) {
  const { POST } = await import("@/app/api/contas-pagar/ler-documento/route");
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(arquivo)], "nota.xml"));
  const res = await POST(new NextRequest("http://localhost/api/contas-pagar/ler-documento", { method: "POST", body: fd }));
  return { status: res.status, json: await res.json() };
}
async function anexar(contaId: string, bytes: Uint8Array | Buffer, nome: string, tipo = "text/xml") {
  const { POST } = await import("@/app/api/contas-pagar/[id]/anexos/route");
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(bytes)], nome, { type: tipo }));
  const res = await POST(new NextRequest(`http://localhost/api/contas-pagar/${contaId}/anexos`, { method: "POST", body: fd }), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status, json: await res.json() };
}
async function baixar(contaId: string, anexoId: string, inline = false) {
  const { GET } = await import("@/app/api/contas-pagar/[id]/anexos/[anexoId]/route");
  return GET(new NextRequest(`http://localhost/api/contas-pagar/${contaId}/anexos/${anexoId}${inline ? "?inline=1" : ""}`), { params: Promise.resolve({ id: contaId, anexoId }) });
}

describe.skipIf(!URL_PG)("Ler documento, PR3: categoria pelo histórico e documento anexado (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /** Uma conta a pagar direto no banco, com a data de criação dada (a ordem do histórico) */
  const conta = (empresaId: string, fornecedorId: string, categoriaId: string | null, dia: number, extra: Record<string, unknown> = {}) =>
    prisma.contaPagar.create({ data: {
      empresaId, numero: `CP-${++n}`, fornecedor: "Fornecedor", fornecedorId, descricao: "Conta", valorTotal: 100, saldoRestante: 100,
      categoriaId, criadoEm: new Date(Date.UTC(2026, 0, dia)), ...extra,
    } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e1@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: ["e1", "e2"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `${e}@x.com`, senha: "x" })) });
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });
    await prisma.fornecedor.createMany({ data: [
      // A Refrigas (CNPJ da NF-e 4800) nas duas empresas; a Frigelar (NF-e 4521) só na e1, sem nenhuma conta
      { id: "f-refrigas-e1", empresaId: "e1", nome: "Refrigas Peças", documento: "33444555000162" },
      { id: "f-refrigas-e2", empresaId: "e2", nome: "Refrigas", documento: "33444555000162" },
      { id: "f-frigelar-e1", empresaId: "e1", nome: "Frigelar", documento: "11222333000181" },
      { id: "f-empate-e1", empresaId: "e1", nome: "Empate", documento: "99888777000100" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "c-pecas", empresaId: "e1", nome: "Peças", tipo: "DESPESA" },
      { id: "c-frete", empresaId: "e1", nome: "Frete", tipo: "DESPESA" },
      { id: "c-inativa", empresaId: "e1", nome: "Antiga", tipo: "DESPESA", ativo: false },
      { id: "c-receita", empresaId: "e1", nome: "Venda", tipo: "RECEITA" },
      { id: "c-servicos-e2", empresaId: "e2", nome: "Serviços (e2)", tipo: "DESPESA" },
    ] });

    // Refrigas na e1: Peças em 2 contas; Frete num lançamento de 3 parcelas (conta UMA vez) e em 2 canceladas (fora);
    // 3 com a categoria inativa e 3 com a de receita (fora: não dá para escolher na despesa)
    await conta("e1", "f-refrigas-e1", "c-pecas", 1);
    await conta("e1", "f-refrigas-e1", "c-pecas", 2);
    const l = await conta("e1", "f-refrigas-e1", "c-frete", 3);
    await prisma.contaPagar.update({ where: { id: l.id }, data: { lancamentoId: l.id } });
    await conta("e1", "f-refrigas-e1", "c-frete", 4, { lancamentoId: l.id });
    await conta("e1", "f-refrigas-e1", "c-frete", 5, { lancamentoId: l.id });
    await conta("e1", "f-refrigas-e1", "c-frete", 6, { status: "CANCELADO" });
    await conta("e1", "f-refrigas-e1", "c-frete", 7, { status: "CANCELADO" });
    for (const d of [8, 9, 10]) await conta("e1", "f-refrigas-e1", "c-inativa", d);
    for (const d of [11, 12, 13]) await conta("e1", "f-refrigas-e1", "c-receita", d);
    await conta("e1", "f-refrigas-e1", null, 14); // sem categoria (rateio antigo): fora
    // Refrigas na e2: a categoria dela
    await conta("e2", "f-refrigas-e2", "c-servicos-e2", 1);
    // Empate: uma de cada; a mais recente (Frete) vence
    await conta("e1", "f-empate-e1", "c-pecas", 1);
    await conta("e1", "f-empate-e1", "c-frete", 2);
  }, 180_000);

  afterEach(() => definirArmazenamento(undefined));
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("a mais usada nas últimas contas do fornecedor: parcelas contam uma vez; canceladas, inativa e de receita ficam de fora", async () => {
    como("e1");
    const r = await ler(xml("nfe-4800-refrigas.xml"));
    expect(r.status).toBe(200);
    expect(r.json.fornecedor).toMatchObject({ id: "f-refrigas-e1" });
    // Lançamentos válidos: 2 Peças + 1 Frete (3 parcelas) + 3 inativa + 3 receita = 9 (a sem categoria e as canceladas, fora)
    expect(r.json.categoria).toEqual({ id: "c-pecas", nome: "Peças", vezes: 2, de: 9 });
    // Ler não grava nada
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(16);
  });

  it("isolamento: a mesma NF-e lida na outra empresa usa só o histórico dela", async () => {
    como("e2");
    const r = await ler(xml("nfe-4800-refrigas.xml"));
    expect(r.json.fornecedor).toMatchObject({ id: "f-refrigas-e2" });
    expect(r.json.categoria).toEqual({ id: "c-servicos-e2", nome: "Serviços (e2)", vezes: 1, de: 1 });
  });

  it("fornecedor cadastrado sem nenhuma conta, ou não cadastrado: sem sugestão", async () => {
    como("e1");
    const r = await ler(xml("nfe-4521-frigelar.xml"));
    expect(r.json.fornecedor).toMatchObject({ id: "f-frigelar-e1" });
    expect(r.json.categoria).toBeNull();
    como("e2");
    const r2 = await ler(xml("nfe-4521-frigelar.xml"));
    expect(r2.json.fornecedor).toBeNull();
    expect(r2.json.categoria).toBeNull();
  });

  it("empate: fica a categoria da conta mais recente", async () => {
    const { categoriaDoHistorico } = await import("@/lib/financeiro/documento-despesa-server");
    expect(await categoriaDoHistorico("e1", "f-empate-e1")).toEqual({ id: "c-frete", nome: "Frete", vezes: 1, de: 2 });
    // O fornecedor de outra empresa não tem histórico aqui
    expect(await categoriaDoHistorico("e1", "f-refrigas-e2")).toBeNull();
  });

  describe("o XML da NF-e anexado na conta a pagar", () => {
    let contaE1 = "";
    let contaE2 = "";
    beforeAll(async () => {
      contaE1 = (await conta("e1", "f-refrigas-e1", "c-pecas", 20)).id;
      contaE2 = (await conta("e2", "f-refrigas-e2", "c-servicos-e2", 20)).id;
    });

    it("aceito como application/xml, no armazenamento da empresa; baixa sempre como download, com os mesmos bytes", async () => {
      const mem = armazenamentoEmMemoria(); definirArmazenamento(mem);
      como("e1");
      const bytes = xml("nfe-4800-refrigas.xml");
      const r = await anexar(contaE1, bytes, "nfe-4800.xml");
      expect(r.status).toBe(201);
      expect(r.json[0]).toMatchObject({ nome: "nfe-4800.xml", tipo: "application/xml", tamanho: bytes.length, contaId: contaE1 });
      const linha = await prisma.contaPagarAnexo.findUnique({ where: { id: r.json[0].id } });
      expect(linha.chaveArquivo).toMatch(/^e1\/conta-pagar-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.xml$/);
      expect(linha.sha256).toBe(sha256Hex(new Uint8Array(bytes)));
      expect(linha.criadoPorId).toBe("u-e1");

      for (const inline of [false, true]) {
        const res = await baixar(contaE1, r.json[0].id, inline);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-disposition")).toMatch(/^attachment;/);
        expect(res.headers.get("content-type")).toBe("application/octet-stream");
        expect(res.headers.get("x-content-type-options")).toBe("nosniff");
        expect(res.headers.get("content-security-policy")).toContain("sandbox");
        expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
      }
    });

    it("o nome sem .xml ganha a extensão", async () => {
      como("e1");
      const r = await anexar(contaE1, xml("nfe-4855-refrigas.xml"), "nota da refrigas");
      expect(r.status).toBe(201);
      expect(r.json[0].nome).toBe("nota da refrigas.xml");
    });

    it("outro XML (HTML, SVG, XML que não é NF-e) é recusado como antes, com o nome, e nada é gravado", async () => {
      como("e1");
      const antes = await prisma.contaPagarAnexo.count();
      for (const [conteudo, nome] of [
        ["<html><body><script>alert(1)</script></body></html>", "nota.xml"],
        ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "nota.svg"],
        ['<?xml version="1.0"?><pedido><numero>1</numero></pedido>', "pedido.xml"],
      ]) {
        const r = await anexar(contaE1, Buffer.from(conteudo), nome);
        expect(r.status).toBe(400);
        expect(r.json.campos.anexos).toContain(nome);
      }
      expect(await prisma.contaPagarAnexo.count()).toBe(antes);
    });

    it("conta de outra empresa: 404, nada gravado", async () => {
      como("e1");
      const antes = await prisma.contaPagarAnexo.count();
      const r = await anexar(contaE2, xml("nfe-4800-refrigas.xml"), "nfe-4800.xml");
      expect(r.status).toBe(404);
      expect(await prisma.contaPagarAnexo.count()).toBe(antes);
    });
  });
});
