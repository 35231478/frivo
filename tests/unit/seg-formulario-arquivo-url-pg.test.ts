/**
 * SEG-23 (varredura de segurança 18/12) — o campo de texto/assinatura do formulário do equipamento aceitava um endereço.
 *
 * Antes: `responderFormulario` (rota REST da execução e a operação "formulario" da sincronização do app) gravava em
 * `arquivoUrl` qualquer texto fora do campo FOTO. No campo ASSINATURA o app manda o nome digitado, e o relatório do
 * cliente mostra esse valor como a imagem da assinatura: um "https://..." ali fazia o navegador do cliente buscar a
 * imagem fora (rastreio) e um "/api/..." chamava uma rota do sistema. Agora, fora da FOTO, um endereço (ou um texto
 * acima de 300 caracteres) volta 400 e nada é gravado. O nome de quem assina continua sendo aceito como antes.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-formulario-arquivo-url-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg23_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!URL_PG)("SEG-23 — endereço no campo de texto/assinatura do formulário (PostgreSQL real)", () => {
  let prisma: any;
  let responderFormulario: typeof import("@/lib/execucao/acoes").responderFormulario;

  const ctx = () => ({
    ok: true as const, empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "t1" },
    atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOsId: "tos1", tecnicoId: "t1", ordemServico: { id: "o1", clienteId: "c1", unidadeId: "un1" } },
    vinculo: { id: "v1", feito: false, equipamento: { id: "eq1", tipoEquipamentoId: "te1" } }, canal: "app" as const,
  });
  const responder = (campoId: string, arquivoUrl: string) =>
    responderFormulario(ctx() as any, { formularioId: "f1", campoId, resposta: arquivoUrl, arquivoUrl });
  const gravado = (campoId: string) =>
    prisma.respostaFormularioEquipamento.findFirst({ where: { atividadeId: "a1", equipamentoId: "eq1", campoId }, select: { resposta: true, arquivoUrl: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ responderFormulario } = await import("@/lib/execucao/acoes"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@ficticio.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Teste", cpf: "1", telefone: "1", email: "uT@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split (fictício)" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "Modelo" } });
    await prisma.tipoOs.create({ data: { id: "tos1", empresaId: "e1", nome: "Preventiva" } });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "o1", tecnicoId: "t1", titulo: "Preventiva", tipoOsId: "tos1" } });
    await prisma.atividadeEquipamento.create({ data: { id: "v1", atividadeId: "a1", equipamentoId: "eq1" } });
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "Checklist (fictício)" } });
    await prisma.formularioCampo.createMany({ data: [
      { id: "cAss", formularioId: "f1", label: "Assinatura do responsável", tipo: "ASSINATURA" },
      { id: "cTxt", formularioId: "f1", label: "Observação", tipo: "TEXTO_CURTO" },
      { id: "cImgs", formularioId: "f1", label: "Fotos do serviço", tipo: "MULTIPLAS_IMAGENS" },
      { id: "cDoc", formularioId: "f1", label: "Laudo", tipo: "DOCUMENTO" },
      { id: "cFone", formularioId: "f1", label: "Telefone do responsável", tipo: "TELEFONE" },
    ] });
    await prisma.formTypeMapping.create({ data: { empresaId: "e1", tipoOsId: "tos1", tipoEquipamentoId: "te1", formularioTemplateId: "f1" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("assinatura com endereço externo, data:, javascript:, caminho do sistema ou '//': 400 e nada gravado", async () => {
    for (const v of ["https://rastreio.exemplo/p.png", "HTTP://rastreio.exemplo/p.png", "//rastreio.exemplo/p.png", "/api/clientes", " javascript:alert(1)", "data:image/png;base64,AAAA", "blob:https://x.exemplo/1"]) {
      const r = await responder("cAss", v);
      expect(r.ok, v).toBe(false);
      if (!r.ok) expect(r.status, v).toBe(400);
    }
    expect(await gravado("cAss")).toBeNull();
  });

  it("campo de texto com endereço ou texto acima de 300 caracteres: 400 e nada gravado", async () => {
    for (const v of ["https://rastreio.exemplo/p.png", "x".repeat(301)]) {
      const r = await responder("cTxt", v);
      expect(r.ok, v.slice(0, 40)).toBe(false);
    }
    expect(await gravado("cTxt")).toBeNull();
  });

  it("o nome de quem assina continua sendo gravado (inclusive com ':' no meio)", async () => {
    const r = await responder("cAss", "Dr: Maria Souza");
    expect(r.ok).toBe(true);
    expect(await gravado("cAss")).toEqual({ resposta: "Dr: Maria Souza", arquivoUrl: "Dr: Maria Souza" });
    const r2 = await responder("cAss", "Maria Souza");
    expect(r2.ok).toBe(true);
    expect((await gravado("cAss"))?.arquivoUrl).toBe("Maria Souza");
    expect(await prisma.atividadeEquipamento.findUnique({ where: { id: "v1" }, select: { feito: true } })).toEqual({ feito: true });
  });

  // Formulários, modelo único (passo 3): os tipos novos também são conferidos no servidor
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const PDF = "data:application/pdf;base64,JVBERi0xLjQKJSVFT0Y=";
  const enviar = (campoId: string, resposta: string, arquivoUrl?: string) =>
    responderFormulario(ctx() as any, { formularioId: "f1", campoId, resposta, arquivoUrl });

  it("múltiplas imagens: lista de 1 a 6 imagens; endereço, lista vazia ou mais de 6 é recusado", async () => {
    for (const v of ["https://rastreio.exemplo/p.png", "[]", JSON.stringify(Array(7).fill(PNG)), JSON.stringify(["https://rastreio.exemplo/p.png"]), PNG]) {
      const r = await enviar("cImgs", "1 imagem", v);
      expect(r.ok, v.slice(0, 40)).toBe(false);
    }
    expect(await gravado("cImgs")).toBeNull();
    expect((await enviar("cImgs", "2 imagens", JSON.stringify([PNG, PNG]))).ok).toBe(true);
    expect(JSON.parse((await gravado("cImgs"))!.arquivoUrl)).toHaveLength(2);
  });

  it("documento: PDF ou imagem; endereço ou outro tipo é recusado", async () => {
    for (const v of ["https://rastreio.exemplo/laudo.pdf", "data:text/html;base64,PGgxPng8L2gxPg=="]) {
      expect((await enviar("cDoc", "laudo.pdf", v)).ok, v.slice(0, 40)).toBe(false);
    }
    expect(await gravado("cDoc")).toBeNull();
    expect((await enviar("cDoc", "laudo.pdf", PDF)).ok).toBe(true);
    expect(await gravado("cDoc")).toMatchObject({ resposta: "laudo.pdf" });
  });

  it("assinatura desenhada: PNG do quadro é gravado com o nome; outro arquivo é recusado", async () => {
    const antes = await gravado("cAss");
    for (const v of ["data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PGgxPg==", "data:image/png;base64,iVBORw0KGgoA" + "A".repeat(420_000)]) {
      expect((await enviar("cAss", "Maria Souza", v)).ok, v.slice(0, 40)).toBe(false);
    }
    expect(await gravado("cAss")).toEqual(antes);
    expect((await enviar("cAss", "Maria Souza", PNG)).ok).toBe(true);
    expect(await gravado("cAss")).toEqual({ resposta: "Maria Souza", arquivoUrl: PNG });
  });

  it("telefone: inválido é recusado; válido é gravado formatado", async () => {
    const r = await enviar("cFone", "1234");
    expect(r.ok).toBe(false);
    expect(await gravado("cFone")).toBeNull();
    expect((await enviar("cFone", "62987654321")).ok).toBe(true);
    expect((await gravado("cFone"))?.resposta).toBe("(62) 98765-4321");
  });
});
