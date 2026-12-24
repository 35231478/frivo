/**
 * Caçada, 15ª volta: Notas fiscais de compra e notas recebidas, com o PostgreSQL real.
 *  - a NF-e cuja conta foi excluída volta a gerar a compra e a ligar pelo XML importado;
 *  - o XML da NF-e vinculada a uma conta: a compra fica ligada, sem gerar a conta outra vez;
 *  - a NF-e cancelada pelo emitente não é lançada;
 *  - uma conta para uma nota só, também ao mesmo tempo; a conta livre antiga aparece para vincular;
 *  - a fila do XML completo anda a cada dia.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-notas-compra-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_notas_compra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const K4800 = "35261133444555000162550010000048001000336004";
const XML_4800 = readFileSync(path.join(__dirname, "fixtures/nfe/nfe-4800-refrigas.xml"), "utf8");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

async function outraNfe(numero: number) {
  const { dvChave } = await import("@/lib/compras/nfe");
  const base = `352611334445550001625500100${String(numero).padStart(7, "0")}1${String(numero).padStart(8, "0")}`;
  const chave = base + dvChave(base);
  return { chave, xml: XML_4800.replaceAll(K4800, chave) };
}

describe.skipIf(!URL_PG)("Notas fiscais de compra e recebidas (PostgreSQL real)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let compra: typeof import("@/lib/notas-recebidas/compra-server"), lancar: typeof import("@/lib/notas-recebidas/lancar-server");
  let notas: typeof import("@/lib/compras/notas"), srv: typeof import("@/lib/notas-recebidas/servidor");
  const recebida = (n: { chave: string; xml: string }, o: Record<string, unknown> = {}) => prisma.notaRecebida.create({ data: {
    empresaId: "e1", tipo: "NFE", chave: n.chave, ambiente: "HOMOLOGACAO", emitenteCnpj: "33444555000162", emitenteNome: "REFRIGAS",
    numero: String(Number(n.chave.slice(25, 34))), serie: "1", dataEmissao: new Date("2026-11-05T12:30:00Z"), valor: 1453, xml: n.xml, xmlCompleto: true, ...o,
  } });
  const conta = (id: string, o: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
    id, empresaId: "e1", numero: id, fornecedor: "REFRIGAS", fornecedorCnpj: "33444555000162", descricao: "Gás", valorTotal: 1453, saldoRestante: 1453,
    status: "PENDENTE", dataVencimento: new Date("2026-11-20T12:00:00Z"), ...o,
  } });
  const ler = (id: string) => prisma.notaRecebida.findUnique({ where: { id }, select: { situacao: true, contaPagarId: true, notaCompraId: true } });
  /** Todos os itens com produto, prontos para lançar */
  const comProdutos = (notaId: string) => prisma.notaCompraItem.updateMany({ where: { notaId }, data: { produtoId: "prod" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    [compra, lancar, notas, srv] = await Promise.all([import("@/lib/notas-recebidas/compra-server"), import("@/lib/notas-recebidas/lancar-server"), import("@/lib/compras/notas"), import("@/lib/notas-recebidas/servidor")]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Nota de compra", tipo: "DESPESA" } });
    await prisma.produto.create({ data: { id: "prod", empresaId: "e1", nome: "Gás R-410A", unidade: "UN" } });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a conta da NF-e foi excluída: Gerar compra volta a funcionar, e o XML importado liga", async () => {
    const [a, b] = [await outraNfe(5001), await outraNfe(5002)];
    await conta("cp-1"); await conta("cp-2");
    const [ra, rb] = [await recebida(a), await recebida(b)];
    await lancar.vincularConta("e1", ra.id, "cp-1"); await lancar.vincularConta("e1", rb.id, "cp-2");
    await expect(compra.gerarCompra("e1", ra.id, "u1")).rejects.toThrow("já está ligada a uma conta a pagar");
    await prisma.contaPagar.updateMany({ where: { id: { in: ["cp-1", "cp-2"] } }, data: { status: "CANCELADO" } });
    const [linha] = await srv.linhasRecebidas("e1", { where: { id: ra.id } });
    expect([linha.situacao, linha.bloqueioCompra]).toEqual(["A_INFORMAR", null]);
    const r = await compra.gerarCompra("e1", ra.id, "u1");
    expect(await ler(ra.id)).toEqual({ situacao: "IMPORTADA", contaPagarId: null, notaCompraId: r.notaCompraId });
    const i = await notas.importarNota({ empresaId: "e1", usuarioId: "u1", xml: b.xml });
    expect(await ler(rb.id)).toEqual({ situacao: "IMPORTADA", contaPagarId: null, notaCompraId: i.nota.id });
    expect((await prisma.notaCompra.findUnique({ where: { id: i.nota.id } })).gerarFinanceiro).toBe(true);
  });

  it("XML da NF-e já vinculada: uma linha só na lista, avisa e não gera a conta de novo; desfazer o vínculo mantém a compra", async () => {
    const n = await outraNfe(5003);
    await conta("cp-3");
    const r = await recebida(n);
    await lancar.vincularConta("e1", r.id, "cp-3");
    const i = await notas.importarNota({ empresaId: "e1", usuarioId: "u1", xml: n.xml });
    expect(i.avisos.join(" ")).toContain("já está ligada à conta cp-3");
    expect(await ler(r.id)).toEqual({ situacao: "VINCULADA", contaPagarId: "cp-3", notaCompraId: i.nota.id });
    const { carregarListaNotas } = await import("@/lib/compras/notas-lista-server");
    const lista = await carregarListaNotas("e1", { periodo: "todos", q: "5003" }, { comRecebidas: true });
    expect(lista.linhas.map((l) => l.origem)).toEqual(["compra"]);
    await comProdutos(i.nota.id);
    const l = await notas.lancarNota({ empresaId: "e1", usuarioId: "u1", notaId: i.nota.id });
    expect([l.entradas.length > 0, l.contas]).toEqual([true, []]);
    expect(await prisma.contaPagar.count({ where: { notaCompraId: i.nota.id } })).toBe(0);
    await lancar.desfazerVinculo("e1", r.id);
    expect(await ler(r.id)).toEqual({ situacao: "IMPORTADA", contaPagarId: null, notaCompraId: i.nota.id });
  });

  it("a NF-e cancelada pelo emitente depois de virar compra não é lançada", async () => {
    const n = await outraNfe(5004);
    const r = await recebida(n);
    const { notaCompraId } = await compra.gerarCompra("e1", r.id, "u1");
    await comProdutos(notaCompraId);
    await prisma.notaRecebida.update({ where: { id: r.id }, data: { situacaoFiscal: "CANCELADA" } });
    await expect(notas.lancarNota({ empresaId: "e1", usuarioId: "u1", notaId: notaCompraId })).rejects.toMatchObject({ status: 409, message: expect.stringContaining("cancelada pelo emitente") });
    expect((await prisma.notaCompra.findUnique({ where: { id: notaCompraId } })).status).not.toBe("LANCADA");
    expect(await prisma.movimentacaoEstoque.count({ where: { refId: notaCompraId } })).toBe(0);
  });

  it("duas notas na mesma conta ao mesmo tempo: só uma liga", async () => {
    await conta("cp-5");
    const rs = await Promise.all([5005, 5006, 5007].map(async (x) => recebida(await outraNfe(x))));
    const r = await Promise.allSettled(rs.map((x) => lancar.vincularConta("e1", x.id, "cp-5")));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.notaRecebida.count({ where: { contaPagarId: "cp-5" } })).toBe(1);
  });

  it("Vincular mostra a conta livre mais antiga, mesmo com 40 mais novas já ligadas", async () => {
    await conta("cp-antiga", { valorTotal: 77, criadoEm: new Date("2026-01-05T12:00:00Z"), dataVencimento: new Date("2026-01-20T12:00:00Z") });
    for (let i = 0; i < 41; i++) {
      await conta(`cp-l${i}`, { valorTotal: 10 + i });
      await recebida(await outraNfe(6000 + i), { contaPagarId: `cp-l${i}`, situacao: "VINCULADA" });
    }
    const nova = await recebida(await outraNfe(6100), { valor: 77 });
    expect((await lancar.contasParaVincular("e1", nova.id, "")).contas.map((c) => c.id)).toContain("cp-antiga");
  });

  it("a fila do XML completo dá a volta: um bloco de 20 por dia", async () => {
    const { inicioDaFila } = await import("@/lib/notas-recebidas/nfe-server");
    const dia = (d: number) => new Date(d * 86_400_000);
    expect([0, 1, 2, 3].map((d) => inicioDaFila(45, dia(d)))).toEqual([0, 20, 40, 0]);
    expect([0, 1].map((d) => [inicioDaFila(20, dia(d)), inicioDaFila(0, dia(d))])).toEqual([[0, 0], [0, 0]]);
  });
});
