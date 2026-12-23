/**
 * IMPORTAÇÕES — a fila única dos documentos de despesa, com o servidor e as rotas reais num PostgreSQL real (a leitura
 * de PDF e foto é substituída só na chamada à IA):
 *  - enviar: XML da NF-e, PDF e foto; o resto recusado; o mesmo arquivo não entra duas vezes; empresa da sessão;
 *  - ler: XML sem IA; PDF com a IA só com o módulo Frivo IA; sem ele (ou com falha), fica para preencher à mão;
 *  - a tela: contagem das abas, a regra de automação da conciliação, o fornecedor do cadastro e o que vai para a conta;
 *  - lançar: fornecedor criado pelo CNPJ, categoria da regra, o arquivo como anexo da conta; nunca duas contas;
 *  - lote: lançar (o que falta valor fica na fila com o motivo), descartar e restaurar; permissão e outra empresa.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/importacoes-fila-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_importacoes_fila_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const XML_4800 = readFileSync(path.join(__dirname, "fixtures/nfe/nfe-4800-refrigas.xml"), "utf8");
const PDF = (marca: string) => new TextEncoder().encode(`%PDF-1.4\n% ${marca}\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n`);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const ia = vi.hoisted(() => ({ chamadas: 0, falha: null as null | { msg: string; status: number }, leitura: null as any }));
vi.mock("@/lib/importacoes/ler-lancamentos-ia", async (original) => {
  const mod = await original<typeof import("@/lib/importacoes/ler-lancamentos-ia")>();
  const { receitaDaDespesa } = await import("@/lib/importacoes/lancamentos");
  const { ErroDocumento } = await import("@/lib/financeiro/documento-despesa");
  return {
    ...mod,
    lerLancamentosComIa: vi.fn(async () => {
      ia.chamadas++;
      if (ia.falha) throw new ErroDocumento(ia.falha.msg, ia.falha.status);
      return { lancamentos: [{ lado: "DESPESA", pagina: 1, leituras: { despesa: ia.leitura, receita: receitaDaDespesa(ia.leitura) } }], uso: { entrada: 10, saida: 5, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "modelo-teste" };
    }),
  };
});
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const LANCA = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
const VE = montarPermissoes({ financeiro: ["visualizar"] });
const logar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, empresaNome: "x", role: "OPERADOR", permissoes } };
};

async function chamar(rota: string, metodo: string, o: { params?: Record<string, string>; corpo?: unknown; arquivos?: { nome: string; bytes: Uint8Array }[] } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  let init: RequestInit = { method: metodo };
  if (o.arquivos) {
    const form = new FormData();
    for (const a of o.arquivos) form.append("arquivo", new File([a.bytes as Uint8Array<ArrayBuffer>], a.nome));
    init = { method: metodo, body: form };
  } else if (o.corpo !== undefined) init = { method: metodo, body: JSON.stringify(o.corpo), headers: { "Content-Type": "application/json" } };
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", init as any), { params: Promise.resolve(o.params ?? {}) });
  const texto = await res.text();
  return { status: res.status, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}

const leituraBoleto = (o: Record<string, unknown> = {}) => ({
  origem: "ia", tipo: "BOLETO", fornecedorDocumento: "11444777000161", fornecedorNome: "NUVEMCONTA SISTEMAS LTDA", numeroDocumento: "88231",
  dataEmissao: "2026-12-13", valor: 412.9, vencimento: "2026-12-16", parcelas: [], linhaDigitavel: null, codigoBarras: null, chaveNfe: null,
  destinatarioDocumento: null, fornecedorTelefone: null, fornecedorEmail: null, fornecedorEndereco: null, duvidosos: [], ...o,
});

describe.skipIf(!URL_PG)("Importações: a fila única (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/importacoes/servidor");
  const enviar = (arquivos: { nome: string; bytes: Uint8Array }[]) => chamar("contas-pagar/importacoes", "POST", { arquivos });
  const ler = (id: string) => chamar("contas-pagar/importacoes/[id]/ler", "POST", { params: { id } });
  const doc = (id: string) => prisma.documentoImportado.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/importacoes/servidor");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: "12345678000190", email: "a@x.com" },
      { id: "e2", nome: "Outra Ltda", cnpj: "98765432000110", email: "b@x.com" },
    ] });
    // e1 com o Frivo IA (vem desligado); e2 sem ele: PDF e foto ficam para preencher à mão
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: false }] });
    await prisma.usuario.createMany({ data: ["e1", "e2"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x" })) });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cat-sist", empresaId: "e1", nome: "Sistemas e assinaturas", tipo: "DESPESA" },
      { id: "cat-gas", empresaId: "e1", nome: "Gás refrigerante", tipo: "DESPESA" },
      { id: "cat-e2", empresaId: "e2", nome: "Da outra", tipo: "DESPESA" },
    ] });
    await prisma.fornecedor.create({ data: { id: "f-refrigas", empresaId: "e1", nome: "Refrigas Distribuidora", documento: "33.444.555/0001-62" } });
    // A regra da conciliação (despesa): "nuvemconta" → Sistemas e assinaturas
    await prisma.conciliacaoAutomacao.create({ data: { id: "r1", empresaId: "e1", tipo: "DESPESA", texto: "Nuvemconta Sistemas", categoriaId: "cat-sist" } });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { ia.chamadas = 0; ia.falha = null; ia.leitura = leituraBoleto(); });

  it("enviar: permissão; XML da NF-e, PDF e foto entram; o resto é recusado; o mesmo arquivo não entra duas vezes", async () => {
    logar(VE);
    expect((await enviar([{ nome: "a.pdf", bytes: PDF("a") }])).status).toBe(403);
    logar(LANCA);
    const r = await enviar([
      { nome: "nfe-4800.xml", bytes: new TextEncoder().encode(XML_4800) },
      { nome: "boleto-nuvem.pdf", bytes: PDF("nuvem") },
      { nome: "../../cupom.png", bytes: PNG },
      { nome: "planilha.xlsx", bytes: new Uint8Array([0x50, 0x4b, 3, 4]) },
      { nome: "outro.xml", bytes: new TextEncoder().encode("<html><body/></html>") },
    ]);
    expect(r.status).toBe(201);
    expect(r.json.recebidos.map((x: any) => x.nome)).toEqual(["nfe-4800.xml", "boleto-nuvem.pdf", "cupom.png"]);
    expect(r.json.recusados).toEqual([
      { nome: "planilha.xlsx", erro: "Envie o XML da nota, o PDF ou a foto do documento." },
      { nome: "outro.xml", erro: "Este XML não é de uma NF-e nem de uma NFS-e." },
    ]);
    const [xml, pdf, png] = await Promise.all(r.json.recebidos.map((x: any) => doc(x.id)));
    expect([xml.tipo, pdf.tipo, png.tipo]).toEqual(["application/xml", "application/pdf", "image/png"]);
    expect(pdf).toMatchObject({ empresaId: "e1", situacao: "PENDENTE", origem: "UPLOAD", criadoPorId: "u-e1", leitura: null });
    // De novo o mesmo PDF: volta como repetido, sem linha nova
    const de = await enviar([{ nome: "copia.pdf", bytes: PDF("nuvem") }]);
    expect(de.json).toMatchObject({ recebidos: [], repetidos: [{ id: pdf.id, nome: "copia.pdf" }] });
    // Outra empresa pode ter o mesmo arquivo
    logar(LANCA, "e2");
    expect((await enviar([{ nome: "boleto.pdf", bytes: PDF("nuvem") }])).json.recebidos).toHaveLength(1);
    expect(await prisma.documentoImportado.count({ where: { empresaId: "e1" } })).toBe(3);
  });

  it("ler: XML sem IA; PDF com a IA (uso registrado); sem o módulo ou com falha, fica para preencher à mão", async () => {
    logar(LANCA);
    const [xml, pdf] = await prisma.documentoImportado.findMany({ where: { empresaId: "e1", tipo: { in: ["application/xml", "application/pdf"] } }, orderBy: { tipo: "desc" } });
    let r = await ler(xml.id);
    expect(r.json).toEqual({ lido: true, erro: null });
    expect((await doc(xml.id)).leitura).toMatchObject({ origem: "xml_nfe", tipo: "NFE", fornecedorDocumento: "33444555000162", valor: 1453, vencimento: "2026-12-05" });
    expect(ia.chamadas).toBe(0);
    r = await ler(pdf.id);
    expect(r.json).toEqual({ lido: true, erro: null });
    expect(ia.chamadas).toBe(1);
    expect(await prisma.iaUso.count({ where: { empresaId: "e1", sucesso: true } })).toBe(1);

    const png = await prisma.documentoImportado.findFirst({ where: { empresaId: "e1", tipo: "image/png" } });
    ia.falha = { msg: "Não consegui ler este documento.", status: 422 };
    r = await ler(png.id);
    expect(r.json).toEqual({ lido: false, erro: "Não consegui ler este documento." });
    expect(await doc(png.id)).toMatchObject({ leitura: null, leituraErro: "Não consegui ler este documento." });

    // e2, sem o Frivo IA: não chama a IA
    logar(LANCA, "e2");
    const outro = await prisma.documentoImportado.findFirst({ where: { empresaId: "e2" } });
    ia.chamadas = 0;
    r = await ler(outro.id);
    expect(r.json).toEqual({ lido: false, erro: srv.MSG_SEM_LEITURA });
    expect(ia.chamadas).toBe(0);
    // Documento de outra empresa: 404
    expect((await ler(pdf.id)).status).toBe(404);
  });

  it("a tela: as abas, a regra da conciliação, o fornecedor do cadastro e o que vai para a conta", async () => {
    const tela = await srv.carregarFila("e1", { aba: "pendentes" });
    expect(tela.contagem).toEqual({ pendentes: 3, lancados: 0, descartados: 0 });
    expect(tela.itens.map((i) => i.titulo).sort()).toEqual(["NUVEMCONTA SISTEMAS LTDA", "REFRIGAS DISTRIBUIDORA DE GASES LTDA", "cupom.png"]);
    const pdf = tela.itens.find((i) => i.titulo.startsWith("NUVEMCONTA"))!;
    const d = (await srv.detalheDoDocumento("e1", pdf.id))!;
    expect(d).toMatchObject({
      regra: { id: "r1", texto: "Nuvemconta Sistemas" }, fornecedor: null, bloqueio: null,
      dados: { descricao: "Boleto 88231 · Nuvemconta Sistemas Ltda", valor: 412.9, vencimento: "2026-12-16", categoriaId: "cat-sist" },
    });
    const xml = tela.itens.find((i) => i.titulo.startsWith("REFRIGAS"))!;
    expect((await srv.detalheDoDocumento("e1", xml.id))!).toMatchObject({ fornecedor: { id: "f-refrigas" }, regra: null, dados: { valor: 1453, categoriaId: null } });
    const png = tela.itens.find((i) => i.titulo === "cupom.png")!;
    expect((await srv.detalheDoDocumento("e1", png.id))!).toMatchObject({ leitura: null, bloqueio: "Falta o valor.", dados: { descricao: "", valor: null } });
    expect(await srv.detalheDoDocumento("e2", pdf.id)).toBeNull();
  });

  it("lançar: fornecedor criado pelo CNPJ, categoria da regra, o arquivo como anexo; nunca duas contas", async () => {
    logar(LANCA);
    const pdf = await prisma.documentoImportado.findFirst({ where: { empresaId: "e1", tipo: "application/pdf" } });
    const rota = "contas-pagar/importacoes/[id]/lancar";
    // Categoria de outra empresa: recusada
    let r = await chamar(rota, "POST", { params: { id: pdf.id }, corpo: { categoriaId: "cat-e2" } });
    expect(r.status).toBe(400);
    const [a, b] = await Promise.all([
      chamar(rota, "POST", { params: { id: pdf.id }, corpo: { valor: 870, descricao: "Assinatura dezembro" } }),
      chamar(rota, "POST", { params: { id: pdf.id }, corpo: {} }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const certo = a.status === 201 ? a : b;
    const conta = await prisma.contaPagar.findUnique({ where: { id: certo.json.contaId }, include: { anexos: true } });
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(1);
    expect(conta).toMatchObject({ categoriaId: "cat-sist", status: "PENDENTE", observacao: "Importado de boleto-nuvem.pdf." });
    expect(Number(conta.valorTotal)).toBe(a.status === 201 ? 870 : 412.9);
    expect(conta.anexos).toHaveLength(1);
    expect(conta.anexos[0]).toMatchObject({ nome: "boleto-nuvem.pdf", tipo: "application/pdf", conteudo: pdf.conteudo, chaveArquivo: pdf.chaveArquivo });
    const f = await prisma.fornecedor.findFirst({ where: { empresaId: "e1", documento: "11444777000161" } });
    expect(f).toMatchObject({ nome: "NUVEMCONTA SISTEMAS LTDA" });
    expect(conta.fornecedorId).toBe(f.id);
    expect(await doc(pdf.id)).toMatchObject({ situacao: "LANCADO", contaPagarId: conta.id, resolvidoPorId: "u-e1" });
    // De novo: 409
    r = await chamar(rota, "POST", { params: { id: pdf.id }, corpo: {} });
    expect([r.status, r.json.erro]).toEqual([409, "Este documento já virou conta a pagar."]);
    // A tela: Lançado, com a conta
    const lancado = await srv.detalheDoDocumento("e1", pdf.id);
    expect(lancado).toMatchObject({ situacao: "LANCADO", conta: { id: conta.id }, bloqueio: "Este documento já virou conta a pagar.", duplicadas: [] });
  });

  it("lote: lançar (o que falta valor fica com o motivo), descartar e restaurar; outra empresa não muda", async () => {
    logar(LANCA);
    const rota = "contas-pagar/importacoes/lote";
    const xml = await prisma.documentoImportado.findFirst({ where: { empresaId: "e1", tipo: "application/xml" } });
    const png = await prisma.documentoImportado.findFirst({ where: { empresaId: "e1", tipo: "image/png" } });
    let r = await chamar(rota, "POST", { corpo: { acao: "lancar", ids: [xml.id, png.id] } });
    expect(r.status).toBe(200);
    expect(r.json.resultados).toEqual([
      expect.objectContaining({ id: xml.id, ok: true }),
      { id: png.id, ok: false, erro: "Falta o valor." },
    ]);
    const contaXml = await prisma.contaPagar.findFirst({ where: { documentosImportados: { some: { id: xml.id } } }, include: { anexos: true } });
    expect(contaXml).toMatchObject({ fornecedorId: "f-refrigas", dataVencimento: new Date("2026-12-05T00:00:00Z") });
    expect(contaXml.anexos[0]).toMatchObject({ tipo: "application/xml", nome: "nfe-4800.xml" });

    r = await chamar(rota, "POST", { corpo: { acao: "descartar", ids: [png.id, xml.id] } });
    expect(r.json).toEqual({ alterados: 1 });
    expect((await doc(png.id)).situacao).toBe("DESCARTADO");
    expect((await srv.carregarFila("e1", { aba: "descartados" })).contagem).toEqual({ pendentes: 0, lancados: 2, descartados: 1 });

    logar(LANCA, "e2");
    expect((await chamar(rota, "POST", { corpo: { acao: "restaurar", ids: [png.id] } })).json).toEqual({ alterados: 0 });
    logar(VE);
    expect((await chamar(rota, "POST", { corpo: { acao: "restaurar", ids: [png.id] } })).status).toBe(403);
    logar(LANCA);
    expect((await chamar(rota, "POST", { corpo: { acao: "restaurar", ids: [png.id] } })).json).toEqual({ alterados: 1 });
    expect(await doc(png.id)).toMatchObject({ situacao: "PENDENTE", resolvidoEm: null });
  });

  it("o arquivo: abre na tela (PDF) e baixa; XML sempre como download; outra empresa 404", async () => {
    logar(VE);
    const rota = "contas-pagar/importacoes/[id]/arquivo";
    const pdf = await prisma.documentoImportado.findFirst({ where: { empresaId: "e1", tipo: "application/pdf" } });
    const mod = await import("@/app/api/contas-pagar/importacoes/[id]/arquivo/route");
    const abrir = async (id: string, q = "") => mod.GET(new NextRequest(`http://localhost/api/x${q}`), { params: Promise.resolve({ id }) });
    let res = await abrir(pdf.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^inline/);
    res = await abrir(pdf.id, "?baixar=1");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment/);
    const xml = await prisma.documentoImportado.findFirst({ where: { empresaId: "e1", tipo: "application/xml" } });
    expect((await abrir(xml.id)).headers.get("Content-Disposition")).toMatch(/^attachment/);
    logar(VE, "e2");
    expect((await chamar(rota, "GET", { params: { id: pdf.id } })).status).toBe(404);
  });

  it("anexar a uma conta que já existe: a parecida primeiro, o arquivo vira anexo, nunca duas vezes, empresa e folha", async () => {
    logar(LANCA);
    const rota = "contas-pagar/importacoes/[id]/conta";
    ia.leitura = leituraBoleto({ valor: 777, numeroDocumento: "777" });
    const id = (await enviar([{ nome: "boleto-777.pdf", bytes: PDF("777") }])).json.recebidos[0].id;
    await ler(id);
    const conta = (cid: string, extra: object = {}) => prisma.contaPagar.create({ data: { id: cid, empresaId: "e1", numero: cid.toUpperCase(), fornecedor: "Nuvemconta", fornecedorCnpj: "11444777000161", descricao: "Sistema de dezembro", valorTotal: 777, saldoRestante: 777, dataVencimento: new Date("2026-12-20T00:00:00Z"), ...extra } });
    await conta("cp-certa");
    await conta("cp-outro-valor", { valorTotal: 10, saldoRestante: 0, status: "PAGO_TOTAL" });
    await conta("cp-cancelada", { status: "CANCELADO" });
    await prisma.categoriaFinanceira.create({ data: { id: "cat-folha", empresaId: "e1", nome: "Salários", tipo: "DESPESA" } });
    await conta("cp-folha", { categoriaId: "cat-folha" });
    await conta("cp-e2", { empresaId: "e2" });
    const mod = await import("@/app/api/contas-pagar/importacoes/[id]/conta/route");
    const listar = async (q = "") => ((await (await mod.GET(new NextRequest(`http://localhost/api/x?q=${q}`), { params: Promise.resolve({ id }) })).json()) as any).contas as any[];
    const contas = await listar();
    expect(contas[0]).toMatchObject({ id: "cp-certa", parecida: true, valor: 777, vencimento: "2026-12-20" });
    expect(contas.find((c) => c.id === "cp-outro-valor")).toMatchObject({ paga: true, parecida: false });
    for (const fora of ["cp-cancelada", "cp-folha", "cp-e2"]) expect(contas.map((c) => c.id)).not.toContain(fora);
    expect((await listar("cp-outro")).map((c) => c.id)).toEqual(["cp-outro-valor"]);

    const anexar = (contaId: string) => chamar(rota, "POST", { params: { id }, corpo: { contaId } });
    expect((await anexar("cp-e2")).status).toBe(404);
    expect((await anexar("cp-folha")).status).toBe(404);
    expect((await anexar("cp-cancelada")).status).toBe(409);
    logar(VE);
    expect((await anexar("cp-certa")).status).toBe(403);
    logar(LANCA, "e2");
    expect((await anexar("cp-e2")).status).toBe(404);
    logar(LANCA);
    // Dois pedidos juntos: um só anexa
    const rs = await Promise.all([anexar("cp-certa"), anexar("cp-certa")]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const c = await prisma.contaPagar.findUnique({ where: { id: "cp-certa" }, include: { anexos: true } });
    expect(c.anexos.map((a: any) => a.nome)).toEqual(["boleto-777.pdf"]);
    expect(Number(c.valorTotal)).toBe(777);
    expect(await doc(id)).toMatchObject({ situacao: "LANCADO", contaPagarId: "cp-certa", resolvidoPorId: "u-e1" });
  });

  it("Mais campos: competência, forma, conta e centro trocados na tela vão para a conta; de outra empresa, recusa", async () => {
    logar(LANCA);
    await prisma.contaBancaria.create({ data: { id: "cb-1", empresaId: "e1", nome: "Caixa" } });
    await prisma.contaBancaria.create({ data: { id: "cb-e2", empresaId: "e2", nome: "Da outra" } });
    await prisma.centroCusto.create({ data: { id: "cc-1", empresaId: "e1", nome: "Obras" } });
    ia.leitura = leituraBoleto({ valor: 55, numeroDocumento: "55" });
    const id = (await enviar([{ nome: "boleto-55.pdf", bytes: PDF("55") }])).json.recebidos[0].id;
    await ler(id);
    expect(await srv.detalheDoDocumento("e1", id)).toMatchObject({ categoriaDe: "regra", padroes: { competencia: "2026-12-13" } });
    const lancar = (corpo: object) => chamar("contas-pagar/importacoes/[id]/lancar", "POST", { params: { id }, corpo });
    expect((await lancar({ contaBancariaId: "cb-e2" })).status).toBe(400);
    expect((await lancar({ formaPagamento: "INVENTADA" })).status).toBe(400);
    const r = await lancar({ competencia: "2026-11-30", formaPagamento: "PIX", contaBancariaId: "cb-1", centroCustoId: "cc-1" });
    expect(r.status).toBe(201);
    expect(await prisma.contaPagar.findUnique({ where: { id: r.json.contaId } })).toMatchObject({
      dataCompetencia: new Date("2026-11-30T00:00:00Z"), formaPagamento: "PIX", contaBancariaId: "cb-1", centroCustoId: "cc-1",
    });
  });
});
