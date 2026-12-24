/**
 * NOTAS RECEBIDAS PR4 — Gerar compra, Vincular e Reprocessar pela chave da NF-e recebida, com o servidor e as rotas
 * reais num PostgreSQL real (o PlugNotas é substituído só nas funções de rede):
 *  - Gerar compra: Estoque › gerenciar e o módulo Estoque; empresa da sessão; resumo e cancelada recusados; vira nota de
 *    compra pelo mesmo importador do XML manual (fornecedor, itens, categoria "Nota de compra"); nunca duas;
 *  - a mesma NF-e importada à mão: o Gerar só liga; o XML à mão depois liga sozinho; a busca liga a que já era compra;
 *  - descartar a nota de compra devolve a NF-e para "A informar"; a NF-e com compra não se vincula a uma conta;
 *  - Vincular a NF-e sem compra a uma conta a pagar;
 *  - Reprocessar pela chave: Financeiro › Fiscal; chaves válidas (até 18); busca das NF-e ligada; erro do PlugNotas.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/notas-recebidas-compra-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_notas_recebidas_compra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const fixture = (nome: string) => readFileSync(path.join(__dirname, "fixtures/nfe", nome), "utf8");

const CNPJ_E1 = "12345678000190"; // o destinatário das NF-e de exemplo
const K4610 = "35261111222333000181550010000046101000046103";
const K4800 = "35261133444555000162550010000048001000336004";
const K4855 = "35261133444555000162550010000048551000339850";
const XML_4800 = fixture("nfe-4800-refrigas.xml");
/** Uma chave válida do mesmo emitente da 4800, e o XML dela (o de exemplo com a chave trocada) */
async function outraNfe(numero: number) {
  const { dvChave } = await import("@/lib/compras/nfe");
  const base = `352611334445550001625500100${String(numero).padStart(7, "0")}1${String(numero).padStart(8, "0")}`;
  const chave = base + dvChave(base);
  return { chave, xml: XML_4800.replaceAll(K4800, chave) };
}

const pn = vi.hoisted(() => ({
  destinadas: [] as unknown[],
  xmls: {} as Record<string, string>,
  falhaSincronizar: null as null | { status: number; msg: string },
  chamadas: [] as string[],
}));
vi.mock("@/lib/nfse/plugnotas", async (original) => {
  const mod = await original<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...mod,
    ambienteDisponivel: () => true,
    listarNfseRecebidas: vi.fn(async () => ({ notas: [], proxima: null })),
    listarNfeDestinadas: vi.fn(async () => ({ notas: pn.destinadas, proxima: null })),
    baixarNfeRecebida: vi.fn(async (_amb: string, tipo: string, chave: string) => {
      const xml = pn.xmls[chave];
      if (!xml) throw new mod.ErroPlugNotas("XML da nota ainda não disponível", 422);
      return { bytes: new TextEncoder().encode(xml), contentType: tipo === "pdf" ? "application/pdf" : "application/xml" };
    }),
    consultarManifestacaoNfe: vi.fn(async () => null),
    sincronizarNfeDestinadas: vi.fn(async (amb: string, cnpj: string, chaves: string[]) => {
      pn.chamadas.push(`sincronizar ${amb} ${cnpj} ${chaves.join(",")}`);
      if (pn.falhaSincronizar) throw new mod.ErroPlugNotas(pn.falhaSincronizar.msg, pn.falhaSincronizar.status);
      return "protocolo-1";
    }),
  };
});
vi.mock("@/lib/nfse/emitente-server", async (original) => ({ ...(await original<typeof import("@/lib/nfse/emitente-server")>()), ligarBuscaRecebidasNoEmitente: vi.fn(async () => {}) }));

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const ESTOQUE = montarPermissoes({ estoque: ["visualizar", "gerenciar"], financeiro: ["visualizar"] });
const LANCA = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const logar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, empresaNome: "x", role: "OPERADOR", permissoes } };
};

async function chamar(rota: string, metodo: string, o: { params?: Record<string, string>; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, ...(o.corpo !== undefined ? { body: JSON.stringify(o.corpo), headers: { "Content-Type": "application/json" } } : {}),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const texto = await res.text();
  return { status: res.status, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}

describe.skipIf(!URL_PG)("Notas recebidas PR4: Gerar compra, Vincular e Reprocessar pela chave (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/notas-recebidas/servidor");
  const AGORA = new Date("2026-12-21T15:00:00Z");
  const recebida = (chave: string, empresaId = "e1") => prisma.notaRecebida.findFirst({ where: { empresaId, chave } });
  const criarRecebida = (chave: string, o: Record<string, unknown> = {}) => prisma.notaRecebida.create({ data: {
    empresaId: "e1", tipo: "NFE", chave, ambiente: "HOMOLOGACAO", emitenteCnpj: chave.slice(6, 20), emitenteNome: "REFRIGAS DISTRIBUIDORA DE GASES LTDA",
    numero: String(Number(chave.slice(25, 34))), serie: "1", dataEmissao: new Date("2026-11-05T12:30:00Z"), valor: 1453, xml: null, xmlCompleto: false, ...o,
  } });
  const rotaCompra = "fiscal/recebidas/[id]/compra";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/notas-recebidas/servidor");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: CNPJ_E1, email: "a@x.com" },
      { id: "e2", nome: "Outra Ltda", cnpj: "98765432000110", email: "b@x.com" },
      { id: "e3", nome: "Sem Estoque Ltda", cnpj: "11222333000181", email: "c@x.com" },
    ] });
    await prisma.empresaModulo.create({ data: { empresaId: "e3", modulo: "estoque", ativo: false } });
    await prisma.usuario.createMany({ data: ["e1", "e2", "e3"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x" })) });
    const valido = new Date("2027-10-01T00:00:00Z");
    await prisma.empresaFiscal.createMany({ data: [
      { empresaId: "e1", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E1, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c1", certificadoValidoAte: valido,
        status: "ATIVO", recebidasAtiva: true, recebidasAtivadaEm: new Date("2026-12-01T12:00:00Z"), recebidasNfeEm: new Date("2026-12-01T12:00:00Z") },
      // e2: a busca ligada antes do PR3 (sem a NF-e)
      { empresaId: "e2", ambiente: "HOMOLOGACAO", emitenteCnpj: "98765432000110", emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c2", certificadoValidoAte: valido,
        status: "ATIVO", recebidasAtiva: true },
    ] });
    await prisma.categoriaFinanceira.create({ data: { id: "cat-nota", empresaId: "e1", nome: "Nota de compra", tipo: "DESPESA" } });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "NOTA_COMPRA", categoriaId: "cat-nota" } });
    await prisma.contaPagar.create({ data: {
      id: "cp-livre", empresaId: "e1", numero: "CP-910", fornecedor: "Frigelar", fornecedorCnpj: "11222333000181",
      descricao: "Peças", valorTotal: 829.1, saldoRestante: 829.1, status: "PENDENTE", dataVencimento: new Date("2026-11-20T12:00:00Z"),
    } });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { pn.chamadas = []; pn.falhaSincronizar = null; pn.destinadas = []; });

  it("Gerar compra: permissão, módulo, empresa, resumo e cancelada; vira nota de compra com itens; nunca duas", async () => {
    const n4800 = await criarRecebida(K4800, { xml: XML_4800, xmlCompleto: true });
    const resumo = await criarRecebida(K4610, { emitenteNome: "FRIGELAR", numero: "4610", valor: 829.1 });
    const cancelada = await criarRecebida(K4855, { xml: fixture("nfe-4855-refrigas.xml"), xmlCompleto: true, situacaoFiscal: "CANCELADA", numero: "4855" });

    logar(FISCAL);
    expect((await chamar(rotaCompra, "POST", { params: { id: n4800.id } })).status).toBe(403);
    logar(ESTOQUE, "e2");
    expect((await chamar(rotaCompra, "POST", { params: { id: n4800.id } })).status).toBe(404);
    logar(ESTOQUE, "e3");
    let r = await chamar(rotaCompra, "POST", { params: { id: n4800.id } });
    expect([r.status, r.json.erro]).toEqual([403, "O módulo Estoque está desligado para esta empresa. Ligue em Configurações para usar de novo."]);

    logar(ESTOQUE);
    r = await chamar(rotaCompra, "POST", { params: { id: resumo.id } });
    expect([r.status, r.json.erro]).toEqual([409, "O XML completo ainda não chegou da SEFAZ."]);
    r = await chamar(rotaCompra, "POST", { params: { id: cancelada.id } });
    expect([r.status, r.json.erro]).toEqual([409, "A nota foi cancelada pelo emitente."]);
    expect(await prisma.notaCompra.count()).toBe(0);

    r = await chamar(rotaCompra, "POST", { params: { id: n4800.id } });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ nova: true, fornecedor: "REFRIGAS DISTRIBUIDORA DE GASES LTDA" });
    const compra = await prisma.notaCompra.findFirst({ where: { empresaId: "e1", chaveAcesso: K4800 }, include: { itens: true, fornecedor: true } });
    expect(compra).toMatchObject({ id: r.json.notaCompraId, numero: "4800", status: "IMPORTADA", categoriaId: "cat-nota" });
    expect(compra.itens.length).toBeGreaterThan(0);
    expect(compra.fornecedor.documento).toBe("33444555000162");
    expect(await recebida(K4800)).toMatchObject({ situacao: "IMPORTADA", notaCompraId: compra.id });

    // De novo, e o Vincular: a nota já tem compra
    r = await chamar(rotaCompra, "POST", { params: { id: n4800.id } });
    expect([r.status, r.json.erro]).toEqual([409, "Esta nota já tem nota de compra."]);
    logar(LANCA);
    r = await chamar("fiscal/recebidas/[id]/vincular", "POST", { params: { id: n4800.id }, corpo: { contaPagarId: "cp-livre" } });
    expect([r.status, r.json.erro]).toEqual([409, "Esta nota já tem nota de compra."]);
    expect(await prisma.notaCompra.count()).toBe(1);

    // A tela: a situação, o link da compra e o motivo no Gerar compra
    const tela = await srv.carregarRecebidas("e1", { periodo: "todos", tipo: "nfe" }, AGORA);
    const linha = tela.notas.find((x) => x.numero === "4800")!;
    expect(linha).toMatchObject({ situacao: "IMPORTADA", compra: { id: compra.id, situacao: "Importada" }, bloqueioCompra: "Esta nota já tem nota de compra.", parecidas: [] });
    expect(tela.notas.find((x) => x.numero === "4610")!.bloqueioCompra).toBe("O XML completo ainda não chegou da SEFAZ.");
  });

  it("duas chamadas ao mesmo tempo: uma nota de compra só, as duas ligadas a ela", async () => {
    const { chave, xml } = await outraNfe(5001);
    const n = await criarRecebida(chave, { xml, xmlCompleto: true });
    logar(ESTOQUE);
    const [a, b] = await Promise.all([chamar(rotaCompra, "POST", { params: { id: n.id } }), chamar(rotaCompra, "POST", { params: { id: n.id } })]);
    expect(await prisma.notaCompra.count({ where: { chaveAcesso: chave } })).toBe(1);
    const compra = await prisma.notaCompra.findFirst({ where: { chaveAcesso: chave } });
    // Uma cria; a outra liga à mesma (ou recusa porque já ligou)
    expect([a.status, b.status]).toContain(201);
    for (const r of [a, b]) if (r.status === 201) expect(r.json.notaCompraId).toBe(compra.id);
    expect((await recebida(chave)).notaCompraId).toBe(compra.id);
  });

  it("a mesma NF-e importada à mão: o Gerar só liga, o XML à mão depois liga sozinho, e a busca chega ligada", async () => {
    const { importarNota } = await import("@/lib/compras/notas");
    // 1) A compra já existia (importada à mão) e a nota recebida chegou sem a ligação
    const antes = await outraNfe(5002);
    const manual = await importarNota({ empresaId: "e1", usuarioId: "u-e1", xml: antes.xml });
    const n = await criarRecebida(antes.chave, { xml: antes.xml, xmlCompleto: true });
    logar(ESTOQUE);
    const r = await chamar(rotaCompra, "POST", { params: { id: n.id } });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ nova: false, notaCompraId: manual.nota.id });
    expect(await recebida(antes.chave)).toMatchObject({ situacao: "IMPORTADA", notaCompraId: manual.nota.id });

    // 2) A nota recebida primeiro ("A informar"); o XML importado à mão depois, pela rota de Notas fiscais de compra, liga
    const depois = await outraNfe(5003);
    await criarRecebida(depois.chave);
    const imp = await chamar("compras/notas", "POST", { corpo: { xml: depois.xml } });
    expect(imp.status).toBe(201);
    expect(await recebida(depois.chave)).toMatchObject({ situacao: "IMPORTADA", notaCompraId: imp.json.nota.id });

    // 3) Importada à mão antes de a busca trazer: a nota recebida já chega ligada
    const busca = await outraNfe(5004);
    const compra = await importarNota({ empresaId: "e1", usuarioId: "u-e1", xml: busca.xml });
    pn.xmls[busca.chave] = busca.xml;
    pn.destinadas = [{ chave: busca.chave, status: "CONCLUIDO", dataEmissao: "2026-12-10T10:00:00-03:00", total: { valorNfe: 1453 },
      emitente: { cpfCnpj: "33444555000162", razaoSocial: "REFRIGAS" }, xmlCompleto: true, destinatario: { cpfCnpj: CNPJ_E1 } }];
    vi.useFakeTimers({ now: AGORA, toFake: ["Date"] });
    try { await srv.buscarRecebidas("e1"); } finally { vi.useRealTimers(); }
    expect(await recebida(busca.chave)).toMatchObject({ situacao: "IMPORTADA", notaCompraId: compra.nota.id, fornecedorId: compra.fornecedor.id });
  });

  it("descartar a nota de compra devolve a NF-e para A informar (e o Gerar volta)", async () => {
    const { descartarNota } = await import("@/lib/compras/notas");
    const { chave, xml } = await outraNfe(5005);
    const n = await criarRecebida(chave, { xml, xmlCompleto: true });
    logar(ESTOQUE);
    const r = await chamar(rotaCompra, "POST", { params: { id: n.id } });
    await descartarNota({ empresaId: "e1", usuarioId: "u-e1", id: r.json.notaCompraId, motivo: "Importada por engano" });
    const linha = (await srv.carregarRecebidas("e1", { periodo: "todos", tipo: "nfe", q: Number(chave.slice(25, 34)).toString() }, AGORA)).notas[0];
    expect(linha).toMatchObject({ situacao: "A_INFORMAR", compra: null, bloqueioCompra: null });
    expect((await chamar(rotaCompra, "POST", { params: { id: n.id } })).status).toBe(201);
  });

  it("Vincular a NF-e sem compra a uma conta a pagar", async () => {
    logar(LANCA);
    const n = await recebida(K4610);
    const r = await chamar("fiscal/recebidas/[id]/vincular", "POST", { params: { id: n.id }, corpo: { contaPagarId: "cp-livre" } });
    expect(r.status).toBe(200);
    expect(await recebida(K4610)).toMatchObject({ situacao: "VINCULADA", contaPagarId: "cp-livre" });
    const linha = (await srv.carregarRecebidas("e1", { periodo: "todos", tipo: "nfe" }, AGORA)).notas.find((x) => x.numero === "4610")!;
    expect(linha).toMatchObject({ situacao: "VINCULADA", conta: { numero: "CP-910" }, bloqueioCompra: "Esta nota já está ligada a uma conta a pagar." });
  });

  it("Reprocessar pela chave: permissão, chaves, busca das NF-e ligada, PlugNotas", async () => {
    const rota = "fiscal/recebidas/reprocessar";
    logar(LANCA);
    expect((await chamar(rota, "POST", { corpo: { chaves: K4800 } })).status).toBe(403);
    logar(FISCAL);
    let r = await chamar(rota, "POST", { corpo: { chaves: `${K4800}\n1234` } });
    expect([r.status, r.json.erro]).toEqual([400, "Esta chave não é de uma NF-e válida: 1234"]);
    r = await chamar(rota, "POST", { corpo: { chaves: "  " } });
    expect([r.status, r.json.erro]).toEqual([400, "Cole pelo menos uma chave de acesso de 44 números."]);
    const muitas = await Promise.all(Array.from({ length: 19 }, (_, i) => outraNfe(6000 + i)));
    r = await chamar(rota, "POST", { corpo: { chaves: muitas.map((m) => m.chave).join("\n") } });
    expect([r.status, r.json.erro]).toEqual([400, "Envie até 18 chaves por vez."]);
    logar(FISCAL, "e2");
    r = await chamar(rota, "POST", { corpo: { chaves: K4800 } });
    expect([r.status, r.json.erro]).toEqual([409, "A busca das NF-e ainda não está ligada. Clique em Atualizar lista e tente de novo."]);
    expect(pn.chamadas).toEqual([]);

    // Com espaços e pontos, repetida: vai uma vez cada
    logar(FISCAL);
    const formatada = K4610.replace(/(\d{4})/g, "$1 ");
    r = await chamar(rota, "POST", { corpo: { chaves: `${formatada}\n${K4610}\n${muitas[0].chave}` } });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ enviadas: 2, jaNaLista: 1, protocolo: "protocolo-1" });
    expect(pn.chamadas).toEqual([`sincronizar HOMOLOGACAO ${CNPJ_E1} ${K4610},${muitas[0].chave}`]);

    pn.falhaSincronizar = { status: 400, msg: "Certificado vencido para a empresa" };
    r = await chamar(rota, "POST", { corpo: { chaves: K4800 } });
    expect([r.status, r.json.erro]).toEqual([422, "Certificado vencido para a empresa"]);
  });
});
