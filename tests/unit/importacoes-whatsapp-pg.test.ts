/**
 * IMPORTAÇÕES › entrada pelo WhatsApp — "Mandar para Importações" num PostgreSQL real, pela rota de verdade:
 *  - o PDF recebido vai para a fila com a origem WhatsApp e o contato como remetente, e o detalhe da conversa liga o botão;
 *  - o mesmo arquivo de novo volta o documento que já estava; a mensagem enviada, o áudio e a mídia não baixada, não;
 *  - quem não lança no Financeiro (ou só vê) não manda; a conversa que a pessoa não vê e a de outra empresa: 404.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/importacoes-whatsapp-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_importacoes_whatsapp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PDF = Buffer.from("%PDF-1.4\n% recibo ficticio 37\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
const dataUrl = (mime: string, b: Buffer) => `data:${mime};base64,${b.toString("base64")}`;

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (id: string, permissoes: Permissoes, o: { empresaId?: string; somenteLeitura?: boolean } = {}) => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.test`, empresaId: o.empresaId ?? "e1", role: "OPERADOR", permissoes, tecnicoId: null, somenteLeitura: o.somenteLeitura ?? false } };
};
const ATENDE_E_LANCA = montarPermissoes({ atendimento: ["atender"], financeiro: ["visualizar", "fluxoCaixa"] });
const SO_ATENDE = montarPermissoes({ atendimento: ["atender"] });

describe.skipIf(!URL_PG)("Importações: entrada pelo WhatsApp (PostgreSQL real)", () => {
  let prisma: any;
  const mandar = async (id: string) => {
    const mod = await import("@/app/api/atendimento/mensagens/[id]/importacoes/route");
    const res = await mod.POST(new Request("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json() };
  };
  const detalhe = async (id: string) => {
    const mod = await import("@/app/api/atendimento/conversas/[id]/route");
    const res = await mod.GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id }) });
    return res.json();
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" },
      { id: "uBia", empresaId: "e1", nome: "Bia", email: "bia@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@ficticio.test", senha: "x" },
    ] });
    // O Atendimento pelo WhatsApp nasce desligado
    await prisma.empresaModulo.createMany({ data: ["e1", "e2"].map((empresaId) => ({ empresaId, modulo: "whatsapp", ativo: true })) });
    const conta = await prisma.whatsappConta.create({ data: { empresaId: "e1", phoneNumberId: "300000000000011", wabaId: "400000000000011", tokenCifrado: criptografar("EAAG-ficticio-1"), chaveWebhook: "c".repeat(32) } });
    const agora = new Date();
    const conversa = (id: string, atendenteId: string | null, telefone: string) => prisma.whatsappConversa.create({ data: {
      id, empresaId: "e1", contaId: conta.id, telefone, nomePerfil: "Marcos Fictício", atendenteId, situacao: "ABERTA",
      ultimaEntradaEm: agora, ultimaMensagemEm: agora, ultimaPrevia: "Recibo", abertaEm: agora,
    } });
    await conversa("cAna", "uAna", "5562911110001");
    await conversa("cBia", "uBia", "5562911110002");
    const msg = (id: string, conversaId: string, o: Record<string, unknown>) => prisma.whatsappMensagem.create({ data: {
      id, empresaId: "e1", contaId: conta.id, conversaId, wamid: `wamid.${id}`, direcao: "ENTRADA", tipo: "documento", status: "RECEBIDA", enviadaEm: agora,
      midiaIdMeta: `m-${id}`, midiaMime: "application/pdf", midiaNome: "recibo-37.pdf", midiaSituacao: "OK", midiaTamanho: PDF.length,
      conteudo: dataUrl("application/pdf", PDF), ...o,
    } });
    await msg("mPdf", "cAna", {});
    await msg("mCopia", "cAna", { midiaNome: "recibo-37-copia.pdf" });
    await msg("mSaida", "cAna", { direcao: "SAIDA", status: "ENVIADA" });
    await msg("mAudio", "cAna", { tipo: "audio", midiaMime: "audio/ogg", midiaNome: null });
    await msg("mBaixando", "cAna", { midiaSituacao: "PENDENTE", conteudo: "" });
    await msg("mDaBia", "cBia", {});
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o detalhe da conversa liga o botão só para quem lança no Financeiro", async () => {
    logar("uAna", ATENDE_E_LANCA);
    expect((await detalhe("cAna")).importacoes).toBe(true);
    logar("uAna", SO_ATENDE);
    expect((await detalhe("cAna")).importacoes).toBe(false);
    logar("uAna", ATENDE_E_LANCA, { somenteLeitura: true });
    expect((await detalhe("cAna")).importacoes).toBe(false);
  });

  it("o PDF recebido vai para a fila com a origem e o remetente; o mesmo arquivo de novo volta o que já estava", async () => {
    logar("uAna", ATENDE_E_LANCA);
    const r = await mandar("mPdf");
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ repetido: false, lido: false });
    const d = await prisma.documentoImportado.findUnique({ where: { id: r.json.id } });
    expect(d).toMatchObject({
      empresaId: "e1", origem: "WHATSAPP", remetente: "Marcos Fictício · +55 62 91111-0001", nome: "recibo-37.pdf", tipo: "application/pdf",
      situacao: "PENDENTE", criadoPorId: "uAna",
    });
    // Sem o Frivo IA ligado, o PDF fica para preencher à mão
    expect(d.leituraErro).toBe("Leitura de foto e PDF desligada nesta empresa. Preencha à mão.");
    const de = await mandar("mCopia");
    expect([de.status, de.json]).toEqual([200, { id: r.json.id, repetido: true, lido: false }]);
    expect(await prisma.documentoImportado.count()).toBe(1);
  });

  it("só a foto ou o documento recebido e já baixado", async () => {
    logar("uAna", ATENDE_E_LANCA);
    for (const id of ["mSaida", "mAudio", "mBaixando"]) {
      const r = await mandar(id);
      expect([id, r.status, r.json.erro]).toEqual([id, 400, "Só a foto, o PDF ou o XML recebido pode ir para Importações."]);
    }
  });

  it("permissão: sem lançar no Financeiro, 403; conversa de outra pessoa e outra empresa, 404", async () => {
    logar("uAna", SO_ATENDE);
    expect((await mandar("mPdf")).status).toBe(403);
    logar("uAna", ATENDE_E_LANCA);
    expect((await mandar("mDaBia")).status).toBe(404);
    logar("uB", permissoesTotais(), { empresaId: "e2" });
    expect((await mandar("mPdf")).status).toBe(404);
    expect(await prisma.documentoImportado.count({ where: { empresaId: "e2" } })).toBe(0);
  });
});
