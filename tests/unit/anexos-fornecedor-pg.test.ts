/**
 * Anexos do fornecedor (paridade com o Conta Azul) pelas rotas de verdade, com o Prisma real num PostgreSQL real e o
 * armazenamento EM MEMÓRIA:
 *  - enviar: o arquivo vai ao armazenamento (conteúdo vazio, chave "fornecedor-anexo" da empresa, sha256 conferido);
 *    sem armazenamento, fica no banco e pendente; listar e baixar devolvem os mesmos bytes; tirar apaga a linha;
 *  - MULTIEMPRESA: fornecedor ou anexo de outra empresa é 404 em todas as rotas, e nada muda;
 *  - PERMISSÃO: ver = quem vê a lista de fornecedores; enviar e tirar = quem edita o fornecedor (Financeiro › fluxo de
 *    caixa ou Configurações › gerenciar); sem sessão, 401;
 *  - tipo não aceito (HTML): 400 e nada gravado.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { HTML, PDF, PNG } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_anexos_forn_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", id = "u1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: string, a: string): Permissoes => ({ ...permissoesVazias(), [m]: { [a]: true } });
vi.setConfig({ testTimeout: 60_000 });

type Arq = { bytes: Uint8Array; nome: string; tipo: string };
async function lista(metodo: "GET" | "POST", id: string, arq?: Arq) {
  const mod = await import("@/app/api/fornecedores/[id]/anexos/route");
  let body: FormData | undefined;
  if (arq) { body = new FormData(); body.append("arquivo", new File([new Uint8Array(arq.bytes)], arq.nome, { type: arq.tipo })); }
  const res = await (mod as any)[metodo](new NextRequest(`http://localhost/api/fornecedores/${id}/anexos`, { method: metodo, body }), { params: Promise.resolve({ id }) });
  return { status: res.status as number, json: await res.json() };
}
async function item(metodo: "GET" | "DELETE", id: string, anexoId: string) {
  const mod = await import("@/app/api/fornecedores/[id]/anexos/[anexoId]/route");
  return (mod as any)[metodo](new NextRequest(`http://localhost/api/fornecedores/${id}/anexos/${anexoId}`, { method: metodo }), { params: Promise.resolve({ id, anexoId }) }) as Promise<Response>;
}

describe.skipIf(!URL_PG)("Anexos do fornecedor (PostgreSQL real)", () => {
  let prisma: any;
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
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Frigelar Distribuidora", documento: "11222333000181", observacoes: "Entrega às terças" },
      { id: "f2", empresaId: "e2", nome: "Gás Norte" },
    ] });
  }, 180_000);
  afterEach(() => { definirArmazenamento(undefined); logar(); });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let aPdf = "";
  // O mesmo armazenamento em memória nos testes que baixam o arquivo guardado fora do banco
  const mem = armazenamentoEmMemoria();
  it("enviar: vai ao armazenamento (chave da empresa, sha256 conferido); listar e baixar dão os mesmos bytes", async () => {
    definirArmazenamento(mem);
    logar();
    const r = await lista("POST", "f1", { bytes: PDF, nome: "contrato.pdf", tipo: "application/pdf" });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ nome: "contrato.pdf", tipo: "application/pdf", tamanho: PDF.length });
    aPdf = r.json.id;
    const linha = await prisma.fornecedorAnexo.findUnique({ where: { id: aPdf } });
    expect(linha).toMatchObject({ empresaId: "e1", fornecedorId: "f1", conteudo: "", arquivoPendente: false, criadoPorId: "u1", sha256: sha256Hex(PDF) });
    expect(linha.chaveArquivo).toMatch(/^e1\/fornecedor-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.pdf$/);
    expect((await lista("GET", "f1")).json.map((a: any) => a.nome)).toEqual(["contrato.pdf"]);
    const baixado = await item("GET", "f1", aPdf);
    expect(baixado.status).toBe(200);
    expect(new Uint8Array(await baixado.arrayBuffer())).toEqual(PDF);
  });

  it("sem armazenamento: fica no banco, pendente, e ainda baixa", async () => {
    logar();
    const r = await lista("POST", "f1", { bytes: PNG, nome: "certidao.png", tipo: "image/png" });
    expect(r.status).toBe(201);
    const linha = await prisma.fornecedorAnexo.findUnique({ where: { id: r.json.id } });
    expect(linha.arquivoPendente).toBe(true);
    expect(linha.conteudo.startsWith("data:image/png;base64,")).toBe(true);
    expect(new Uint8Array(await (await item("GET", "f1", r.json.id)).arrayBuffer())).toEqual(PNG);
    // o mais novo primeiro
    expect((await lista("GET", "f1")).json.map((a: any) => a.nome)).toEqual(["certidao.png", "contrato.pdf"]);
  });

  it("tipo não aceito (HTML): 400 e nada gravado", async () => {
    logar();
    const antes = await prisma.fornecedorAnexo.count();
    expect((await lista("POST", "f1", { bytes: HTML, nome: "pagina.pdf", tipo: "application/pdf" })).status).toBe(400);
    expect(await prisma.fornecedorAnexo.count()).toBe(antes);
  });

  it("multiempresa: fornecedor ou anexo de outra empresa é 404 em todas as rotas, e nada muda", async () => {
    logar("e2", "u2");
    expect((await lista("GET", "f1")).status).toBe(404);
    expect((await lista("POST", "f1", { bytes: PDF, nome: "x.pdf", tipo: "application/pdf" })).status).toBe(404);
    expect((await item("GET", "f1", aPdf)).status).toBe(404);
    expect((await item("DELETE", "f1", aPdf)).status).toBe(404);
    // o anexo da e1 pendurado no fornecedor da e2 também não serve
    expect((await item("GET", "f2", aPdf)).status).toBe(404);
    expect(await prisma.fornecedorAnexo.count({ where: { id: aPdf } })).toBe(1);
  });

  it("permissão: quem só vê lista e baixa; enviar e tirar exigem editar o fornecedor; sem sessão, 401", async () => {
    definirArmazenamento(mem);
    logar("e1", "u1", so("financeiro", "visualizar"));
    expect((await lista("GET", "f1")).status).toBe(200);
    expect((await item("GET", "f1", aPdf)).status).toBe(200);
    expect((await lista("POST", "f1", { bytes: PDF, nome: "x.pdf", tipo: "application/pdf" })).status).toBe(403);
    expect((await item("DELETE", "f1", aPdf)).status).toBe(403);
    logar("e1", "u1", so("clientes", "visualizar"));
    expect((await lista("GET", "f1")).status).toBe(403);
    // Configurações › gerenciar também edita o fornecedor
    logar("e1", "u1", so("configuracoes", "gerenciar"));
    expect((await lista("POST", "f1", { bytes: new Uint8Array([...PDF, 10]), nome: "tabela.pdf", tipo: "application/pdf" })).status).toBe(201);
    sessao.atual = null;
    expect((await lista("GET", "f1")).status).toBe(401);
  });

  it("tirar: a linha sai; o fornecedor sai e os anexos dele saem junto", async () => {
    logar();
    expect((await item("DELETE", "f1", aPdf)).status).toBe(200);
    expect(await prisma.fornecedorAnexo.count({ where: { id: aPdf } })).toBe(0);
    expect((await item("DELETE", "f1", aPdf)).status).toBe(404);
    await prisma.fornecedor.delete({ where: { id: "f1" } });
    expect(await prisma.fornecedorAnexo.count()).toBe(0);
  });

  it("a gaveta do fornecedor mostra os anexos (consulta na visualização, envio na edição)", () => {
    const tela = readFileSync(path.join(RAIZ, "components/cadastros/telas/fornecedores.tsx"), "utf8");
    expect(tela).toMatch(/secaoRegistro=\{\(f, modo\) => <AnexosFornecedor fornecedorId=\{f\.id\} somenteLeitura=\{modo === "visualizar"\} \/>\}/);
  });
});
