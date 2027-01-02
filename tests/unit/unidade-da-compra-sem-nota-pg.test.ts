import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";
import { avisoUnidadeDoItem } from "@/lib/compras/unidade-do-item";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_unidcomp_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
const esc = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function api(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, q = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { s: res.status, j: await res.json().catch(() => null) as any };
}
const hojeIso = chaveHojeBR();
describe.skipIf(!URL_PG)("Sem NF, a compra entra na unidade do estoque (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 6000;
  const prod = (id: string, o: any = {}) => prisma.produto.create({ data: { id, empresaId: "e1", codigo: ++seq, nome: id, unidade: "un", valorPadrao: 60, controlaEstoque: true, ...o } });
  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef"; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", orcamentoCobrancaMateriais: "A_PARTE" } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }] });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "REFRIGAS LTDA", documento: "33444555000162" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  const pedir = async (produtoId: string, quantidade: number, unidade: string, valorEstimado: number) => { esc(); const r = await api("pedidos-compra", "POST", {}, { fornecedorId: "f1", motivo: "x", itens: [{ produtoId, descricao: produtoId, quantidade, unidade, valorEstimado }] }); expect(r.s).toBeLessThan(300); return r.j; };
  const chegou = async (p: any, quantidade: number, valorUnitario: number) => {
    const it = await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: p.id } });
    return api("pedidos-compra/[id]/recebimentos", "POST", { id: p.id }, { itens: [{ pedidoItemId: it.id, quantidade, valorUnitario }], data: hojeIso, categoriaId: "cat", parcelas: 1, primeiroVencimento: "2027-02-01" });
  };
  const estoque = async (id: string) => { const p = await prisma.produto.findUnique({ where: { id } }); const { custosMedios } = await import("@/lib/estoque/custo"); return { saldo: Number(p.saldo), custo: (await custosMedios("e1", [id])).get(id) ?? 0 }; };

  it("1 rolo de um produto em metro não entra como 1 m: sem NF, o recebimento pede a unidade do estoque", async () => {
    await prod("cabo", { unidade: "m" }); const p = await pedir("cabo", 1, "rolo", 330);
    const r = await chegou(p, 1, 330);
    expect(r.s).toBe(400);
    expect(r.j.erro).toBe("cabo: pedido em rolo e estoque em m. Informe a conversão no item do pedido, ou receba pela NF, que converte a unidade.");
    expect(await estoque("cabo")).toEqual({ saldo: 0, custo: 0 });
    expect(await prisma.contaPagar.count({ where: { recebimentoCompra: { pedidoId: p.id } } })).toBe(0);
  });
  it("na unidade do estoque, ou escrita de outro jeito (metro, peça), recebe", async () => {
    await prod("fio", { unidade: "m" }); expect((await chegou(await pedir("fio", 15, "metros", 22), 15, 22)).s).toBe(200);
    expect(await estoque("fio")).toEqual({ saldo: 15, custo: 22 });
    await prod("rele", { unidade: "un" }); expect((await chegou(await pedir("rele", 2, "peça", 40), 2, 40)).s).toBe(200);
    expect(await estoque("rele")).toEqual({ saldo: 2, custo: 40 });
  });
  it("o aviso aparece na linha só quando a unidade é outra", () => {
    expect(avisoUnidadeDoItem("rolo", "m")).toBe("Estoque em m: informe a quantidade e o preço em m, ou receba pela NF, que converte a unidade.");
    expect([["m", "m"], ["metro", "m"], ["UN", "un"], ["pç", "un"], ["", "m"], ["caixa", undefined], ["caixa", ""]].map(([i, p]) => avisoUnidadeDoItem(i as string, p))).toEqual(Array(7).fill(null));
  });
});
