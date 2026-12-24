/**
 * O mesmo material custa o mesmo em todo lugar, com o Prisma real num PostgreSQL real: custo na OS e Margem, valor consumido
 * do Giro, Movimentações e CMV. A compra excluída não vale como última compra.
 *   PG_TESTE_URL=... npx vitest run tests/unit/custo-na-saida-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_custo_saida_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

describe.skipIf(!URL_PG)("Custo do material na saída (PostgreSQL real)", () => {
  let prisma: any;
  const mover = async (o: Record<string, unknown>) => { const { movimentar } = await import("@/lib/estoque/servidor"); return movimentar({ empresaId: "e1", usuarioId: "u1", ...o } as any); };
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.produto.createMany({ data: [
      { id: "pFiltro", empresaId: "e1", codigo: 1, sku: "FLT-14", nome: "Filtro (fictício)", unidade: "un", controlaEstoque: true, estoqueMinimo: 50 },
      { id: "pFita", empresaId: "e1", codigo: 2, nome: "Fita (fictícia)", unidade: "rl", controlaEstoque: true },
      { id: "pKit", empresaId: "e1", codigo: 3, nome: "Kit (fictício)", unidade: "un", controlaEstoque: false },
    ] });
    await prisma.kitMaterial.create({ data: { empresaId: "e1", nome: "Kit (fictício)", produtoId: "pKit", itens: { create: [{ produtoId: "pFiltro", quantidade: 2 }, { produtoId: "pFita", quantidade: 1 }] } } });
    // Filtro: 10 a 10,00; a venda leva 2; entram 8 a 20,00 (médio 15,00); a OS usa 3 e desfaz 1 inteiro. Fita: 5 a 4,00
    await mover({ produtoId: "pFiltro", operacao: "ENTRADA", origem: "ENTRADA_MANUAL", valor: 10, custoUnitario: 10 });
    await mover({ produtoId: "pFita", operacao: "ENTRADA", origem: "ENTRADA_MANUAL", valor: 5, custoUnitario: 4 });
    await mover({ produtoId: "pFiltro", operacao: "SAIDA", valor: 2, refId: "venda:orc:o1" });
    await mover({ produtoId: "pFita", operacao: "SAIDA", valor: 1, refId: "venda:orc:o1" });
    await mover({ produtoId: "pFiltro", operacao: "ENTRADA", origem: "ENTRADA_MANUAL", valor: 8, custoUnitario: 20 });
    await mover({ produtoId: "pFiltro", operacao: "SAIDA", valor: 3, refId: "os1" });
    await mover({ produtoId: "pFiltro", operacao: "SAIDA", valor: 1, refId: "os1" });
    await mover({ produtoId: "pFiltro", operacao: "ESTORNO_SAIDA", valor: 1, refId: "os1" });
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("custo na OS, Giro, Movimentações e CMV dão o mesmo valor, e o estoque fecha em reais", async () => {
    const { movimentosDasOs } = await import("@/lib/estoque/custo-os-server");
    const { giroDaEmpresa, movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const { custoDoVendido } = await import("@/lib/estoque/custo-vendido-server");
    const soma = (l: { valor: number | null }[]) => Math.round(l.reduce((t, m) => t + (m.valor ?? 0), 0) * 100) / 100;
    const venda = soma(await movimentosDasOs(prisma, "e1", { osIds: ["venda:orc:o1"] })), os = soma(await movimentosDasOs(prisma, "e1", { osIds: ["os1"] }));
    expect([venda, os]).toEqual([24, 45]);

    const giro = await giroDaEmpresa("e1", {});
    expect(giro.total.valorConsumo).toBe(venda + os);
    const mov = await movimentacoesDaEmpresa("e1", {}, { comCusto: true });
    // O Código (SKU) do cadastro; sem ele, o número do sistema
    expect(giro.linhas.map((l: any) => l.codigo).sort()).toEqual(["FLT-14", 2].sort());
    expect([...new Set(mov.linhas.map((l: any) => l.produto))].sort()).toEqual(["2 · Fita (fictícia)", "FLT-14 · Filtro (fictício)"]);
    const valor = (t: string) => mov.resumo.find((r) => r.tipo === t)!.valor;
    expect([valor("ENTRADA"), valor("SAIDA")]).toEqual([280, venda + os]);
    // O que entrou menos o que saiu é o que está no estoque
    expect(giro.total.valorEstoque).toBe(valor("ENTRADA") - valor("SAIDA"));
    expect((await movimentacoesDaEmpresa("e1", {}, { comCusto: false })).linhas.every((l) => l.custoUnitario === null && l.valor === null)).toBe(true);

    const hoje = chaveDiaBR(new Date());
    const item = (produtoId: string, o: Record<string, unknown> = {}) => ({ tipo: "produto" as const, chave: produtoId, nome: produtoId, quantidade: 1, valorTotal: 100, produtoId, ...o });
    const kit = item("pKit", { saiuPor: { orcamentoId: "o1" } }), avulso = item("pFiltro");
    const custo = await custoDoVendido("e1", [kit, avulso]);
    // O kit saiu quando o filtro custava 10,00; o que ainda não saiu vale o custo médio do dia
    expect([custo(kit, hoje), custo(avulso, hoje)]).toEqual([24, 15]);
  });

  it("a compra excluída não vale como última compra nem como sugestão de preço", async () => {
    const { ultimasCompras } = await import("@/lib/compras/pedido-server");
    const { ultimosCustos } = await import("@/lib/estoque/custo");
    const { sugestoesDoEstoque } = await import("@/lib/compras/sugestao-compra-server");
    // Como fica no razão a compra sem nota recebida e depois excluída: o recebimento some, a entrada e a saída ficam
    await mover({ produtoId: "pFiltro", operacao: "ENTRADA", valor: 4, custoUnitario: 180, refId: "rec-excluido" });
    await mover({ produtoId: "pFiltro", operacao: "DEVOLUCAO_COMPRA", valor: 4, custoUnitario: 180, refId: "rec-excluido" });
    expect((await ultimasCompras("e1", ["pFiltro"])).pFiltro.valorUnitario).toBe(20);
    expect((await ultimosCustos("e1", ["pFiltro"])).get("pFiltro")).toBe(20);
    expect((await sugestoesDoEstoque("e1")).find((s) => s.produtoId === "pFiltro")).toMatchObject({ valorUnitario: 20, vezes: 2 });
  });
});
