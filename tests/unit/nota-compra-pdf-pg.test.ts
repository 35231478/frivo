/**
 * Importar a nota de compra pelo PDF (DANFE): a chave lida do texto decide. A já importada abre; a que chegou da SEFAZ com o
 * XML entra por ele; sem o XML, a compra é digitada com o fornecedor, a data e o número. O PDF do teste é o DANFE que o
 * próprio sistema gera, lido de volta.   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/nota-compra-pdf-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveNoTexto, emissaoNoTexto, hrefDigitarNota } from "@/lib/compras/nota-pdf";
import { lerNfe } from "@/lib/compras/nfe";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nota_pdf_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const XML = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");
const NFE = lerNfe(XML);
const CHAVE = NFE.chave;

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe("a chave no texto do PDF", () => {
  const blocos = CHAVE.replace(/(\d{4})(?=\d)/g, "$1 ");
  it("junta, em blocos ou com número colado; dígito errado e outro modelo não servem", () => {
    expect(chaveNoTexto(`CHAVE DE ACESSO\n${blocos}\nPROTOCOLO`)).toBe(CHAVE);
    expect(chaveNoTexto(`x ${CHAVE} y`)).toBe(CHAVE);
    expect(chaveNoTexto(`1 ${blocos} 35`)).toBe(CHAVE);
    expect(chaveNoTexto(CHAVE.slice(0, 43) + ((Number(CHAVE[43]) + 1) % 10))).toBeNull();
    expect(chaveNoTexto("sem chave 123")).toBeNull();
  });
  it("a emissão é a do mês da chave; sem ela, a pessoa informa", () => {
    const mes = `${CHAVE.slice(4, 6)}/20${CHAVE.slice(2, 4)}`, iso = `20${CHAVE.slice(2, 4)}-${CHAVE.slice(4, 6)}`;
    expect(emissaoNoTexto(`Vencimento 05/01/2031 Emissão 15/${mes} Saída 16/${mes}`, CHAVE)).toBe(`${iso}-15`);
    expect(emissaoNoTexto("Vencimento 05/01/2031", CHAVE)).toBeNull();
    expect(hrefDigitarNota({ fornecedorId: "f1", numero: "4521", serie: "1", emissao: null })).toBe("/compras/pedidos/novo?movimento=COMPRA&fornecedorId=f1&referencia=NF+4521%2F1");
  });
});

describe.skipIf(!URL_PG)("importar pelo PDF (PostgreSQL real)", () => {
  let prisma: any, pdf: Uint8Array;
  const enviar = async (bytes: Uint8Array | string, empresaId = "e1") => {
    sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais() } };
    const { POST } = await import("@/app/api/compras/notas/route");
    const fd = new FormData(); fd.append("pdf", new File([bytes as BlobPart], "danfe.pdf", { type: "application/pdf" }));
    const r = await POST(new NextRequest("http://localhost/api/compras/notas", { method: "POST", body: fd }));
    return { status: r.status, json: await r.json() };
  };
  const recebida = (x: Record<string, unknown>) => prisma.notaRecebida.create({ data: {
    empresaId: "e1", tipo: "NFE", chave: CHAVE, numero: "4521", serie: "1", emitenteNome: "FRIGELAR", emitenteCnpj: CHAVE.slice(6, 20), dataEmissao: new Date("2026-10-15T12:00:00Z"), valor: 1749.3, ambiente: "PRODUCAO", ...x,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" }] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Frigelar Distribuidora", documento: CHAVE.slice(6, 20) } });
    const { lerDanfe } = await import("@/lib/compras/danfe");
    const { gerarDanfePdf } = await import("@/lib/compras/danfe-pdf");
    pdf = new Uint8Array(await gerarDanfePdf(lerDanfe(XML)!, "24/12/2026"));
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem o XML: diz de quem é e leva para a compra digitada, nada é gravado", async () => {
    const r = await enviar(pdf);
    expect(r.status, JSON.stringify(r.json)).toBe(422);
    expect(r.json.erro).toBe("NF 4521/1 de Frigelar Distribuidora: o PDF não traz os itens para o lançamento. Envie o XML ou digite a compra.");
    expect(r.json.digitar).toContain("fornecedorId=f1");
    expect(r.json.digitar).toContain("referencia=NF+4521%2F1");
    expect(r.json.digitar).toMatch(/data=2026-10-\d\d/);
    // Outra empresa não vê o fornecedor desta
    const outra = await enviar(pdf, "e2");
    expect(outra.json.erro).toContain("de CNPJ ");
    expect(outra.json.digitar).not.toContain("fornecedorId");
    expect(await prisma.notaCompra.count()).toBe(0);
  });
  it("arquivo que não é PDF ou não tem a chave: diz o que fazer", async () => {
    expect((await enviar("isto não é um pdf")).json.erro).toBe("O PDF não abre. Envie o XML da nota.");
  });
  it("chegou da SEFAZ: só com o resumo, pede a ciência; com o XML, importa por ele; de novo, abre a que existe", async () => {
    const n = await recebida({ xmlCompleto: false });
    expect((await enviar(pdf)).json.erro).toContain("só com o resumo. Registre a ciência da operação");
    await prisma.notaRecebida.update({ where: { id: n.id }, data: { xml: XML, xmlCompleto: true } });
    const ok = await enviar(pdf);
    expect(ok.status, JSON.stringify(ok.json)).toBe(201);
    expect(ok.json.totalItens).toBe(3);
    expect((await prisma.notaRecebida.findUnique({ where: { id: n.id } })).notaCompraId).toBe(ok.json.nota.id);
    const denovo = await enviar(pdf);
    expect([denovo.status, denovo.json.notaId]).toEqual([409, ok.json.nota.id]);
    expect(await prisma.notaCompra.count()).toBe(1);
  });
});
