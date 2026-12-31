/**
 * Anexos da despesa (Contas a pagar, P5; docs/contas-pagar/p5-anexo.md) com o Prisma real num PostgreSQL real, pelas
 * rotas de verdade, e o armazenamento EM MEMÓRIA (lib/arquivos/memoria.ts). O mesmo desenho dos anexos da receita:
 *  - enviar: o PDF vai ao armazenamento (conteúdo vazio, chave "conta-pagar-anexo" da empresa, sha256 conferido);
 *    sem armazenamento, fica no banco e pendente;
 *  - listar e baixar: os mesmos bytes; apagar: a linha sai;
 *  - outra empresa: 404 em todas e nada muda;
 *  - tipo não aceito e tamanho acima do limite: 400 no campo "anexos", com o nome do arquivo, e nada gravado;
 *  - parcelado: o anexo do lançamento aparece no detalhe da parcela, marcado como do lançamento.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/anexos-conta-pagar-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { HTML, PDF, PNG } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_anexos_cp_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

type Arq = { bytes: Uint8Array; nome: string; tipo: string };
const ARQ_PDF: Arq = { bytes: PDF, nome: "nota-8871.pdf", tipo: "application/pdf" };
const ARQ_PNG: Arq = { bytes: PNG, nome: "comprovante.png", tipo: "image/png" };

async function rotaLista(metodo: "GET" | "POST", contaId: string, arquivos: Arq[] = []) {
  const mod = await import("@/app/api/contas-pagar/[id]/anexos/route");
  let body: FormData | undefined;
  if (metodo === "POST") {
    body = new FormData();
    for (const a of arquivos) body.append("arquivo", new File([new Uint8Array(a.bytes)], a.nome, { type: a.tipo }));
  }
  const res = await (mod as any)[metodo](new NextRequest(`http://localhost/api/contas-pagar/${contaId}/anexos`, { method: metodo, body }), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status as number, json: await res.json() };
}
async function rotaItem(metodo: "GET" | "DELETE", contaId: string, anexoId: string) {
  const mod = await import("@/app/api/contas-pagar/[id]/anexos/[anexoId]/route");
  return (mod as any)[metodo](new NextRequest(`http://localhost/api/contas-pagar/${contaId}/anexos/${anexoId}`, { method: metodo }), { params: Promise.resolve({ id: contaId, anexoId }) }) as Promise<Response>;
}
async function novaDespesa(corpo: Record<string, unknown> = {}) {
  const mod = await import("@/app/api/contas-pagar/route");
  const req = new NextRequest("http://localhost/api/contas-pagar", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ descricao: "Peças do chiller", valorTotal: 900, dataVencimento: "2027-06-10", ...corpo }),
  });
  const res = await (mod as any).POST(req);
  return { status: res.status as number, json: await res.json() };
}

describe.skipIf(!URL_PG)("Anexos da conta a pagar (PostgreSQL real)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  const ligar = () => { mem = armazenamentoEmMemoria(); definirArmazenamento(mem); return mem; };
  let cp1 = "";
  let cpOutra = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    logar("e2", "u2");
    cpOutra = (await novaDespesa()).json.id;
    logar();
    cp1 = (await novaDespesa()).json.id;
  }, 180_000);

  afterEach(() => { definirArmazenamento(undefined); logar(); });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let aPdf = "";

  it("enviar: o PDF vai ao armazenamento (conteúdo vazio, chave da empresa, sha256 conferido); listar e baixar dão os mesmos bytes", async () => {
    const m = ligar();
    const r = await rotaLista("POST", cp1, [ARQ_PDF]);
    expect(r.status).toBe(201);
    expect(r.json).toHaveLength(1);
    expect(r.json[0]).toMatchObject({ nome: "nota-8871.pdf", tipo: "application/pdf", contaId: cp1 });
    aPdf = r.json[0].id;
    const linha = await prisma.contaPagarAnexo.findUnique({ where: { id: aPdf } });
    expect(linha.conteudo).toBe("");
    expect(linha.arquivoPendente).toBe(false);
    expect(linha.chaveArquivo).toMatch(/^e1\/conta-pagar-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.pdf$/);
    expect(linha.sha256).toBe(sha256Hex(PDF));
    expect(m.arquivos.size).toBe(1);
    // A linha do tempo da despesa conta o anexo, como a da receita
    expect(await prisma.contaPagarEvento.findMany({ where: { contaPagarId: cp1, tipo: "ANEXO_ADICIONADO" }, select: { detalhe: true } })).toEqual([{ detalhe: "nota-8871.pdf" }]);

    const lista = await rotaLista("GET", cp1);
    expect(lista.json.map((a: any) => a.nome)).toEqual(["nota-8871.pdf"]);
    const baixar = await rotaItem("GET", cp1, aPdf);
    expect(baixar.status).toBe(200);
    expect(new Uint8Array(await baixar.arrayBuffer())).toEqual(new Uint8Array(PDF));
  });

  it("sem armazenamento: o arquivo fica no banco, pendente, e baixa igual", async () => {
    const r = await rotaLista("POST", cp1, [ARQ_PNG]);
    expect(r.status).toBe(201);
    const linha = await prisma.contaPagarAnexo.findUnique({ where: { id: r.json[0].id } });
    expect(linha.arquivoPendente).toBe(true);
    expect(linha.chaveArquivo).toBeNull();
    expect(linha.conteudo).toMatch(/^data:image\/png;base64,/);
    const baixar = await rotaItem("GET", cp1, r.json[0].id);
    expect(new Uint8Array(await baixar.arrayBuffer())).toEqual(new Uint8Array(PNG));
  });

  it("HTML disfarçado de PDF e arquivo grande demais: 400 no campo anexos, com o nome, e nada gravado", async () => {
    const m = ligar();
    const antes = await prisma.contaPagarAnexo.count();
    const html = await rotaLista("POST", cp1, [{ bytes: HTML, nome: "boleto.pdf", tipo: "application/pdf" }]);
    expect(html.status).toBe(400);
    expect(html.json.campos.anexos).toMatch(/^“boleto\.pdf”: /);
    const grande = await rotaLista("POST", cp1, [{ bytes: new Uint8Array(6 * 1024 * 1024).fill(1), nome: "grande.pdf", tipo: "application/pdf" }]);
    expect(grande.status).toBe(400);
    expect(await prisma.contaPagarAnexo.count()).toBe(antes);
    expect(m.arquivos.size).toBe(0);
  });

  it("outra empresa: 404 em listar, enviar, baixar e apagar; nada muda", async () => {
    logar("e2", "u2");
    expect((await rotaLista("GET", cp1)).status).toBe(404);
    expect((await rotaLista("POST", cp1, [ARQ_PDF])).status).toBe(404);
    expect((await rotaItem("GET", cp1, aPdf)).status).toBe(404);
    expect((await rotaItem("DELETE", cp1, aPdf)).status).toBe(404);
    // nem pela conta dela com o anexo da outra
    expect((await rotaItem("GET", cpOutra, aPdf)).status).toBe(404);
    logar();
    expect(await prisma.contaPagarAnexo.count({ where: { id: aPdf } })).toBe(1);
  });

  it("apagar: a linha sai; de novo, 404", async () => {
    expect((await rotaItem("DELETE", cp1, aPdf)).status).toBe(200);
    expect(await prisma.contaPagarAnexo.count({ where: { id: aPdf } })).toBe(0);
    expect((await rotaItem("DELETE", cp1, aPdf)).status).toBe(404);
    expect(await prisma.contaPagarEvento.findMany({ where: { contaPagarId: cp1, tipo: "ANEXO_REMOVIDO" }, select: { detalhe: true } })).toEqual([{ detalhe: "nota-8871.pdf" }]);
  });

  it("parcelado: o anexo do lançamento aparece no detalhe da parcela, marcado como do lançamento", async () => {
    const r = await novaDespesa({ valorTotal: 1000, parcelas: [{ vencimento: "2027-01-10", valor: 500 }, { vencimento: "2027-02-10", valor: 500 }] });
    expect(r.status).toBe(201);
    const [p1, p2] = r.json.parcelas.map((p: any) => p.id);
    await rotaLista("POST", p1, [ARQ_PDF]);
    const { anexosDoDetalhePagar } = await import("@/lib/financeiro/anexos-pagar-server");
    const parcela = await prisma.contaPagar.findUnique({ where: { id: p2 } });
    const doDetalhe = await anexosDoDetalhePagar("e1", p2, parcela.lancamentoId);
    expect(doDetalhe.map((a) => [a.nome, a.doLancamento, a.contaId])).toEqual([["nota-8871.pdf", true, p1]]);
  });
});
