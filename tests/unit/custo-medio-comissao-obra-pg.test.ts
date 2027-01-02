/**
 * A comissão sobre o lucro da peça avulsa e o comprometido da obra usam o custo médio do estoque, o mesmo da OS e da
 * Margem, e não a última compra. O que já foi gravado não muda. Com o Prisma real num PostgreSQL real.
 *   PG_TESTE_URL=... npx vitest run tests/unit/custo-medio-comissao-obra-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_medio_comissao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

describe.skipIf(!URL_PG)("custo médio na comissão sobre o lucro e no comprometido da obra (PostgreSQL real)", () => {
  let prisma: any, obra: string;
  const mover = async (o: Record<string, unknown>) => { const { movimentar } = await import("@/lib/estoque/servidor"); return movimentar({ empresaId: "e1", usuarioId: "u1", ...o } as any); };
  const comprar = (valor: number, custoUnitario: number) => mover({ produtoId: "placa", operacao: "ENTRADA", origem: "COMPRA", valor, custoUnitario });
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" } });
    await prisma.usuario.createMany({ data: [["u1", "Ana"], ["u2", "Rui"]].map(([id, nome]) => ({ id, empresaId: "e1", nome, email: `${id}@ficticio.test`, senha: "x", role: "ADMIN" })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.produto.create({ data: { id: "placa", empresaId: "e1", codigo: 1, nome: "Placa (fictícia)", unidade: "un", controlaEstoque: true } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "TODOS", papel: "VENDEDOR", sobreTipo: "PECAS", base: "PERC_LUCRO", valor: 10 } });
    obra = (await prisma.projeto.create({ data: { empresaId: "e1", numero: "OBR-1", titulo: "Obra (fictícia)", clienteId: "c1" } })).id;
    // 10 a 100,00 e 10 a 200,00: o custo médio é 150,00 e a última compra, 200,00
    await comprar(10, 100);
    await comprar(10, 200);
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });
  /** Vende 4 placas a 300,00 (1.200,00), como produto avulso */
  const vender = async (id: string) => {
    await prisma.orcamento.create({ data: {
      id, empresaId: "e1", codigo: id, nome: "Placas", clienteId: "c1", criadoPorId: "u1", vendedorId: "u1", status: "APROVADO", tipo: "COMUM", tokenPublico: `tok-${id}`, totalProdutos: 1200, totalGeral: 1200,
      produtos: { create: [{ produtoId: "placa", descricao: "Placa", quantidade: 4, valorUnitario: 300, valorTotal: 1200, ordem: 0 }] },
    } });
    return (await import("@/lib/comissoes/servidor")).gerarComissoesDoOrcamento("e1", id);
  };
  const comissoes = async (orcamentoId: string) => (await prisma.comissao.findMany({ where: { orcamentoId }, orderBy: { criadoEm: "asc" } })).map((c: any) => [c.usuarioId, Number(c.baseValor), Number(c.valor)]);

  it("a comissão sobre o lucro usa o custo médio, o mesmo custo da saída na OS", async () => {
    const { movimentosDasOs } = await import("@/lib/estoque/custo-os-server");
    await mover({ produtoId: "placa", operacao: "SAIDA", valor: 4, refId: "os1" });
    expect((await movimentosDasOs(prisma, "e1", { osIds: ["os1"] })).map((m: any) => m.valor)).toEqual([600]);
    // 1.200,00 − 4 × 150,00 = 600,00; 10% = 60,00 (pela última compra seria 1.200,00 − 800,00 = 400,00; 40,00)
    expect(await vender("ORC-1")).toBe(1);
    expect(await comissoes("ORC-1")).toEqual([["u1", 600, 60]]);
  });

  it("o comprometido da obra usa o custo médio só no item sem valor estimado", async () => {
    await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PCI-1", projetoId: obra, solicitanteId: "u1", status: "COTANDO", itens: { create: [
      { produtoId: "placa", descricao: "Placa", quantidade: 4, unidade: "un" }, { produtoId: "placa", descricao: "Placa", quantidade: 1, unidade: "un", valorEstimado: 210 },
    ] } } });
    const { orcadoRealizadoDasObras } = await import("@/lib/projetos/orcado-realizado-server");
    // 4 × 150,00 + 1 × 210,00 (pela última compra seria 1.010,00)
    expect((await orcadoRealizadoDasObras("e1", [obra], true)).get(obra)!.comparacao.total.comprometido).toBe(810);
  });

  it("a dica Última compra do pedido continua a da última compra", async () => {
    const { ultimasCompras } = await import("@/lib/compras/pedido-server");
    expect((await ultimasCompras("e1", ["placa"])).placa.valorUnitario).toBe(200);
  });

  it("a compra nova não muda a comissão já calculada, e a venda nova usa o custo médio novo", async () => {
    // Sobram 16 a 150,00; entram 16 a 250,00: o custo médio vai a 200,00
    await comprar(16, 250);
    const { gerarComissoesDoOrcamento } = await import("@/lib/comissoes/servidor");
    expect(await gerarComissoesDoOrcamento("e1", "ORC-1")).toBe(0);
    expect(await comissoes("ORC-1")).toEqual([["u1", 600, 60]]);
    await vender("ORC-2");
    expect(await comissoes("ORC-2")).toEqual([["u1", 400, 40]]);
  });
});
