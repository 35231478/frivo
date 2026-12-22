/**
 * FRIVO IA, Fase 3 — o documento do "Elaborar com a IA" NÃO fica no banco (um projeto de 30 MB por orçamento enche o
 * banco rápido). Com o Prisma real num PostgreSQL real e a Anthropic simulada, prova:
 *  - armazenamento ligado: o arquivo vai para lá e as partes saem; se a gravação falha, o documento fica com erro e as
 *    partes saem (o banco não vira reserva);
 *  - armazenamento desligado (reserva): as partes ficam só até a cópia na Anthropic existir; aí o PDF sai do banco,
 *    deixa de abrir no navegador e continua nas perguntas enquanto a cópia vale; vencida, pede um envio novo;
 *  - a planilha (não vai à Anthropic) fica na reserva;
 *  - envio abandonado (24 h em "ENVIANDO") e envio com erro: as partes saem.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/orcamento-ia-armazenamento-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PDFDocument } from "pdf-lib";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_ia_arm_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA = 24 * 3600 * 1000;

vi.setConfig({ testTimeout: 60_000 });

async function pdf(paginas: number) {
  const d = await PDFDocument.create();
  for (let i = 0; i < paginas; i++) d.addPage([200, 200]);
  return new Uint8Array(await d.save());
}

function clienteFalso() {
  const enviados: string[] = [];
  const cliente = {
    files: {
      upload: vi.fn(async ({ file }: any) => { enviados.push(file.name); return { id: `file_${enviados.length}` }; }),
      delete: vi.fn(async (id: string) => ({ id })),
    },
  };
  return { cliente: cliente as any, enviados };
}

describe.skipIf(!URL_PG)("documento do orçamento fora do banco (PostgreSQL real)", () => {
  let prisma: any;
  let docs: typeof import("@/lib/ia/orcamento/documentos-server");
  let definirArmazenamento: typeof import("@/lib/arquivos/armazenamento").definirArmazenamento;
  let armazenamentoEmMemoria: typeof import("@/lib/arquivos/memoria").armazenamentoEmMemoria;
  let msgArquivoNaoGuardado: typeof import("@/lib/ia/orcamento/documentos").msgArquivoNaoGuardado;

  /** O caminho da tela, direto nas funções: anuncia, manda as partes e conclui */
  async function enviar(nome: string, b: Uint8Array, cliente?: any, orcamentoId = "o1") {
    const ini = await docs.iniciarDocumento({ empresaId: "e1", orcamentoId, usuarioId: "uAna", nome, tamanho: b.length });
    for (let i = 0; i < ini.partes; i++) {
      await docs.receberParte({ empresaId: "e1", orcamentoId, documentoId: ini.documento.id, ordem: i, bytes: b.slice(i * ini.parteMaxBytes, (i + 1) * ini.parteMaxBytes) });
    }
    return { id: ini.documento.id, concluir: () => docs.concluirDocumento({ empresaId: "e1", orcamentoId, documentoId: ini.documento.id, cliente }) };
  }
  const partes = (documentoId: string) => prisma.orcamentoIaDocumentoParte.count({ where: { documentoId } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    docs = await import("@/lib/ia/orcamento/documentos-server");
    ({ definirArmazenamento } = await import("@/lib/arquivos/armazenamento"));
    ({ armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria"));
    ({ msgArquivoNaoGuardado } = await import("@/lib/ia/orcamento/documentos"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "uBeto", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Exemplo (fictícia)", cpfCnpj: "00.000.000/0001-00" },
      { id: "c2", empresaId: "e2", nome: "Hotel Exemplo (fictício)", cpfCnpj: "00.000.000/0002-00" },
    ] });
    await prisma.orcamento.createMany({ data: [
      { id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Climatização da clínica", clienteId: "c1", criadoPorId: "uAna", tokenPublico: "t1" },
      { id: "o9", empresaId: "e2", codigo: "ORC-9", nome: "Hotel", clienteId: "c2", criadoPorId: "uBeto", tokenPublico: "t9" },
    ] });
  }, 180_000);

  afterEach(async () => {
    definirArmazenamento(undefined);
    await prisma.orcamentoIaDocumento.deleteMany({});
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("armazenamento ligado: o PDF vai para lá e sai do banco; abre pelo link", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const { cliente, enviados } = clienteFalso();
    const e = await enviar("Projeto executivo.pdf", await pdf(4), cliente);
    const d = await e.concluir();
    expect(d).toMatchObject({ status: "PRONTO", guardado: true, paginas: 4 });
    expect(await partes(e.id)).toBe(0);
    expect(enviados).toEqual(["Projeto executivo.pdf"]);
    const linha = await prisma.orcamentoIaDocumento.findUnique({ where: { id: e.id } });
    expect(mem.arquivos.has(linha.chaveArquivo)).toBe(true);
    expect((await docs.arquivoDoDocumento("e1", "o1", e.id)).bytes.length).toBeGreaterThan(0);
  });

  it("armazenamento ligado e a gravação falha: erro, as partes saem e nada fica guardado (o banco não vira reserva)", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    mem.falhar.add("gravar");
    const { cliente, enviados } = clienteFalso();
    const e = await enviar("Memorial.pdf", await pdf(2), cliente);
    await expect(e.concluir()).rejects.toMatchObject({ message: docs.MSG_FALHA_GUARDAR, status: 503 });
    const linha = await prisma.orcamentoIaDocumento.findUnique({ where: { id: e.id } });
    expect(linha).toMatchObject({ status: "ERRO", erro: docs.MSG_FALHA_GUARDAR, chaveArquivo: null });
    expect(await partes(e.id)).toBe(0);
    expect(mem.arquivos.size).toBe(0);
    expect(enviados).toEqual([]); // não foi à Anthropic
    // a conferência que falha (arquivo corrompido na volta) dá no mesmo
    mem.falhar.add("corromper");
    const e2 = await enviar("Memorial 2.pdf", await pdf(2), cliente);
    await expect(e2.concluir()).rejects.toMatchObject({ message: docs.MSG_FALHA_GUARDAR });
    expect(await partes(e2.id)).toBe(0);
  });

  it("reserva (armazenamento desligado): o PDF sai do banco quando a cópia na Anthropic existe; responde até a cópia vencer", async () => {
    definirArmazenamento(null);
    const { cliente, enviados } = clienteFalso();
    const e = await enviar("Termo de referência.pdf", await pdf(3), cliente);
    const d = await e.concluir();
    expect(d).toMatchObject({ status: "PRONTO", guardado: false });
    expect(enviados).toEqual(["Termo de referência.pdf"]);
    expect(await partes(e.id)).toBe(0);
    // não abre mais no navegador (nem a página citada) e a lista diz isso
    await expect(docs.arquivoDoDocumento("e1", "o1", e.id)).rejects.toMatchObject({ status: 404 });
    expect((await docs.listarDocumentos("e1", "o1"))[0]).toMatchObject({ id: e.id, guardado: false });

    // nas perguntas, a cópia vale até o último dia (sem reenviar: não há o que reenviar)
    const linha = await prisma.orcamentoIaDocumento.findUnique({ where: { id: e.id } });
    const agora = linha.iaArquivoEm.getTime();
    expect(await docs.garantirArquivoIa(linha, undefined, cliente, agora + 85 * DIA)).toBe("file_1");
    expect(enviados).toHaveLength(1);
    // vencendo: pede um envio novo, com o nome do documento e sem falar de IA
    const erro = await docs.garantirArquivoIa(linha, undefined, cliente, agora + 89.5 * DIA).catch((x) => x);
    expect(erro).toMatchObject({ message: msgArquivoNaoGuardado("Termo de referência.pdf"), status: 409 });
    expect(erro.message).not.toMatch(/\bIA\b|Anthropic/);
    // a cópia esquecida (orçamento cancelado) também
    await expect(docs.garantirArquivoIa({ ...linha, iaArquivoId: null, iaArquivoEm: null }, undefined, cliente)).rejects.toMatchObject({ status: 409 });
  });

  it("reserva sem a cópia ainda (envio à Anthropic falhou ou sem chave): as partes ficam até ela existir", async () => {
    definirArmazenamento(null);
    const falha = { files: { upload: vi.fn(async () => { throw new Error("rede"); }), delete: vi.fn() } } as any;
    const e = await enviar("Edital.pdf", await pdf(2), falha);
    expect(await e.concluir()).toMatchObject({ status: "PRONTO", guardado: true });
    expect(await partes(e.id)).toBe(1);
    // na pergunta seguinte a cópia é criada e o PDF sai do banco
    const { cliente, enviados } = clienteFalso();
    const linha = await prisma.orcamentoIaDocumento.findUnique({ where: { id: e.id } });
    expect(await docs.garantirArquivoIa(linha, undefined, cliente)).toBe("file_1");
    expect(enviados).toEqual(["Edital.pdf"]);
    expect(await partes(e.id)).toBe(0);
  });

  it("reserva: a planilha não vai à Anthropic e fica (até 2 MB); continua virando texto nas perguntas", async () => {
    definirArmazenamento(null);
    const { cliente, enviados } = clienteFalso();
    const e = await enviar("Quantitativos.csv", new TextEncoder().encode("item;qtd\nSplit 12000;4\n"), cliente);
    expect(await e.concluir()).toMatchObject({ status: "PRONTO", guardado: true });
    expect(enviados).toEqual([]);
    expect(await partes(e.id)).toBe(1);
    const linha = await prisma.orcamentoIaDocumento.findUnique({ where: { id: e.id } });
    expect((await docs.textoDaPlanilha(linha))?.texto).toContain("Split 12000");
  });

  it("envio abandonado (24 h em ENVIANDO, de qualquer empresa): as partes saem e o documento mostra o que houve", async () => {
    definirArmazenamento(null);
    const velho = await prisma.orcamentoIaDocumento.create({ data: {
      empresaId: "e2", orcamentoId: "o9", nome: "Planta.pdf", mime: "application/pdf", tamanho: 9_000_000, criadoEm: new Date(Date.now() - 25 * 3600 * 1000),
      partes: { create: [{ ordem: 0, bytes: Buffer.alloc(1000) }] },
    } });
    const recente = await prisma.orcamentoIaDocumento.create({ data: {
      empresaId: "e1", orcamentoId: "o1", nome: "Subindo agora.pdf", mime: "application/pdf", tamanho: 9_000_000, criadoEm: new Date(Date.now() - 3600 * 1000),
      partes: { create: [{ ordem: 0, bytes: Buffer.alloc(1000) }] },
    } });
    // um envio novo dispara a limpeza
    await docs.iniciarDocumento({ empresaId: "e1", orcamentoId: "o1", usuarioId: "uAna", nome: "Novo.pdf", tamanho: 1000 });
    expect(await prisma.orcamentoIaDocumento.findUnique({ where: { id: velho.id } })).toMatchObject({ status: "ERRO", erro: docs.MSG_ENVIO_INTERROMPIDO });
    expect(await partes(velho.id)).toBe(0);
    // o que está subindo agora não é tocado
    expect(await prisma.orcamentoIaDocumento.findUnique({ where: { id: recente.id } })).toMatchObject({ status: "ENVIANDO" });
    expect(await partes(recente.id)).toBe(1);
  });

  it("envio com erro (arquivo recusado): as partes saem na hora", async () => {
    definirArmazenamento(null);
    const e = await enviar("planta.pdf", new TextEncoder().encode("AC1032 não é PDF"));
    await expect(e.concluir()).rejects.toMatchObject({ status: 400 });
    expect(await partes(e.id)).toBe(0);
  });
});
