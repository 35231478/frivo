/**
 * Anexos da receita (Contas a receber, PR 5; docs/contas-receber/proposta.md, 1.2 "Observações e Anexo") com o Prisma
 * real num PostgreSQL real (schema descartável via `prisma db push`), pelas rotas de verdade, e o armazenamento EM
 * MEMÓRIA (a mesma interface do Vercel Blob; lib/arquivos/memoria.ts):
 *  - enviar: o PDF vai ao armazenamento (conteúdo vazio, chave da empresa, sha256 conferido); dois de uma vez; sem
 *    armazenamento, fica no banco e pendente; a linha do tempo da conta registra;
 *  - listar e baixar: os mesmos bytes, com os cabeçalhos de segurança;
 *  - apagar: a linha sai (o arquivo fica no armazenamento, como nos anexos da OS: Fase 1) e a linha do tempo registra;
 *  - outra empresa: 404 em todas (listar, enviar, baixar, apagar), e nada muda;
 *  - tipo não aceito (HTML disfarçado, planilha) e tamanho acima do limite: 400 no campo "anexos", com o nome do
 *    arquivo, e nada gravado (nem no banco, nem no armazenamento);
 *  - conta excluída: 404; cancelada: aceita;
 *  - parcelado: o anexo do lançamento aparece na gaveta da parcela, marcado como do lançamento.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/anexos-conta-receber-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { HTML, PDF, PNG, ZIP } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_anexos_cr_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
const logar = (empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

type Arq = { bytes: Uint8Array; nome: string; tipo: string };
const ARQ_PDF: Arq = { bytes: PDF, nome: "pedido-4471.pdf", tipo: "application/pdf" };
const ARQ_PNG: Arq = { bytes: PNG, nome: "comprovante.png", tipo: "image/png" };

async function rotaLista(metodo: "GET" | "POST", contaId: string, arquivos: Arq[] = []) {
  const mod = await import("@/app/api/contas-receber/[id]/anexos/route");
  let body: FormData | undefined;
  if (metodo === "POST") {
    body = new FormData();
    for (const a of arquivos) body.append("arquivo", new File([new Uint8Array(a.bytes)], a.nome, { type: a.tipo }));
  }
  const res = await (mod as any)[metodo](new NextRequest(`http://localhost/api/contas-receber/${contaId}/anexos`, { method: metodo, body }), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status as number, json: await res.json() };
}
async function rotaItem(metodo: "GET" | "DELETE", contaId: string, anexoId: string) {
  const mod = await import("@/app/api/contas-receber/[id]/anexos/[anexoId]/route");
  return (mod as any)[metodo](new NextRequest(`http://localhost/api/contas-receber/${contaId}/anexos/${anexoId}`, { method: metodo }), { params: Promise.resolve({ id: contaId, anexoId }) }) as Promise<Response>;
}
async function rotaConta(metodo: "POST" | "PUT" | "DELETE" | "GET", corpo?: unknown, id?: string) {
  const mod = id ? await import("@/app/api/contas-receber/[id]/route") : await import("@/app/api/contas-receber/route");
  const req = new NextRequest("http://localhost/api/contas-receber", {
    method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const res = await (mod as any)[metodo](req, id ? { params: Promise.resolve({ id }) } : undefined);
  return { status: res.status as number, json: await res.json() };
}
const BASE = { clienteId: "c1", descricao: "Manutenção preventiva", dataVencimento: "2027-06-10", valor: 1850 };

describe.skipIf(!URL_PG)("Anexos da conta a receber (PostgreSQL real)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  const ligar = () => { mem = armazenamentoEmMemoria(); definirArmazenamento(mem); return mem; };
  let cr1 = "";
  let crOutra = "";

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
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "99888777000166" },
    ] });
    logar("e2", "u2");
    crOutra = (await rotaConta("POST", { ...BASE, clienteId: "c2" })).json.id;
    logar();
    cr1 = (await rotaConta("POST", BASE)).json.id;
  }, 180_000);

  afterEach(() => { definirArmazenamento(undefined); logar(); });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let aPdf = "";
  let aPng = "";

  it("enviar: o PDF vai ao armazenamento (conteúdo vazio, chave da empresa, sha256 conferido); a linha do tempo registra", async () => {
    const m = ligar();
    const r = await rotaLista("POST", cr1, [ARQ_PDF]);
    expect(r.status).toBe(201);
    expect(r.json).toEqual([expect.objectContaining({ nome: "pedido-4471.pdf", tipo: "application/pdf", tamanho: PDF.length, contaId: cr1 })]);
    aPdf = r.json[0].id;
    const linha = await prisma.contaReceberAnexo.findUnique({ where: { id: aPdf } });
    expect(linha).toMatchObject({ empresaId: "e1", contaReceberId: cr1, conteudo: "", arquivoPendente: false, sha256: sha256Hex(PDF), criadoPorId: "u1" });
    expect(linha.chaveArquivo).toMatch(/^e1\/conta-receber-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.pdf$/);
    expect(m.arquivos.get(linha.chaveArquivo)?.bytes).toEqual(PDF);
    expect(await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: cr1, tipo: "ANEXO_ADICIONADO" } })).toMatchObject({ detalhe: "pedido-4471.pdf", usuarioId: "u1" });
  });

  it("dois arquivos de uma vez; sem armazenamento, o arquivo fica no banco e pendente", async () => {
    ligar();
    const dois = await rotaLista("POST", cr1, [ARQ_PNG, { ...ARQ_PDF, nome: "nota.pdf" }]);
    expect(dois.status).toBe(201);
    expect(dois.json.map((a: any) => a.nome)).toEqual(["comprovante.png", "nota.pdf"]);
    aPng = dois.json[0].id;
    definirArmazenamento(null);
    const r = await rotaLista("POST", cr1, [{ ...ARQ_PNG, bytes: new Uint8Array([...PNG, 0]), nome: "foto-sem-armazenamento.png" }]);
    expect(r.status).toBe(201);
    const linha = await prisma.contaReceberAnexo.findUnique({ where: { id: r.json[0].id } });
    expect(linha).toMatchObject({ chaveArquivo: null, arquivoPendente: true });
    expect(linha.conteudo).toMatch(/^data:image\/png;base64,/);
  });

  it("listar: os anexos da conta na ordem em que entraram, sem o arquivo", async () => {
    const r = await rotaLista("GET", cr1);
    expect(r.status).toBe(200);
    expect(r.json.map((a: any) => a.nome)).toEqual(["pedido-4471.pdf", "comprovante.png", "nota.pdf", "foto-sem-armazenamento.png"]);
    expect(r.json[0]).not.toHaveProperty("conteudo");
    expect(r.json[0]).not.toHaveProperty("chaveArquivo");
  });

  it("baixar: os mesmos bytes, com nome, nosniff e o tipo lido dos bytes (do armazenamento e do banco)", async () => {
    ligar();
    // O arquivo gravado num armazenamento anterior: copia para o novo (a memória é por teste)
    const linha = await prisma.contaReceberAnexo.findUnique({ where: { id: aPdf } });
    await mem.gravar(linha.chaveArquivo, PDF, "application/pdf");
    const res = await rotaItem("GET", cr1, aPdf);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PDF);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename*=UTF-8''pedido-4471.pdf`);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const doBanco = (await rotaLista("GET", cr1)).json.find((a: any) => a.nome === "foto-sem-armazenamento.png");
    const res2 = await rotaItem("GET", cr1, doBanco.id);
    expect(res2.status).toBe(200);
    expect(new Uint8Array(await res2.arrayBuffer())).toEqual(new Uint8Array([...PNG, 0]));
    expect(res2.headers.get("Content-Type")).toBe("image/png");
    // O anexo pedido pela conta errada (mesmo da empresa): 404
    const cr2 = (await rotaConta("POST", { ...BASE, valor: 10 })).json.id;
    expect((await rotaItem("GET", cr2, aPdf)).status).toBe(404);
  });

  it("outra empresa: 404 em listar, enviar, baixar e apagar; nada muda", async () => {
    ligar();
    const antes = await prisma.contaReceberAnexo.count();
    logar("e2", "u2");
    expect((await rotaLista("GET", cr1)).status).toBe(404);
    expect((await rotaLista("POST", cr1, [ARQ_PDF])).status).toBe(404);
    expect((await rotaItem("GET", cr1, aPdf)).status).toBe(404);
    expect((await rotaItem("DELETE", cr1, aPdf)).status).toBe(404);
    // Pela conta da própria empresa, o anexo da outra também não aparece
    expect((await rotaItem("GET", crOutra, aPdf)).status).toBe(404);
    expect((await rotaItem("DELETE", crOutra, aPdf)).status).toBe(404);
    expect((await rotaLista("GET", crOutra)).json).toEqual([]);
    expect(await prisma.contaReceberAnexo.count()).toBe(antes);
    expect(mem.arquivos.size).toBe(0);
  });

  it("tipo não aceito e tamanho acima do limite: 400 no campo anexos, com o nome do arquivo; nada gravado", async () => {
    const m = ligar();
    const antes = await prisma.contaReceberAnexo.count();
    const html = await rotaLista("POST", cr1, [{ bytes: HTML, nome: "foto.png", tipo: "image/png" }]);
    expect(html).toMatchObject({ status: 400, json: { campos: { anexos: "“foto.png”: Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP)." } } });
    // Planilha entra nos anexos da OS, mas a receita aceita só PDF e imagem; um recusado recusa o envio inteiro
    const planilha = await rotaLista("POST", cr1, [ARQ_PDF, { bytes: ZIP, nome: "itens.xlsx", tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }]);
    expect(planilha.status).toBe(400);
    expect(planilha.json.campos.anexos).toMatch(/^“itens\.xlsx”: Tipo de arquivo não permitido/);
    const grande = new Uint8Array(5 * 1024 * 1024 + 1);
    grande.set(PDF);
    const r = await rotaLista("POST", cr1, [{ bytes: grande, nome: "scan.pdf", tipo: "application/pdf" }]);
    expect(r).toMatchObject({ status: 400, json: { campos: { anexos: "“scan.pdf”: Arquivo muito grande. Tamanho máximo: 5 MB." } } });
    expect((await rotaLista("POST", cr1, [])).status).toBe(400);
    expect(await prisma.contaReceberAnexo.count()).toBe(antes);
    expect(m.arquivos.size).toBe(0);
  });

  it("apagar: a linha sai, a linha do tempo registra; o arquivo fica no armazenamento (Fase 1, como na OS)", async () => {
    const m = ligar();
    const linha = await prisma.contaReceberAnexo.findUnique({ where: { id: aPng } });
    await m.gravar(linha.chaveArquivo, PNG, "image/png");
    const res = await rotaItem("DELETE", cr1, aPng);
    expect(res.status).toBe(200);
    expect(await prisma.contaReceberAnexo.findUnique({ where: { id: aPng } })).toBeNull();
    expect(m.apagadas).toEqual([]);
    expect(m.arquivos.has(linha.chaveArquivo)).toBe(true);
    expect(await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: cr1, tipo: "ANEXO_REMOVIDO" } })).toMatchObject({ detalhe: "comprovante.png" });
    // De novo (outra aba): 404, sem outro evento
    expect((await rotaItem("DELETE", cr1, aPng)).status).toBe(404);
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: cr1, tipo: "ANEXO_REMOVIDO" } })).toBe(1);
    expect((await rotaItem("GET", cr1, aPng)).status).toBe(404);
  });

  it("conta cancelada aceita anexo; conta excluída responde 404", async () => {
    ligar();
    const c = (await rotaConta("POST", { ...BASE, valor: 20 })).json.id;
    expect((await rotaConta("PUT", { status: "CANCELADO", motivoCancelamento: "Lançada em duplicidade" }, c)).status).toBe(200);
    expect((await rotaLista("POST", c, [ARQ_PDF])).status).toBe(201);
    const x = (await rotaConta("POST", { ...BASE, valor: 30 })).json.id;
    const a = (await rotaLista("POST", x, [ARQ_PDF])).json[0].id;
    expect((await rotaConta("DELETE", {}, x)).status).toBe(200);
    expect((await rotaLista("GET", x)).status).toBe(404);
    expect((await rotaLista("POST", x, [ARQ_PDF])).status).toBe(404);
    expect((await rotaItem("GET", x, a)).status).toBe(404);
    expect((await rotaItem("DELETE", x, a)).status).toBe(404);
  });

  it("parcelado: o anexo vai no lançamento; a gaveta da parcela mostra os dela e os do lançamento, marcados", async () => {
    ligar();
    const r = await rotaConta("POST", { ...BASE, valor: 300, parcelas: [
      { valor: 100, vencimento: "2027-06-10" }, { valor: 100, vencimento: "2027-07-10" }, { valor: 100, vencimento: "2027-08-10" },
    ] });
    expect(r.status).toBe(201);
    const lanc = r.json.id;
    const p1 = r.json.parcelas[0].id;
    expect((await rotaLista("POST", lanc, [ARQ_PDF])).status).toBe(201);
    expect((await rotaLista("POST", p1, [ARQ_PNG])).status).toBe(201);
    const gaveta = await rotaConta("GET", undefined, p1);
    expect(gaveta.status).toBe(200);
    expect(gaveta.json.anexos.map((a: any) => [a.nome, a.contaId, !!a.doLancamento])).toEqual([
      ["comprovante.png", p1, false],
      ["pedido-4471.pdf", lanc, true],
    ]);
    // A gaveta do lançamento mostra só os dele
    expect((await rotaConta("GET", undefined, lanc)).json.anexos.map((a: any) => a.nome)).toEqual(["pedido-4471.pdf"]);
  });
});
