/**
 * Caçada do Estoque (18ª volta) com o Prisma real num PostgreSQL real: a compra alterada, cancelada ou devolvida não é
 * consumo no Giro nem na Curva ABC; a tabela fecha (saldo inicial + entradas − consumo + ajustes = saldo final); a venda sem
 * OS aparece como Venda; os cartões continuam contando com o filtro ligado; a última compra não é a que foi desfeita; a
 * devolução do que não entrou no estoque não tira do estoque; a margem que fecha usa o mesmo custo médio do Estoque.
 *   PG_TESTE_URL=... npx vitest run tests/unit/cacada-estoque-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_estoque_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const hoje = chaveDiaBR(new Date());
const diaMais = (n: number) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

describe.skipIf(!URL_PG)("Caçada do Estoque (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uAdm", empresaId: "e1", nome: "Ana", email: "uAdm@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cMat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
    await prisma.fornecedor.createMany({ data: ["fA", "fB", "fC"].map((id) => ({ id, empresaId: "e1", nome: `Fornecedor ${id} (fictício)` })) });
    await prisma.produto.createMany({ data: [
      { id: "pGas", empresaId: "e1", codigo: 1, nome: "Gás R410A (fictício)", unidade: "kg", controlaEstoque: true, estoqueMinimo: 100 },
      { id: "pFiltro", empresaId: "e1", codigo: 2, nome: "Filtro (fictício)", unidade: "un", controlaEstoque: true },
      { id: "pTubo", empresaId: "e1", codigo: 3, nome: "Tubo (fictício)", unidade: "m", controlaEstoque: true },
    ] });
    sessao.atual = { user: { id: "uAdm", name: "Ana", email: "uAdm@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const UNIDADE: Record<string, string> = { pGas: "kg", pTubo: "m" }; // a do cadastro: sem NF, a compra entra na unidade do estoque
  const compra = (produtoId: string, quantidade: number, valor: number, extra: Record<string, unknown> = {}) => ({
    movimento: "COMPRA", tipoCompra: "PRODUTO", dataCompra: hoje, dataRecebimento: hoje, fornecedorId: "fC", categoriaId: "cMat",
    parcelas: [{ vencimento: diaMais(10), valor: quantidade * valor }], gerarFinanceiro: true,
    itens: [{ produtoId, descricao: "Item", quantidade, unidade: UNIDADE[produtoId] ?? "un", valorEstimado: valor }], ...extra,
  });
  const comprar = async (corpo: any) => { const r = await chamar("pedidos-compra", "POST", corpo); expect(r.status).toBe(201); return r.json.id as string; };
  const alterar = async (id: string, corpo: any) => {
    const aberta = (await chamar("pedidos-compra/[id]", "GET", undefined, { id })).json;
    const r = await chamar("pedidos-compra/[id]", "PUT", { ...corpo, itens: corpo.itens.map((i: any, k: number) => ({ ...i, id: aberta.itens[k].id })) }, { id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  };
  const giroDe = async (produtoId: string) => {
    const { giroDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    return (await giroDaEmpresa("e1", {})).linhas.find((l) => l.produtoId === produtoId)!;
  };
  const manual = async (o: Record<string, unknown>) => {
    const { movimentar } = await import("@/lib/estoque/servidor");
    return movimentar({ empresaId: "e1", usuarioId: "uAdm", ...o } as any);
  };

  it("Giro: alterar a compra e devolver ao fornecedor não é consumo, e a conta fecha com os ajustes", async () => {
    const id = await comprar(compra("pGas", 10, 100));
    await alterar(id, compra("pGas", 10, 80));
    let l = await giroDe("pGas");
    expect([l.entradas, l.consumo, l.saldoFinal, l.classe, l.valorConsumo]).toEqual([10, 0, 10, "sem", 0]);
    const rec = await prisma.pedidoCompraRecebimento.findFirst({ where: { pedidoId: id }, include: { itens: true }, orderBy: { criadoEm: "desc" } });
    const d = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { motivo: "Veio trocado", itens: [{ itemId: rec.itens[0].id, quantidade: 4 }] }, { id, recebimentoId: rec.id });
    expect(d.status).toBe(200);
    await manual({ produtoId: "pGas", operacao: "SAIDA", origem: "AJUSTE", valor: 2, observacao: "Usado na bancada" });
    await manual({ produtoId: "pGas", operacao: "AJUSTE", valor: 5, observacao: "Conferência" });
    l = await giroDe("pGas");
    expect([l.saldoInicial, l.entradas, l.consumo, l.ajustes, l.saldoFinal, l.valorConsumo]).toEqual([0, 6, 2, 1, 5, 160]);
    expect(l.saldoInicial + l.entradas - l.consumo + l.ajustes).toBe(l.saldoFinal);
  });

  it("Movimentações: a venda sem OS é Venda, e não Ordem de serviço; os cartões contam todos os tipos com o filtro ligado", async () => {
    const { movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    await manual({ produtoId: "pFiltro", operacao: "ENTRADA", origem: "ENTRADA_MANUAL", valor: 9, custoUnitario: 5 });
    await manual({ produtoId: "pFiltro", operacao: "SAIDA", valor: 3, refId: "venda:fat:x" });
    await manual({ produtoId: "pFiltro", operacao: "SAIDA", valor: 1, refId: "os-1" });
    const ver = (sp: Record<string, string>, exportar = false) => movimentacoesDaEmpresa("e1", sp, { comCusto: true, exportar });
    const venda = await ver({ origem: "VENDA" });
    expect(venda.linhas.map((l) => [l.produtoId, l.origem, l.quantidade])).toEqual([["pFiltro", "VENDA", -3]]);
    expect((await ver({ origem: "OS" })).linhas.map((l) => [l.origem, l.quantidade])).toEqual([["OS", -1]]);
    const tudo = await ver({}), so = await ver({ tipo: "SAIDA" });
    expect(so.linhas.every((l) => l.tipo === "SAIDA")).toBe(true);
    expect(so.total).toBe(tudo.resumo.find((r) => r.tipo === "SAIDA")!.movimentos);
    expect(so.resumo).toEqual(tudo.resumo);
    // No arquivo, o resumo é do que foi escolhido
    expect((await ver({ tipo: "SAIDA" }, true)).resumo.filter((r) => r.movimentos).map((r) => r.tipo)).toEqual(["SAIDA"]);
  });

  it("a última compra: a sem nota traz o fornecedor, e a desfeita não conta; o último custo também", async () => {
    const { ultimasCompras } = await import("@/lib/compras/pedido-server");
    const { ultimosCustos } = await import("@/lib/estoque/custo");
    await comprar(compra("pTubo", 10, 20));
    const errada = await comprar(compra("pTubo", 10, 200, { codigoReferencia: "X" }));
    expect((await ultimasCompras("e1", ["pTubo"])).pTubo.valorUnitario).toBe(200);
    // Já recebida, a compra não vira Cancelada: desfazer é Excluir
    expect((await chamar("exclusao/[tipo]/[id]", "DELETE", undefined, { tipo: "pedido-compra", id: errada })).status).toBe(200);
    expect((await ultimasCompras("e1", ["pTubo"])).pTubo).toMatchObject({ valorUnitario: 20, fornecedor: "Fornecedor fC (fictício)" });
    expect((await ultimosCustos("e1", ["pTubo"])).get("pTubo")).toBe(20);
    // A entrada à mão de antes (gravada como Compra, sem referência) vale na comparação com o custo da nota
    await prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId: "pTubo", tipo: "ENTRADA", origem: "COMPRA", quantidade: 10, saldoApos: 20, custoUnitario: 30 } });
    const { custosMedios } = await import("@/lib/estoque/custo");
    expect((await ultimosCustos("e1", ["pTubo"], { excetoNotaId: "nota-x" })).get("pTubo")).toBe(30);
    expect((await custosMedios("e1", ["pTubo"], prisma, { excetoNotaId: "nota-x" })).get("pTubo")).toBe((await custosMedios("e1", ["pTubo"])).get("pTubo"));
  });

  it("a última compra traz o preço pago, e não o custo com frete, impostos e desconto", async () => {
    const { ultimasCompras } = await import("@/lib/compras/pedido-server");
    const { ultimosCustos } = await import("@/lib/estoque/custo");
    const { sugestoesDoEstoque } = await import("@/lib/compras/sugestao-compra-server");
    await prisma.produto.createMany({ data: ["pCap", "pIso"].map((id, k) => ({ id, empresaId: "e1", codigo: 20 + k, nome: `Produto ${id} (fictício)`, unidade: "un", controlaEstoque: true, estoqueMinimo: 900 })) });
    // Sem nota: 10 a R$ 19,90, com R$ 35,00 de frete e R$ 5,00 de desconto
    const comFrete = compra("pCap", 10, 19.9, { frete: 35, desconto: 5, parcelas: [{ vencimento: diaMais(10), valor: 229 }] });
    await comprar(comFrete); await comprar({ ...comFrete, codigoReferencia: "2a" });
    expect((await ultimosCustos("e1", ["pCap"])).get("pCap")).toBe(22.9);
    expect((await ultimasCompras("e1", ["pCap"])).pCap).toMatchObject({ valorUnitario: 19.9, fornecedor: "Fornecedor fC (fictício)" });
    // Com nota: a caixa de 50 a R$ 180,00 é R$ 3,60 por unidade; o custo gravado leva o IPI
    for (const n of [1, 2]) {
      const nota = await prisma.notaCompra.create({ data: {
        empresaId: "e1", fornecedorId: "fA", chaveAcesso: String(n).padStart(44, "0"), numero: `99${n}`, serie: "1", emitenteNome: "Fornecedor fA (fictício)", emitenteCnpj: "11222333000181",
        dataEmissao: new Date(`${diaMais(n)}T12:00:00.000Z`), valorTotal: 388, status: "LANCADA", xml: "<x/>",
        itens: { create: { numeroItem: 1, codigoFornecedor: "ISO", descricaoFornecedor: "ISOLANTE CX", unidade: "CX", quantidade: 2, valorUnitario: 180, valorTotal: 360, fatorConversao: 50, produtoId: "pIso" } },
      } });
      await prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId: "pIso", tipo: "ENTRADA", origem: "COMPRA", quantidade: 100, saldoApos: 100 * n, custoUnitario: 3.88, refId: nota.id } });
    }
    expect((await ultimasCompras("e1", ["pIso"])).pIso.valorUnitario).toBe(3.6);
    const sugestoes = new Map((await sugestoesDoEstoque("e1")).map((s) => [s.produtoId, s]));
    expect([sugestoes.get("pCap")!.valorUnitario, sugestoes.get("pIso")!.valorUnitario]).toEqual([19.9, 3.6]);
  });

  it("devolver a compra que não entrou no estoque abate a conta e não tira do estoque", async () => {
    await prisma.produto.create({ data: { id: "pFora", empresaId: "e1", codigo: 4, nome: "Comprado com o Estoque desligado", unidade: "un", controlaEstoque: true } });
    const id = await comprar(compra("pFora", 5, 10));
    // Como fica quando a compra foi lançada com o módulo Estoque desligado
    await prisma.movimentacaoEstoque.deleteMany({ where: { produtoId: "pFora" } });
    await prisma.produto.update({ where: { id: "pFora" }, data: { saldo: 0 } });
    const rec = await prisma.pedidoCompraRecebimento.findFirst({ where: { pedidoId: id }, include: { itens: true } });
    const d = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { motivo: "Veio trocado", itens: [{ itemId: rec.itens[0].id, quantidade: 2 }] }, { id, recebimentoId: rec.id });
    expect([d.status, d.json.valorDevolvido]).toEqual([200, 20]);
    expect(Number((await prisma.produto.findUnique({ where: { id: "pFora" } })).saldo)).toBe(0);
    expect(Number((await prisma.contaPagar.findFirst({ where: { recebimentoCompraId: rec.id } })).valorTotal)).toBe(30);
  });

  it("a margem que fecha usa o custo médio do Estoque, com o ajuste de custo", async () => {
    const { orcamentosDecididos } = await import("@/lib/ia/orcamento/margem-que-fecha-server");
    await prisma.produto.create({ data: { id: "pMotor", empresaId: "e1", codigo: 5, nome: "Motor", unidade: "un", controlaEstoque: true } });
    await manual({ produtoId: "pMotor", operacao: "ENTRADA", origem: "ENTRADA_MANUAL", valor: 1, custoUnitario: 900 });
    await manual({ produtoId: "pMotor", operacao: "CUSTO_MEDIO", valor: 0, custoUnitario: 500 });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente (fictício)" } });
    await prisma.orcamento.create({ data: {
      empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Troca", status: "APROVADO", totalGeral: 1000, criadoPorId: "uAdm", tokenPublico: "tok-1",
      produtos: { create: [{ produtoId: "pMotor", descricao: "Motor", quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }] },
    } });
    expect((await orcamentosDecididos("e1")).map((o) => o.margem)).toEqual([50]);
  });
});
