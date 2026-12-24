/**
 * Caçada de Compras (12ª volta) com o Prisma real num PostgreSQL real: a cotação escolhida leva o frete e tira o pedido de
 * "Em cotação"; o item incluído depois recebe preço pelo link; o escolhido que desiste dá lugar a outro; "Repetir compra"
 * vale na compra já lançada; a sugestão conhece o fornecedor da compra sem nota; o relatório de Compras conta a compra sem nota.
 *   PG_TESTE_URL=... npx vitest run tests/unit/cacada-compras-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_compras_${process.pid}`;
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

describe.skipIf(!URL_PG)("Caçada de Compras (PostgreSQL real)", () => {
  let prisma: any;
  const COT = "pedidos-compra/[id]/cotacoes", ACAO = "pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]";
  const cotacao = (pedidoId: string, fornecedorId: string) => prisma.cotacaoCompra.findFirst({ where: { pedidoId, fornecedorId } });
  const agir = async (pedidoId: string, fornecedorId: string, acao: string, corpo: unknown = {}) =>
    chamar(ACAO, "POST", corpo, { id: pedidoId, cotacaoId: (await cotacao(pedidoId, fornecedorId)).id, acao });
  const pedido = (id: string) => prisma.pedidoCompraInterno.findUnique({ where: { id }, include: { itens: { orderBy: { id: "asc" } } } });
  const novoPedido = (id: string, extra: Record<string, unknown> = {}) => prisma.pedidoCompraInterno.create({ data: {
    id, empresaId: "e1", numero: id.toUpperCase(), solicitanteId: "uAdm", status: "SOLICITADO",
    itens: { create: [{ id: `${id}-1`, produtoId: "pGas", descricao: "Gás R410A", quantidade: 2, unidade: "kg", valorEstimado: 60 }] }, ...extra,
  } });
  const preco = (id: string, valorUnitario: number) => ({ pedidoItemId: `${id}-1`, valorUnitario, disponivel: true });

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
      { id: "pFiltro", empresaId: "e1", codigo: 2, nome: "Filtro (fictício)", unidade: "un" },
    ] });
    sessao.atual = { user: { id: "uAdm", name: "Ana", email: "uAdm@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("escolher a cotação leva o frete para o pedido e tira de Em cotação; trocar de escolhido troca o frete", async () => {
    await novoPedido("pc1");
    expect((await chamar(COT, "POST", { fornecedorIds: ["fA", "fB"] }, { id: "pc1" })).status).toBe(201);
    expect((await pedido("pc1")).status).toBe("COTANDO");
    await agir("pc1", "fA", "resposta", { precos: [preco("pc1", 50)], frete: 35 });
    await agir("pc1", "fB", "resposta", { precos: [preco("pc1", 70)] });
    const r = await agir("pc1", "fA", "escolher");
    expect([r.status, r.json.total]).toEqual([200, 135]);
    let p = await pedido("pc1");
    expect([p.fornecedorId, p.status, Number(p.frete), Number(p.itens[0].valorEstimado)]).toEqual(["fA", "SOLICITADO", 35, 50]);
    // O escolhido desistiu: o outro, que tinha respondido, assume; o frete do primeiro sai
    expect((await agir("pc1", "fB", "escolher")).status).toBe(200);
    p = await pedido("pc1");
    expect([p.fornecedorId, Number(p.frete), Number(p.itens[0].valorEstimado)]).toEqual(["fB", 0, 70]);
    expect([(await cotacao("pc1", "fA")).situacao, (await cotacao("pc1", "fB")).situacao]).toEqual(["DESCARTADA", "ESCOLHIDA"]);
  });

  it("sem frete na cotação, o frete que a pessoa pôs no pedido fica", async () => {
    await novoPedido("pc2", { frete: 18 });
    await chamar(COT, "POST", { fornecedorIds: ["fA"] }, { id: "pc2" });
    await agir("pc2", "fA", "resposta", { precos: [preco("pc2", 50)] });
    expect((await agir("pc2", "fA", "escolher")).status).toBe(200);
    expect(Number((await pedido("pc2")).frete)).toBe(18);
  });

  it("o descartado sem resposta não é escolhido, mas pedir de novo o traz de volta", async () => {
    await novoPedido("pc3");
    await chamar(COT, "POST", { fornecedorIds: ["fA", "fB"] }, { id: "pc3" });
    await agir("pc3", "fB", "descartar");
    expect((await agir("pc3", "fB", "escolher")).status).toBe(409);
    expect((await chamar(COT, "POST", { fornecedorIds: ["fA", "fB"] }, { id: "pc3" })).json).toEqual({ criadas: 1, jaTinham: 1 });
    expect((await cotacao("pc3", "fB")).situacao).toBe("AGUARDANDO");
    expect(await prisma.cotacaoCompra.count({ where: { pedidoId: "pc3" } })).toBe(2);
  });

  it("item incluído depois de pedir a cotação: o fornecedor responde pelo link; o de outro pedido continua recusado", async () => {
    await novoPedido("pc4");
    await chamar(COT, "POST", { fornecedorIds: ["fA"] }, { id: "pc4" });
    await prisma.pedidoCompraItem.create({ data: { id: "pc4-2", pedidoId: "pc4", produtoId: "pFiltro", descricao: "Filtro", quantidade: 3, unidade: "un" } });
    const token = (await cotacao("pc4", "fA")).tokenPublico;
    const responder = (precos: unknown) => chamar("publico/cotacoes/[token]", "POST", { precos }, { token });
    expect((await responder([preco("pc4", 50), { pedidoItemId: "pc4-2", valorUnitario: 8, disponivel: true }])).status).toBe(200);
    const c = (await chamar(COT, "GET", undefined, { id: "pc4" })).json.cotacoes[0];
    expect(c).toMatchObject({ total: 124, cobertos: 2, completa: true });
    expect((await responder([preco("pc1", 1)])).status).toBe(400);
  });

  it("duas escolhas ao mesmo tempo: fica uma escolhida, e o pedido é dela", async () => {
    await novoPedido("pc5");
    await chamar(COT, "POST", { fornecedorIds: ["fA", "fB"] }, { id: "pc5" });
    await agir("pc5", "fA", "resposta", { precos: [preco("pc5", 50)], frete: 10 });
    await agir("pc5", "fB", "resposta", { precos: [preco("pc5", 40)], frete: 20 });
    await Promise.all([agir("pc5", "fA", "escolher"), agir("pc5", "fB", "escolher")]);
    const escolhidas = await prisma.cotacaoCompra.findMany({ where: { pedidoId: "pc5", situacao: "ESCOLHIDA" } });
    expect(escolhidas).toHaveLength(1);
    const p = await pedido("pc5");
    expect([p.fornecedorId, Number(p.frete)]).toEqual([escolhidas[0].fornecedorId, Number(escolhidas[0].frete)]);
  });

  /* A compra sem nota: 3 kg × R$ 100, frete R$ 30, à vista */
  const compra = (extra: Record<string, unknown> = {}) => ({
    movimento: "COMPRA", tipoCompra: "PRODUTO", dataCompra: hoje, dataRecebimento: hoje, fornecedorId: "fC", categoriaId: "cMat", frete: 30,
    parcelas: [{ vencimento: diaMais(10), valor: 330 }], gerarFinanceiro: true,
    itens: [{ produtoId: "pGas", descricao: "Gás R410A", quantidade: 3, unidade: "kg", valorEstimado: 100 }], ...extra,
  });
  let compraId = "";

  it("Repetir compra ligado numa compra já lançada cria o pedido recorrente, sem mexer nas contas", async () => {
    const r = await chamar("pedidos-compra", "POST", compra());
    expect(r.status).toBe(201);
    compraId = r.json.id;
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" }, select: { numero: true, status: true } });
    const aberta = (await chamar("pedidos-compra/[id]", "GET", undefined, { id: compraId })).json;
    const e = await chamar("pedidos-compra/[id]", "PUT", compra({
      dataRecebimento: aberta.compra.recebidaEm.data, horaRecebimento: aberta.compra.recebidaEm.hora,
      itens: aberta.itens.map((i: any) => ({ id: i.id, produtoId: i.produtoId, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: i.valorCompra })),
      repetir: { frequencia: "MENSAL", intervalo: 1, proximaEm: diaMais(30), fimEm: null },
    }), { id: compraId });
    expect(e.status).toBe(200);
    const regra = await prisma.pedidoCompraRecorrencia.findFirst({ where: { empresaId: "e1" }, include: { itens: true } });
    expect(regra).toMatchObject({ fornecedorId: "fC", frequencia: "MENSAL" });
    expect(regra.itens).toHaveLength(1);
    expect((await pedido(compraId)).recorrenciaId).toBe(regra.id);
    expect(await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" }, select: { numero: true, status: true } })).toEqual(contas);
  });

  it("a compra sem nota entra no relatório de Compras em todas as visões, pelo valor que ficou depois da devolução", async () => {
    const { comprasDaEmpresa, comprasDetalheDaEmpresa } = await import("@/lib/financeiro/compras-relatorio-server");
    const c = await comprasDaEmpresa("e1", {});
    expect([c.total.valor, c.total.notas, c.linhas.map((l) => [l.nome, l.total])]).toEqual([330, 1, [["Materiais", 330]]]);
    const rec = await prisma.pedidoCompraRecebimento.findFirst({ where: { pedidoId: compraId }, include: { itens: true } });
    const d = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { motivo: "Veio trocado", itens: [{ itemId: rec.itens[0].id, quantidade: 1 }] }, { id: compraId, recebimentoId: rec.id });
    expect(d.status).toBe(200);
    expect((await comprasDaEmpresa("e1", {})).total.valor).toBe(220);
    // O mesmo número da conta a pagar que sobrou
    expect(Number((await prisma.contaPagar.findFirst({ where: { recebimentoCompraId: rec.id } })).valorTotal)).toBe(220);
    // Na Competência a origem é Compra, como a da nota
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    expect((await competenciaDaEmpresa("e1", { mes: hoje.slice(0, 7) })).todas.map((l) => [l.origem, l.valor])).toEqual([["COMPRA", 220]]);
    const notas = (await comprasDetalheDaEmpresa("e1", { visao: "notas" })).notas!;
    expect(notas.linhas).toMatchObject([{ pedidoId: compraId, dia: hoje, fornecedor: "Fornecedor fC (fictício)", categoria: "Materiais", itens: 1, valor: 220 }]);
    const itens = (await comprasDetalheDaEmpresa("e1", { visao: "itens" })).itens!;
    expect(itens.linhas).toMatchObject([{ nome: "Gás R410A (fictício)", quantidade: 2, bruto: 200, acrescimo: 20, valor: 220 }]);
    const { hrefDaCompra } = await import("@/lib/financeiro/compras-detalhe");
    expect(hrefDaCompra(itens.linhas[0])).toBe(`/compras/pedidos/${compraId}`);
    expect(hrefDaCompra({ notaId: "n1" })).toBe("/estoque/notas/n1");
    // Fora do período e na outra empresa, nada
    expect((await comprasDaEmpresa("e1", { de: diaMais(1), ate: diaMais(2) })).total.valor).toBe(0);
    expect((await comprasDaEmpresa("e2", {})).total.valor).toBe(0);
  });

  it("a compra que chega em partes: trocar a data depois da primeira entrega não tira do mês o que já entrou nele", async () => {
    const { comprasDaEmpresa, comprasDetalheDaEmpresa } = await import("@/lib/financeiro/compras-relatorio-server");
    const de = "2025-12-01", ate = "2025-12-31", jan = { de: "2026-01-01", ate: "2026-01-31" };
    const corpo = (dataCompra: string) => compra({
      movimento: "PEDIDO", dataCompra, prazoNecessario: "2026-01-20", dataRecebimento: null, frete: 0, parcelas: [{ vencimento: "2026-01-20", valor: 300 }], codigoReferencia: "PARTES",
      itens: [{ produtoId: "pFiltro", descricao: "Filtro", quantidade: 3, unidade: "un", valorEstimado: 100 }],
    });
    const id = (await chamar("pedidos-compra", "POST", corpo("2025-12-14"))).json.id;
    const receber = async (quantidade: number) => {
      const aberta = (await chamar("pedidos-compra/[id]", "GET", undefined, { id })).json;
      const r = await chamar("pedidos-compra/[id]/recebimentos", "POST", { itens: [{ pedidoItemId: aberta.itens[0].id, quantidade, valorUnitario: 100 }], parcelas: 1, primeiroVencimento: "2026-01-20" }, { id });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    };
    await receber(2);
    const aberta = (await chamar("pedidos-compra/[id]", "GET", undefined, { id })).json;
    const e = await chamar("pedidos-compra/[id]", "PUT", { ...corpo("2026-01-05"), itens: corpo("").itens.map((i, k) => ({ ...i, id: aberta.itens[k].id })) }, { id });
    expect(e.status, JSON.stringify(e.json)).toBe(200);
    await receber(1);
    // A conta da primeira entrega continua em dezembro, e o relatório com ela
    expect([(await comprasDaEmpresa("e1", { de, ate })).total.valor, (await comprasDaEmpresa("e1", jan)).total.valor]).toEqual([200, 100]);
    expect((await comprasDetalheDaEmpresa("e1", { visao: "notas", de, ate })).notas!.linhas).toMatchObject([{ pedidoId: id, dia: "2025-12-14", valor: 200 }]);
    expect((await comprasDetalheDaEmpresa("e1", { visao: "notas", ...jan })).notas!.linhas).toMatchObject([{ pedidoId: id, dia: "2026-01-05", valor: 100 }]);
  });

  it("a sugestão de compra traz o fornecedor da compra sem nota, e a compra desfeita não conta como histórico", async () => {
    const { sugestoesDoEstoque } = await import("@/lib/compras/sugestao-compra-server");
    const nova = (n: number) => compra({ codigoReferencia: `R${n}`, frete: 0, parcelas: [{ vencimento: diaMais(10), valor: 300 }] });
    for (const n of [1, 2]) expect((await chamar("pedidos-compra", "POST", nova(n))).status).toBe(201);
    let s = (await sugestoesDoEstoque("e1")).find((x) => x.produtoId === "pGas")!;
    expect([s.fornecedor, s.vezes]).toEqual(["Fornecedor fC (fictício)", 3]);
    const ultima = await prisma.pedidoCompraInterno.findFirst({ where: { empresaId: "e1", codigoReferencia: "R2" } });
    const aberta = (await chamar("pedidos-compra/[id]", "GET", undefined, { id: ultima.id })).json;
    const c = await chamar("pedidos-compra/[id]", "PUT", { ...nova(2), movimento: "CANCELADA", motivoCancelamento: "Lançada errada", itens: aberta.itens.map((i: any) => ({ id: i.id, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade })) }, { id: ultima.id });
    expect(c.status).toBe(200);
    s = (await sugestoesDoEstoque("e1")).find((x) => x.produtoId === "pGas")!;
    expect(s.vezes).toBe(2);
  });

  it("a compra em três parcelas é uma linha só na Competência, com 3x e a soma no centavo, e o detalhe da parcela mostra as irmãs", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { detalheContaPagar } = await import("@/lib/financeiro/conta-pagar-detalhe-server");
    const antes = await competenciaDaEmpresa("e1", { mes: hoje.slice(0, 7) });
    const r = await chamar("pedidos-compra", "POST", compra({ frete: 0, codigoReferencia: "3X", parcelas: [[30, 33.33], [60, 33.33], [90, 33.34]].map(([d, valor]) => ({ vencimento: diaMais(d), valor })),
      itens: [{ produtoId: "pGas", descricao: "Gás R410A", quantidade: 1, unidade: "kg", valorEstimado: 100 }] }));
    expect(r.status).toBe(201);
    const contas = await prisma.contaPagar.findMany({ where: { recebimentoCompra: { pedidoId: r.json.id } }, orderBy: { parcelaNumero: "asc" }, select: { id: true, numero: true } });
    expect(contas).toHaveLength(3);
    const c = await competenciaDaEmpresa("e1", { mes: hoje.slice(0, 7) });
    expect(c.todas).toHaveLength(antes.todas.length + 1);
    expect(c.todas.find((l) => l.contaId === contas[0].id)).toMatchObject({ valor: 100, condicao: "3x", origem: "COMPRA", numero: contas[0].numero, parcelas: contas });
    const d = await detalheContaPagar("e1", contas[1].id, { permissoes: null, role: "ADMIN" } as never);
    expect(d!.parcelas.map((x) => [x.id, x.valorTotal])).toEqual([[contas[0].id, 33.33], [contas[1].id, 33.33], [contas[2].id, 33.34]]);
  });
});
