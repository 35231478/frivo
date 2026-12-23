/**
 * Anexos da transferência entre contas (o comprovante, como no Conta Azul) com o Prisma real num PostgreSQL real, pelas
 * rotas de verdade, e o armazenamento EM MEMÓRIA (lib/arquivos/memoria.ts). O mesmo desenho dos anexos da despesa:
 *  - enviar: o PDF vai ao armazenamento (chave "transferencia-anexo" da empresa, sha256); sem ele, fica no banco e pendente;
 *  - listar e baixar: os mesmos bytes; apagar: a linha sai;
 *  - outra empresa e transferência excluída: 404 em todas e nada muda;
 *  - tipo não aceito e tamanho acima do limite: 400 no campo "anexos", com o nome do arquivo, e nada gravado;
 *  - sem a permissão Fluxo de caixa: 403.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/anexos-transferencia-pg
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
const SCHEMA = `teste_anexos_tr_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

type Arq = { bytes: Uint8Array; nome: string; tipo: string };
const ARQ_PDF: Arq = { bytes: PDF, nome: "comprovante-ted.pdf", tipo: "application/pdf" };
const ARQ_PNG: Arq = { bytes: PNG, nome: "comprovante.png", tipo: "image/png" };

async function rotaLista(metodo: "GET" | "POST", contaId: string, arquivos: Arq[] = []) {
  const mod = await import("@/app/api/financeiro/transferencias/[id]/anexos/route");
  let body: FormData | undefined;
  if (metodo === "POST") {
    body = new FormData();
    for (const a of arquivos) body.append("arquivo", new File([new Uint8Array(a.bytes)], a.nome, { type: a.tipo }));
  }
  const res = await (mod as any)[metodo](new NextRequest(`http://localhost/api/financeiro/transferencias/${contaId}/anexos`, { method: metodo, body }), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status as number, json: await res.json() };
}
async function rotaItem(metodo: "GET" | "DELETE", contaId: string, anexoId: string) {
  const mod = await import("@/app/api/financeiro/transferencias/[id]/anexos/[anexoId]/route");
  return (mod as any)[metodo](new NextRequest(`http://localhost/api/financeiro/transferencias/${contaId}/anexos/${anexoId}`, { method: metodo }), { params: Promise.resolve({ id: contaId, anexoId }) }) as Promise<Response>;
}
async function novaTransferencia(contaOrigemId: string, contaDestinoId: string) {
  const mod = await import("@/app/api/financeiro/transferencias/route");
  const res = await (mod as any).POST(new NextRequest("http://localhost/api/financeiro/transferencias", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contaOrigemId, contaDestinoId, descricao: "Transferência de Inter para Caixa", data: "2026-01-10", valor: 900 }),
  }));
  return { status: res.status as number, json: await res.json() };
}

describe.skipIf(!URL_PG)("Anexos da transferência entre contas (PostgreSQL real)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  const ligar = () => { mem = armazenamentoEmMemoria(); definirArmazenamento(mem); return mem; };
  let tr1 = "";
  let trOutra = "";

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
    await prisma.contaBancaria.createMany({ data: ["e1", "e2"].flatMap((e) => ["a", "b"].map((x) => ({ id: `${e}${x}`, empresaId: e, nome: `Conta ${x}` }))) });
    logar("e2", "u2");
    trOutra = (await novaTransferencia("e2a", "e2b")).json.id;
    logar();
    const nova = await novaTransferencia("e1a", "e1b");
    expect(nova.status, JSON.stringify(nova.json)).toBe(201);
    tr1 = nova.json.id;
  }, 180_000);

  afterEach(() => { definirArmazenamento(undefined); logar(); });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let aPdf = "";

  it("enviar: o PDF vai ao armazenamento (conteúdo vazio, chave da empresa, sha256 conferido); listar e baixar dão os mesmos bytes", async () => {
    const m = ligar();
    const r = await rotaLista("POST", tr1, [ARQ_PDF]);
    expect(r.status).toBe(201);
    expect(r.json).toHaveLength(1);
    expect(r.json[0]).toMatchObject({ nome: "comprovante-ted.pdf", tipo: "application/pdf", contaId: tr1 });
    aPdf = r.json[0].id;
    const linha = await prisma.transferenciaContaAnexo.findUnique({ where: { id: aPdf } });
    expect(linha.conteudo).toBe("");
    expect(linha.arquivoPendente).toBe(false);
    expect(linha.chaveArquivo).toMatch(/^e1\/transferencia-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.pdf$/);
    expect(linha.sha256).toBe(sha256Hex(PDF));
    expect(m.arquivos.size).toBe(1);

    const lista = await rotaLista("GET", tr1);
    expect(lista.json.map((a: any) => a.nome)).toEqual(["comprovante-ted.pdf"]);
    const baixar = await rotaItem("GET", tr1, aPdf);
    expect(baixar.status).toBe(200);
    expect(new Uint8Array(await baixar.arrayBuffer())).toEqual(new Uint8Array(PDF));
  });

  it("sem armazenamento: o arquivo fica no banco, pendente, e baixa igual", async () => {
    const r = await rotaLista("POST", tr1, [ARQ_PNG]);
    expect(r.status).toBe(201);
    const linha = await prisma.transferenciaContaAnexo.findUnique({ where: { id: r.json[0].id } });
    expect(linha.arquivoPendente).toBe(true);
    expect(linha.chaveArquivo).toBeNull();
    expect(linha.conteudo).toMatch(/^data:image\/png;base64,/);
    const baixar = await rotaItem("GET", tr1, r.json[0].id);
    expect(new Uint8Array(await baixar.arrayBuffer())).toEqual(new Uint8Array(PNG));
  });

  it("HTML disfarçado de PDF e arquivo grande demais: 400 no campo anexos, com o nome, e nada gravado", async () => {
    const m = ligar();
    const antes = await prisma.transferenciaContaAnexo.count();
    const html = await rotaLista("POST", tr1, [{ bytes: HTML, nome: "boleto.pdf", tipo: "application/pdf" }]);
    expect(html.status).toBe(400);
    expect(html.json.campos.anexos).toMatch(/^“boleto\.pdf”: /);
    const grande = await rotaLista("POST", tr1, [{ bytes: new Uint8Array(6 * 1024 * 1024).fill(1), nome: "grande.pdf", tipo: "application/pdf" }]);
    expect(grande.status).toBe(400);
    expect(await prisma.transferenciaContaAnexo.count()).toBe(antes);
    expect(m.arquivos.size).toBe(0);
  });

  it("outra empresa: 404 em listar, enviar, baixar e apagar; nada muda", async () => {
    logar("e2", "u2");
    expect((await rotaLista("GET", tr1)).status).toBe(404);
    expect((await rotaLista("POST", tr1, [ARQ_PDF])).status).toBe(404);
    expect((await rotaItem("GET", tr1, aPdf)).status).toBe(404);
    expect((await rotaItem("DELETE", tr1, aPdf)).status).toBe(404);
    // nem pela conta dela com o anexo da outra
    expect((await rotaItem("GET", trOutra, aPdf)).status).toBe(404);
    logar();
    expect(await prisma.transferenciaContaAnexo.count({ where: { id: aPdf } })).toBe(1);
  });

  it("apagar: a linha sai; de novo, 404", async () => {
    expect((await rotaItem("DELETE", tr1, aPdf)).status).toBe(200);
    expect(await prisma.transferenciaContaAnexo.count({ where: { id: aPdf } })).toBe(0);
    expect((await rotaItem("DELETE", tr1, aPdf)).status).toBe(404);
  });

  it("sem a permissão Fluxo de caixa: 403; transferência excluída: 404", async () => {
    sessao.atual.user.permissoes.financeiro.fluxoCaixa = false;
    expect((await rotaLista("GET", tr1)).status).toBe(403);
    expect((await rotaLista("POST", tr1, [ARQ_PDF])).status).toBe(403);
    logar();
    await prisma.transferenciaConta.update({ where: { id: tr1 }, data: { excluidaEm: new Date() } });
    expect((await rotaLista("GET", tr1)).status).toBe(404);
    expect((await rotaLista("POST", tr1, [ARQ_PDF])).status).toBe(404);
  });
});
