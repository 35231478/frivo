/**
 * A NF-e que o emitente cancela DEPOIS de lançada, com a busca da SEFAZ de verdade (só a rede do PlugNotas é simulada):
 *  - quem lançou recebe um aviso que abre a nota, uma vez só, e nada é desfeito sozinho;
 *  - a nota lista o que desfazer (estoque sem o que já voltou, contas que não foram canceladas, o que já foi pago);
 *  - quem lançou saiu da empresa: avisa quem vê as notas; a nota não lançada e a já acertada não avisam ninguém.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nota_cancelada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const CNPJ = "12345678000190";

const h = vi.hoisted(() => ({ destinadas: [] as unknown[], depois: [] as (() => unknown)[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { h.depois.push(fn); } }));
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  ambienteDisponivel: () => true,
  listarNfseRecebidas: vi.fn(async () => ({ notas: [], proxima: null })),
  listarNfeDestinadas: vi.fn(async (_a: string, _c: string, p: { dataInicial: string; dataFinal: string }) => ({
    notas: h.destinadas.filter((n) => { const d = (n as { dataEmissao: string }).dataEmissao.slice(0, 10); return d >= p.dataInicial && d <= p.dataFinal; }), proxima: null,
  })),
}));

describe.skipIf(!URL_PG)("NF-e cancelada depois do lançamento (PostgreSQL real)", () => {
  let prisma: any;
  const chaves: Record<number, string> = {};
  const buscar = async (canceladas: number[]) => {
    h.destinadas = canceladas.map((n) => ({
      chave: chaves[n], status: "CANCELADO", dataEmissao: "2026-12-10T10:00:00-03:00", total: { valorNfe: 300 }, xmlCompleto: false,
      emitente: { cpfCnpj: chaves[n].slice(6, 20), razaoSocial: "Refrigeração Modelo Ltda" }, natureza: "VENDA",
    }));
    // Cada busca olha o período inteiro (a de verdade volta 3 dias da última)
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: null } });
    vi.useFakeTimers({ now: new Date("2026-12-21T15:00:00Z"), toFake: ["Date"] });
    try {
      const { buscarRecebidas } = await import("@/lib/notas-recebidas/servidor");
      expect(await buscarRecebidas("e1")).toMatchObject({ ok: true });
      while (h.depois.length) await h.depois.shift()!();
    } finally { vi.useRealTimers(); }
  };
  const avisos = (notaId: string) => prisma.pushEnvio.findMany({ where: { chave: `nota-cancelada:${notaId}` }, orderBy: { usuarioId: "asc" }, select: { usuarioId: true, titulo: true, corpo: true, url: true } });
  /** Nota lançada com 10 m de tubo e uma conta de 300; `o` muda o caso */
  const criarNota = async (n: number, o: { status?: string; lancou?: string; recebida?: boolean; saidas?: number; conta?: object } = {}) => {
    const { dvChave } = await import("@/lib/compras/nfe");
    const base = `3526121122233300018155001${String(n).padStart(9, "0")}1${String(n).padStart(8, "0")}`;
    chaves[n] = base + dvChave(base);
    const id = `n${n}`, lancada = (o.status ?? "LANCADA") === "LANCADA";
    await prisma.notaCompra.create({ data: { id, empresaId: "e1", fornecedorId: "f1", chaveAcesso: chaves[n], numero: String(n), serie: "1", dataEmissao: new Date("2026-12-10T13:00:00Z"), valorTotal: 300, status: o.status ?? "LANCADA", xml: "<x/>", emitenteNome: "Refrigeração Modelo Ltda", emitenteCnpj: "11222333000181", usuarioId: "uImporta", ...(lancada && { lancadaEm: new Date() }) } });
    if (o.recebida !== false) await prisma.notaRecebida.create({ data: { empresaId: "e1", tipo: "NFE", chave: chaves[n], ambiente: "HOMOLOGACAO", emitenteCnpj: "11222333000181", emitenteNome: "Refrigeração Modelo Ltda", numero: String(n), serie: "1", dataEmissao: new Date("2026-12-10T13:00:00Z"), valor: 300, xmlCompleto: true, xml: "<x/>", situacao: "IMPORTADA", notaCompraId: id, fornecedorId: "f1" } });
    if (lancada) {
      const { movimentar } = await import("@/lib/estoque/servidor");
      await movimentar({ empresaId: "e1", produtoId: "pTubo", operacao: "ENTRADA", valor: 10, usuarioId: o.lancou ?? "uLanca", custoUnitario: 30, origem: "COMPRA", refId: id } as any);
      if (o.saidas) await movimentar({ empresaId: "e1", produtoId: "pTubo", operacao: "DEVOLUCAO_COMPRA", valor: o.saidas, usuarioId: "uLanca", custoUnitario: 30, refId: id } as any);
      await prisma.contaPagar.create({ data: { id: `c${n}`, empresaId: "e1", numero: `CP-${n}`, fornecedorId: "f1", fornecedor: "Refrigeração Modelo", descricao: `NF ${n}`, valorTotal: 300, saldoRestante: 300, dataVencimento: new Date("2027-01-10T12:00:00Z"), notaCompraId: id, ...o.conta } });
    }
    return id;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Modelo", cnpj: CNPJ, email: "a@clima.exemplo" } });
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c1", certificadoValidoAte: new Date("2027-10-01"), status: "ATIVO", recebidasAtiva: true, recebidasAtivadaEm: new Date("2026-12-01"), recebidasNfeEm: new Date("2026-12-01") } });
    for (const [id, role, ativo] of [["uImporta", "ADMIN", true], ["uLanca", "ADMIN", true], ["uSaiu", "ADMIN", false]] as const)
      await prisma.usuario.create({ data: { id, empresaId: "e1", nome: id, email: `${id.toLowerCase()}@clima.exemplo`, senha: "x", role, ativo } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Refrigeração Modelo", documento: "11222333000181" } });
    await prisma.produto.create({ data: { id: "pTubo", empresaId: "e1", nome: "Tubo 3/8", unidade: "m", valorPadrao: 50, controlaEstoque: true } });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { h.depois = []; });

  it("avisa quem lançou, com a nota como destino, uma vez; o estoque e a conta ficam como estavam", async () => {
    const id = await criarNota(101);
    const saldo = Number((await prisma.produto.findUnique({ where: { id: "pTubo" } })).saldo);
    await buscar([101]);
    await buscar([101]);
    expect(await avisos(id)).toEqual([{ usuarioId: "uLanca", titulo: "NF 101 cancelada pelo emitente", corpo: "Refrigeração Modelo · a desfazer: 1 produto no estoque e 1 conta a pagar", url: `/estoque/notas/${id}` }]);
    expect(Number((await prisma.produto.findUnique({ where: { id: "pTubo" } })).saldo)).toBe(saldo);
    expect((await prisma.contaPagar.findUnique({ where: { id: "c101" } })).status).toBe("PENDENTE");
    expect((await prisma.notaCompra.findUnique({ where: { id } })).status).toBe("LANCADA");
  });

  it("importada à mão e a SEFAZ só traz já cancelada: avisa do mesmo jeito", async () => {
    const id = await criarNota(102, { recebida: false });
    await buscar([102]);
    expect((await avisos(id)).map((a: any) => a.usuarioId)).toEqual(["uLanca"]);
  });

  it("quem lançou saiu da empresa: avisa quem vê as notas", async () => {
    const id = await criarNota(103, { lancou: "uSaiu" });
    await buscar([103]);
    expect((await avisos(id)).map((a: any) => a.usuarioId)).toEqual(["uImporta", "uLanca"]);
  });

  it("a nota não lançada e a já devolvida por inteiro não avisam", async () => {
    const a = await criarNota(104, { status: "CONCILIADA" });
    const b = await criarNota(105, { saidas: 10, conta: { status: "CANCELADO" } });
    await buscar([104, 105]);
    expect(await prisma.notaRecebida.count({ where: { notaCompraId: { in: [a, b] }, situacaoFiscal: "CANCELADA" } })).toBe(2);
    expect([...await avisos(a), ...await avisos(b)]).toEqual([]);
  });

  it("a nota lista o que desfazer: o que ainda está no estoque e a conta com o que já foi pago", async () => {
    const id = await criarNota(106, { saidas: 4, conta: { status: "PAGO_PARCIAL", valorPago: 100, saldoRestante: 200 } });
    const { aDesfazerDaNota } = await import("@/lib/compras/nota-cancelada-server");
    const aDesfazer = await aDesfazerDaNota("e1", id);
    expect(aDesfazer).toEqual({ estoque: [{ produtoId: "pTubo", nome: "Tubo 3/8", quantidade: 6, unidade: "m" }], contas: [{ id: "c106", numero: "CP-106", valor: 300, pago: 100 }], compra: null });
    expect(await aDesfazerDaNota("outra", id)).toEqual({ estoque: [], contas: [], compra: null });
    const { NotaCanceladaADesfazer } = await import("@/components/compras/nota-cancelada-a-desfazer");
    const html = renderToStaticMarkup(createElement(NotaCanceladaADesfazer, { aDesfazer, veContasPagar: true, podeDevolver: true })).replace(/\u00a0/g, " ");
    expect(html).toContain("O emitente cancelou esta NF depois do lançamento. A desfazer:");
    expect(html).toContain("CP-106");
    expect(html.replace(/<[^>]+>/g, "")).toContain("Tubo 3/8, 6 m");
    expect(html).toContain("(pago R$ 100,00)");
  });
});
