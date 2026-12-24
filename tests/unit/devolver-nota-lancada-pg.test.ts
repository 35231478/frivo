/**
 * Devolver ao fornecedor uma nota de compra já lançada, no PostgreSQL de verdade: sai do estoque pelo custo da nota, abate as
 * parcelas em aberto da última para a primeira, aparece na nota, no histórico do pedido e no relatório de compras; em partes
 * ou de uma vez, devolver tudo soma o total da nota no centavo. Permissão, empresa da sessão e o que não pode.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/devolver-nota-lancada-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_devolver_nota_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const XML = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }), usePathname: () => "/estoque/notas", useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
}));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, empresaNome: "Clima Total", role, permissoes } };
};

describe.skipIf(!URL_PG)("devolver ao fornecedor a nota lançada (PostgreSQL real)", () => {
  let prisma: any, notaId = "", TOTAL = 0;
  const devolver = async (id: string, itens: [string, number][], motivo = "peça com defeito") => {
    const { POST } = await import("@/app/api/compras/notas/[id]/devolver/route");
    const r = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ itens: itens.map(([itemId, quantidade]) => ({ itemId, quantidade })), motivo }) }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };
  const contas = async () => (await prisma.contaPagar.findMany({ where: { notaCompraId: notaId }, orderBy: { dataVencimento: "asc" } })).map((c: any) => [Number(c.valorTotal), Number(c.saldoRestante), c.status]);
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const comprado = async () => {
    const { comprasDaEmpresa, notasDeCompra } = await import("@/lib/financeiro/compras-relatorio-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    const r = await comprasDaEmpresa("e1", { periodo: "todos" });
    const notas = await notasDeCompra("e1", lerPeriodo({ periodo: "todos" }, new Date(), { permitirTodos: true }));
    return { total: (r as any).total.valor as number, notas: notas.map((n) => [n.valor, n.itens.map((i) => i.quantidade)]) };
  };
  const cent = (n: number) => Math.round(n * 100) / 100;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" }] });
    await prisma.produto.createMany({ data: [{ id: "pA", empresaId: "e1", nome: "Gás R410A", unidade: "un" }, { id: "pB", empresaId: "e1", nome: "Capacitor", unidade: "pc" }, { id: "pC", empresaId: "e1", nome: "Tubo 1/4", unidade: "m" }] });
    const lib = await import("@/lib/compras/notas");
    const { nota } = await lib.importarNota({ empresaId: "e1", usuarioId: "u1", xml: XML });
    notaId = nota.id;
    logar();
    // Antes de lançar não há o que devolver
    expect(await devolver(notaId, [["pA", 1]])).toEqual({ status: 409, json: { erro: "Nota ainda não lançada: não há o que devolver." } });
    const itens = await prisma.notaCompraItem.findMany({ where: { notaId }, orderBy: { numeroItem: "asc" } });
    await lib.lancarNota({ empresaId: "e1", usuarioId: "u1", notaId, escolhas: itens.map((i: any, k: number) => ({ itemId: i.id, produtoId: ["pA", "pB", "pC"][k], fator: 1 })) });
    TOTAL = Number((await prisma.notaCompra.findUnique({ where: { id: notaId } })).valorTotal);
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("na lista Compras, Devolver aparece para quem pode, enquanto há o que devolver", async () => {
    const { carregarCompras } = await import("@/lib/compras/lista-server");
    const pode = async (permissoes: Permissoes, extra = {}) =>
      (await carregarCompras({ id: "u1", empresaId: "e1", role: "OPERADOR", permissoes, ...extra }, { periodo: "todos" })).linhas.find((l) => l.id === notaId)!.podeDevolver;
    expect(await pode(permissoesTotais())).toBe(true);
    expect(await pode(permissoesTotais(), { somenteLeitura: true })).toBe(false);
    expect(await pode(montarPermissoes({ compras: ["visualizar"], estoque: ["visualizar"] }))).toBe(false);
  });

  it("em parte: sai do estoque, abate a última parcela e aparece na nota e no relatório", async () => {
    expect([await saldo("pA"), await saldo("pB"), await saldo("pC")]).toEqual([2, 10, 15]);
    expect((await contas()).length).toBe(3);
    const antes = await contas();
    const r = await devolver(notaId, [["pB", 3]]);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await saldo("pB")).toBe(7);
    const v = r.json.valorDevolvido;
    expect(v).toBeGreaterThan(0);
    const depois = await contas();
    expect(depois.slice(0, 2)).toEqual(antes.slice(0, 2));
    expect(depois[2][0]).toBe(cent(antes[2][0] - v));
    expect(r.json.abatimentos).toHaveLength(1);
    const c = await comprado();
    expect(c.notas).toEqual([[cent(TOTAL - v), [2, 7, 15]]]);
    expect(c.total).toBe(cent(TOTAL - v));

    const { default: NotaPage } = await import("@/app/(dashboard)/estoque/notas/[id]/page");
    const h = renderToStaticMarkup(await NotaPage({ params: Promise.resolve({ id: notaId }) }));
    // O Devolver ao fornecedor fica no rodapé da tela cheia, que é portal e não sai no HTML do servidor
    expect(readFileSync("app/(dashboard)/estoque/notas/[id]/page.tsx", "utf8")).toMatch(/<RodapeAcoes>[\s\S]*<DevolverNota /);
    expect(h).toContain(`data-devolvido-nota="${v}"`);
    expect(h).toContain("3 entradas");
    expect(h).toContain("Devolução: −3");
  });

  it("não devolve mais do que entrou, nem produto fora da nota, nem sem permissão, nem nota de outra empresa", async () => {
    expect((await devolver(notaId, [["pB", 8]])).json.erro).toBe("Capacitor: dá para devolver até 7 pc.");
    expect((await devolver(notaId, [["outro", 1]])).json.erro).toBe("Item não pertence a esta nota.");
    expect((await devolver(notaId, [["pB", 1]], "x")).status).toBe(400);
    logar(montarPermissoes({ estoque: ["visualizar", "gerenciar"] }));
    expect((await devolver(notaId, [["pB", 1]])).status).toBe(403);
    logar(montarPermissoes({ estoque: ["visualizar"], financeiro: ["visualizar", "fluxoCaixa"] }));
    expect((await devolver(notaId, [["pB", 1]])).status).toBe(403);
    logar(undefined, "e2");
    expect((await devolver(notaId, [["pB", 1]])).status).toBe(404);
    logar();
    expect(await saldo("pB")).toBe(7);
  });

  it("duas devoluções iguais ao mesmo tempo: a segunda vê o que a primeira tirou", async () => {
    const rs = await Promise.all([devolver(notaId, [["pB", 5]]), devolver(notaId, [["pB", 5]])]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await saldo("pB")).toBe(2);
  });

  it("a parte já paga vira crédito a receber do fornecedor, com histórico na despesa e na receita", async () => {
    const [primeira, ...resto] = await prisma.contaPagar.findMany({ where: { notaCompraId: notaId }, orderBy: { dataVencimento: "asc" } });
    await prisma.contaPagar.update({ where: { id: primeira.id }, data: { status: "PAGO_TOTAL", valorPago: primeira.valorTotal, saldoRestante: 0 } });
    const volta = new Error("volta");
    const { abaterDevolucaoNasContas } = await import("@/lib/compras/recebimento-server");
    const aberto = cent(resto.reduce((t: number, c: any) => t + Number(c.saldoRestante), 0));
    const pedir = (tx: any, valor: number) => abaterDevolucaoNasContas(tx, { empresaId: "e1", usuarioId: "u1", contas: { notaCompraId: notaId }, valor, motivo: "peça com defeito", compra: "NF 4521/1", fornecedor: "Peças Fictícias" });
    await prisma.$transaction(async (tx: any) => {
      const r = await pedir(tx, cent(aberto + 10.55));
      expect(cent(r.abatimentos.reduce((t, a) => t + a.valor, 0))).toBe(aberto);
      expect(r.credito).toMatchObject({ valor: 10.55 });
      const cr = await tx.contaReceber.findUnique({ where: { id: r.credito!.id }, include: { eventos: true } });
      expect([Number(cr.valor), cr.status, cr.descricao, cr.clienteId]).toEqual([10.55, "A_RECEBER", "Crédito de devolução · NF 4521/1 · Peças Fictícias", null]);
      expect(cr.eventos[0].detalhe).toContain(primeira.numero);
      const paga = await tx.contaPagar.findUnique({ where: { id: primeira.id } });
      expect([Number(paga.valorTotal), paga.status]).toEqual([Number(primeira.valorTotal), "PAGO_TOTAL"]);
      expect(await tx.contaPagarEvento.count({ where: { contaPagarId: primeira.id, detalhe: { contains: cr.numero } } })).toBe(1);
      throw volta;
    }).catch((e: unknown) => { if (e !== volta) throw e; });
    // Mais do que as parcelas somam, pagas ou não: recusa
    await expect(prisma.$transaction((tx: any) => pedir(tx, cent(aberto + Number(primeira.valorTotal) + 0.01)))).rejects.toThrow("somam menos que o devolvido");
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1" } })).toBe(0);
    await prisma.contaPagar.update({ where: { id: primeira.id }, data: { status: "PENDENTE", valorPago: 0, saldoRestante: primeira.valorTotal } });
  });

  it("devolver o resto zera a nota no centavo", async () => {
    expect((await devolver(notaId, [["pA", 2], ["pB", 2], ["pC", 15]])).status).toBe(200);
    expect([await saldo("pA"), await saldo("pB"), await saldo("pC")]).toEqual([0, 0, 0]);
    expect((await contas()).map((c: any) => [c[1], c[2]])).toEqual([[0, "CANCELADO"], [0, "CANCELADO"], [0, "CANCELADO"]]);
    expect((await comprado()).notas).toEqual([]);
    const { devolucoesDasNotas } = await import("@/lib/compras/devolucao-nota-server");
    expect((await devolucoesDasNotas("e1", [{ id: notaId, valorTotal: TOTAL }])).get(notaId)!.devolvido).toBe(TOTAL);
    const { carregarCompras } = await import("@/lib/compras/lista-server");
    const lista = await carregarCompras({ id: "u1", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() }, { periodo: "todos" });
    expect(lista.linhas.find((l) => l.id === notaId)!.podeDevolver).toBe(false);
  });
});
