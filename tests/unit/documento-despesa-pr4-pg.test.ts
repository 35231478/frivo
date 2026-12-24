/**
 * FRIVO IA, FASE 2 (PR4) — com PostgreSQL real, pela rota de verdade (POST /api/contas-pagar/ler-documento): o AVISO
 * DE DUPLICIDADE antes de salvar. Na empresa da sessão, fora as canceladas: a mesma chave da NF-e (as parcelas de um
 * lançamento contam uma vez), o mesmo boleto (linha digitável ou código de barras) ou o mesmo fornecedor + valor +
 * vencimento (o total, ou a 1ª parcela). A NF-e que já está em Notas fiscais de compra também avisa. Outra empresa nunca
 * entra (isolamento) e ler não grava nada.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/documento-despesa-pr4-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { lerBoleto } from "@/lib/financeiro/boleto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_doc_despesa_pr4_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const xml = (nome: string) => readFileSync(path.resolve(__dirname, "fixtures/nfe", nome));

/** Chaves das NF-e de exemplo (fixtures, sem dado real) */
const CHAVE_4521 = "35261011222333000181550010000045211000045217";
const CHAVE_4855 = "35261133444555000162550010000048551000339850";
/** Boleto de exemplo: R$ 214,03, vence 10/05/2022 */
const BOLETO = "10492006506100010004200997263900989810000021403";

async function lerXml(arquivo: Buffer) {
  const { POST } = await import("@/app/api/contas-pagar/ler-documento/route");
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(arquivo)], "nota.xml"));
  const res = await POST(new NextRequest("http://localhost/api/contas-pagar/ler-documento", { method: "POST", body: fd }));
  return { status: res.status, json: await res.json() };
}
async function lerTexto(texto: string) {
  const { POST } = await import("@/app/api/contas-pagar/ler-documento/route");
  const fd = new FormData();
  fd.append("texto", texto);
  const res = await POST(new NextRequest("http://localhost/api/contas-pagar/ler-documento", { method: "POST", body: fd }));
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("Ler documento, PR4: aviso de duplicidade (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const conta = (empresaId: string, extra: Record<string, unknown> = {}) =>
    prisma.contaPagar.create({ data: {
      empresaId, numero: `CP-${++n}`, fornecedor: "Fornecedor", descricao: `Conta ${n}`, valorTotal: 100, saldoRestante: 100, ...extra,
    } });
  const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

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
      { id: "e2", nome: "Frio Norte", cnpj: "12.345.678/0002-71", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: ["e1", "e2"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `${e}@x.com`, senha: "x" })) });
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f-frigelar-e1", empresaId: "e1", nome: "Frigelar", documento: "11222333000181" },
      { id: "f-refrigas-e1", empresaId: "e1", nome: "Refrigas", documento: "33444555000162" },
      { id: "f-outro-e1", empresaId: "e1", nome: "Outro", documento: "99888777000100" },
      { id: "f-refrigas-e2", empresaId: "e2", nome: "Refrigas (e2)", documento: "33444555000162" },
    ] });

    // NF-e 4521 já lançada na e1 em 3 parcelas (contam UMA vez: o aviso aponta a 1ª); uma cópia CANCELADA não conta
    const p1 = await conta("e1", { fornecedorId: "f-frigelar-e1", chaveNfe: CHAVE_4521, descricao: "NF-e 4521 · Frigelar", valorTotal: 583.1, dataVencimento: dia("2026-11-14") });
    await prisma.contaPagar.update({ where: { id: p1.id }, data: { lancamentoId: p1.id } });
    await conta("e1", { fornecedorId: "f-frigelar-e1", chaveNfe: CHAVE_4521, lancamentoId: p1.id, valorTotal: 583.1, dataVencimento: dia("2026-12-14") });
    await conta("e1", { fornecedorId: "f-frigelar-e1", chaveNfe: CHAVE_4521, lancamentoId: p1.id, valorTotal: 583.1, dataVencimento: dia("2027-01-13") });
    await conta("e1", { fornecedorId: "f-frigelar-e1", chaveNfe: CHAVE_4521, status: "CANCELADO", valorTotal: 1749.3 });

    // O boleto de exemplo já lançado na e1 (gravado como a Nova despesa grava: normalizado pelo lerBoleto)
    const b = lerBoleto(BOLETO);
    if (!b.ok) throw new Error("boleto de exemplo inválido");
    await conta("e1", { descricao: "Boleto energia", linhaDigitavel: b.boleto.linhaDigitavel, codigoBarrasBoleto: b.boleto.codigoBarras, valorTotal: 214.03, dataVencimento: dia("2022-05-10") });

    // NF-e 4800 da Refrigas (R$ 1.453,00, vence 05/12/2026): na e1, uma conta digitada à mão, sem chave, com o mesmo
    // fornecedor, valor e vencimento; e as quase iguais que NÃO são (outro valor, outro dia, outro fornecedor, cancelada)
    await conta("e1", { fornecedorId: "f-refrigas-e1", descricao: "Gás R-410A", valorTotal: 1453, dataVencimento: dia("2026-12-05") });
    await conta("e1", { fornecedorId: "f-refrigas-e1", valorTotal: 1453.01, dataVencimento: dia("2026-12-05") });
    await conta("e1", { fornecedorId: "f-refrigas-e1", valorTotal: 1453, dataVencimento: dia("2026-12-06") });
    await conta("e1", { fornecedorId: "f-outro-e1", valorTotal: 1453, dataVencimento: dia("2026-12-05") });
    await conta("e1", { fornecedorId: "f-refrigas-e1", valorTotal: 1453, dataVencimento: dia("2026-12-05"), status: "CANCELADO" });

    // NF-e 4855 em Notas fiscais de compra da e1 (ainda sem conta)
    await prisma.notaCompra.create({ data: {
      id: "nota-4855", empresaId: "e1", fornecedorId: "f-refrigas-e1", chaveAcesso: CHAVE_4855, numero: "4855", serie: "1",
      dataEmissao: dia("2026-11-20"), valorTotal: 2856, xml: "<nfe/>", emitenteNome: "REFRIGAS", emitenteCnpj: "33444555000162",
    } });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("mesma chave da NF-e: avisa com a conta do lançamento (as parcelas contam uma vez; a cancelada fica de fora)", async () => {
    como("e1");
    const r = await lerXml(xml("nfe-4521-frigelar.xml"));
    expect(r.status).toBe(200);
    expect(r.json.duplicadas).toHaveLength(1);
    expect(r.json.duplicadas[0]).toMatchObject({ tipo: "conta", motivo: "chave", descricao: "NF-e 4521 · Frigelar", valor: 583.1, vencimento: "2026-11-14" });
    const p1 = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", chaveNfe: CHAVE_4521, lancamentoId: { not: null } }, orderBy: { criadoEm: "asc" } });
    expect(r.json.duplicadas[0].id).toBe(p1.lancamentoId);
  });

  it("mesmo boleto: avisa pela linha digitável (com ou sem os pontos)", async () => {
    como("e1");
    const r = await lerTexto("10492.00650 61000.100042 00997.263900 9 89810000021403");
    expect(r.status).toBe(200);
    expect(r.json.duplicadas).toEqual([expect.objectContaining({ tipo: "conta", motivo: "boleto", descricao: "Boleto energia", valor: 214.03 })]);
  });

  it("mesmo fornecedor + valor + vencimento: só a igual (outro valor, outro dia, outro fornecedor e a cancelada, não)", async () => {
    como("e1");
    const r = await lerXml(xml("nfe-4800-refrigas.xml"));
    expect(r.status).toBe(200);
    expect(r.json.fornecedor).toMatchObject({ id: "f-refrigas-e1" });
    expect(r.json.duplicadas).toEqual([expect.objectContaining({ tipo: "conta", motivo: "valor", descricao: "Gás R-410A", valor: 1453, vencimento: "2026-12-05" })]);
  });

  it("NF-e que já está em Notas fiscais de compra: avisa com a nota", async () => {
    como("e1");
    const r = await lerXml(xml("nfe-4855-refrigas.xml"));
    expect(r.status).toBe(200);
    expect(r.json.duplicadas).toEqual([{ tipo: "nota", id: "nota-4855", numero: "4855", descricao: "REFRIGAS", vencimento: null, valor: 2856, motivo: "chave" }]);
  });

  it("isolamento: na outra empresa, as contas e as notas da e1 não aparecem", async () => {
    como("e2");
    for (const r of [
      await lerXml(xml("nfe-4521-frigelar.xml")),
      await lerXml(xml("nfe-4800-refrigas.xml")),
      await lerXml(xml("nfe-4855-refrigas.xml")),
      await lerTexto(BOLETO),
    ]) {
      expect(r.status).toBe(200);
      expect(r.json.duplicadas).toEqual([]);
    }
  });

  it("isolamento: a conta da e2 avisa só na e2", async () => {
    await conta("e2", { fornecedorId: "f-refrigas-e2", descricao: "Gás (e2)", valorTotal: 1453, dataVencimento: dia("2026-12-05") });
    como("e2");
    const r2 = await lerXml(xml("nfe-4800-refrigas.xml"));
    expect(r2.json.duplicadas).toEqual([expect.objectContaining({ motivo: "valor", descricao: "Gás (e2)" })]);
    como("e1");
    const r1 = await lerXml(xml("nfe-4800-refrigas.xml"));
    expect(r1.json.duplicadas.map((d: any) => d.descricao)).toEqual(["Gás R-410A"]);
  });

  it("documento sem conta parecida: nenhum aviso; e ler nunca grava nada", async () => {
    const antes = await prisma.contaPagar.count();
    como("e2");
    const r = await lerTexto(BOLETO);
    expect(r.json.duplicadas).toEqual([]);
    como("e1");
    await lerXml(xml("nfe-4521-frigelar.xml"));
    expect(await prisma.contaPagar.count()).toBe(antes);
    expect(await prisma.notaCompra.count()).toBe(1);
  });
});
