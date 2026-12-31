/**
 * Frente E, itens 11 e 12 — Compras por categoria, Giro e curva ABC e Movimentações de estoque, Prisma real, PostgreSQL
 * real. Os números conferidos à mão contra os registros gravados (hoje = 10/03/2026):
 *  - as compras: só a nota LANÇADA, pela emissão no dia de Brasília (01/02 às 01h UTC é 31/01), por categoria;
 *  - o giro: o saldo de antes do período lido do razão (a entrada de 28/02 às 23h de Brasília), o consumo líquido, o
 *    estoque médio até hoje, a curva (A até 80% acumulado) e o custo médio das entradas;
 *  - as movimentações do mês, o filtro do tipo e o resumo; o técnico não vê custo;
 *  - a outra empresa fica de fora; as páginas e o Exportar; a permissão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/compras-estoque-relatorios-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_compras_estoque_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-03-10T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/estoque", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais(), role = "OPERADOR") => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role, permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Compras por categoria e relatórios do estoque (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const nota = (p: { empresaId?: string; fornecedor: string; status?: string; emissao: string; valor: number; categoria?: string | null }) => {
    n += 1;
    return prisma.notaCompra.create({ data: {
      empresaId: p.empresaId ?? "e1", fornecedorId: p.fornecedor, chaveAcesso: `chave-${n}`, numero: String(n), serie: "1",
      dataEmissao: new Date(p.emissao), valorTotal: p.valor, status: p.status ?? "LANCADA", xml: "<nfe/>", emitenteNome: "F", emitenteCnpj: "1",
      categoriaId: p.categoria ?? null, ...((p.status ?? "LANCADA") === "LANCADA" && { lancadaEm: new Date(p.emissao) }),
    } });
  };
  const mov = (produtoId: string, data: string, tipo: string, origem: string, quantidade: number, saldoApos: number, custoUnitario: number | null = null, empresaId = "e1") =>
    prisma.movimentacaoEstoque.create({ data: { empresaId, produtoId, data: new Date(data), tipo, origem, quantidade, saldoApos, custoUnitario, usuarioId: "uA" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Lima", email: "ana@x.com", senha: "x" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Distribuidora Exemplo" }, { id: "f2", empresaId: "e1", nome: "Ferragens Fictícias" },
      { id: "f9", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cMat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" }, { id: "cFer", empresaId: "e1", nome: "Ferramentas", tipo: "DESPESA" },
    ] });
    const n1 = await nota({ fornecedor: "f1", emissao: "2026-01-15T15:00:00Z", valor: 5000, categoria: "cMat" });
    await nota({ fornecedor: "f1", emissao: "2026-02-01T01:00:00Z", valor: 300, categoria: "cMat" }); // 31/01 em Brasília
    const n3 = await nota({ fornecedor: "f2", emissao: "2026-01-20T15:00:00Z", valor: 1200.5, categoria: "cFer" });
    const n4 = await nota({ fornecedor: "f1", emissao: "2026-03-05T15:00:00Z", valor: 800 });
    await nota({ fornecedor: "f2", emissao: "2026-03-06T15:00:00Z", valor: 999, categoria: "cMat", status: "IMPORTADA" });
    await nota({ fornecedor: "f2", emissao: "2025-12-30T15:00:00Z", valor: 777, categoria: "cMat" });
    await nota({ empresaId: "e2", fornecedor: "f9", emissao: "2026-02-10T15:00:00Z", valor: 4444 });

    await prisma.produto.createMany({ data: [
      { id: "P1", empresaId: "e1", codigo: 1, nome: "Gás R-410A", unidade: "kg", saldo: 100 },
      { id: "P2", empresaId: "e1", codigo: 2, nome: "Capacitor 35uF", unidade: "un", saldo: 0 },
      { id: "P5", empresaId: "e1", codigo: 5, nome: "Tubo de cobre 1/4", unidade: "m", saldo: 8 },
      { id: "P6", empresaId: "e1", codigo: 6, nome: "Sem movimento", unidade: "un", saldo: 0 },
      { id: "P9", empresaId: "e2", codigo: 1, nome: "Da outra empresa", unidade: "un", saldo: 1 },
    ] });
    // Os itens das notas: a 1 tem frete (itens 4.900, nota 5.000) e o capacitor em caixas de 10; a 2 não tem itens
    const item = (notaId: string, numeroItem: number, produtoId: string | null, descricao: string, unidade: string, quantidade: number, valorTotal: number, fatorConversao = 1) =>
      prisma.notaCompraItem.create({ data: {
        notaId, numeroItem, codigoFornecedor: `C${numeroItem}`, descricaoFornecedor: descricao, unidade, quantidade, valorUnitario: valorTotal / quantidade,
        valorTotal, fatorConversao, produtoId,
      } });
    await item(n1.id, 1, "P1", "GAS 410A 1KG", "KG", 20, 4000);
    await item(n1.id, 2, "P2", "CAPACITOR CX10", "CX", 2, 900, 10);
    await item(n3.id, 1, null, "Alicate amperímetro", "UN", 1, 1200.5);
    await item(n4.id, 1, "P1", "GAS 410A 1KG", "KG", 10, 800);
    await mov("P5", "2026-01-10T15:00:00Z", "ENTRADA", "COMPRA", 8, 8, 5);
    await mov("P1", "2026-03-01T02:00:00Z", "ENTRADA", "COMPRA", 100, 100, 10); // 28/02 às 23h em Brasília: antes do período
    await mov("P2", "2026-03-02T15:00:00Z", "ENTRADA", "COMPRA", 50, 50, 2);
    await mov("P1", "2026-03-03T15:00:00Z", "SAIDA", "OS", -30, 70);
    await mov("P2", "2026-03-04T15:00:00Z", "SAIDA", "AJUSTE", -50, 0);
    await mov("P1", "2026-03-06T15:00:00Z", "RESERVA", "OS", -20, 50);
    await mov("P1", "2026-03-06T16:00:00Z", "RESERVA", "OS", 5, 55);
    await mov("P1", "2026-03-08T15:00:00Z", "DEVOLUCAO", "OS", 5, 60);
    await mov("P1", "2026-03-09T15:00:00Z", "ENTRADA", "COMPRA", 40, 100, 10);
    await mov("P9", "2026-03-05T15:00:00Z", "ENTRADA", "COMPRA", 1, 1, 99, "e2");
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("compras: só a nota lançada, pela emissão em Brasília, por categoria e mês; o ano de hoje sem período", async () => {
    const { comprasDaEmpresa } = await import("@/lib/financeiro/compras-relatorio-server");
    const c = await comprasDaEmpresa("e1", {}, AGORA);
    expect(c.meses).toHaveLength(12);
    expect(c.linhas.map((l) => [l.nome, l.valores.slice(0, 3), l.total, l.notas, l.percentual])).toEqual([
      ["Materiais", [5300, 0, 0], 5300, 2, 72.6], ["Ferramentas", [1200.5, 0, 0], 1200.5, 1, 16.4], ["Sem categoria", [0, 0, 800], 800, 1, 11],
    ]);
    expect(c.total).toEqual({ valor: 7300.5, notas: 4, fornecedores: 2, mediaMes: 3650.25 });
    const fev = await comprasDaEmpresa("e1", { mes: "2026-02" }, AGORA);
    expect(fev.total.notas).toBe(0);
    const tudo = await comprasDaEmpresa("e1", { periodo: "todos" }, AGORA);
    expect([tudo.meses[0].mes, tudo.meses.at(-1)!.mes, tudo.total.valor]).toEqual(["2025-12", "2026-03", 8077.5]);
  });

  it("compras por produto, relação das notas e dos itens: o valor da nota repartido pelos itens, o mesmo total", async () => {
    const { comprasDetalheDaEmpresa, comprasDaEmpresa } = await import("@/lib/financeiro/compras-relatorio-server");
    const pr = (await comprasDetalheDaEmpresa("e1", { visao: "produtos" }, {}, AGORA)).produtos!;
    // 5.000 sobre itens de 4.000 e 900: 4.081,63 e 918,37 (o centavo que sobra vai para o maior resto)
    expect(pr.linhas.map((l) => [l.nome, l.quantidade, l.unidade, l.notas, l.fornecedores, l.valor, l.percentual, l.custoMedio])).toEqual([
      ["Gás R-410A", 30, "kg", 2, 1, 4881.63, 69.7, 162.72],
      ["Alicate amperímetro", 1, "UN", 1, 1, 1200.5, 17.1, 1200.5],
      ["Capacitor 35uF", 20, "un", 1, 1, 918.37, 13.1, 45.92],
    ]);
    expect([pr.total.valor, pr.semItens, pr.comprado]).toEqual([7000.5, { notas: 1, valor: 300 }, 7300.5]);
    // O mesmo total das Compras por categoria
    expect(pr.comprado).toBe((await comprasDaEmpresa("e1", {}, AGORA)).total.valor);
    const notas = (await comprasDetalheDaEmpresa("e1", { visao: "notas" }, {}, AGORA)).notas!;
    expect(notas.linhas.map((l) => [l.dia, l.numero, l.fornecedor, l.categoria, l.itens, l.valor])).toEqual([
      ["2026-01-15", "1", "Distribuidora Exemplo", "Materiais", 2, 5000], ["2026-01-20", "3", "Ferragens Fictícias", "Ferramentas", 1, 1200.5],
      ["2026-01-31", "2", "Distribuidora Exemplo", "Materiais", 0, 300], ["2026-03-05", "4", "Distribuidora Exemplo", "Sem categoria", 1, 800],
    ]);
    expect(notas.total).toEqual({ notas: 4, valor: 7300.5, fornecedores: 2 });
    const itens = (await comprasDetalheDaEmpresa("e1", { visao: "itens", por: "25" }, {}, AGORA)).itens!;
    expect(itens.linhas.map((l) => [l.numero, l.nome, l.quantidade, l.valor])).toEqual([
      ["1", "Gás R-410A", 20, 4081.63], ["1", "Capacitor 35uF", 20, 918.37], ["3", "Alicate amperímetro", 1, 1200.5], ["4", "Gás R-410A", 10, 800],
    ]);
    expect([itens.total.valor, itens.linhasTotal, itens.pagina]).toEqual([7000.5, 4, 1]);
  });

  it("compras por fornecedor: cada mês aberto por fornecedor, com o total das Compras por categoria", async () => {
    const { relatorioMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const quem = { id: "uA", permissoes: permissoesTotais(), role: "ADMIN" };
    const r = await relatorioMontado("e1", modeloPorId("compras-fornecedor")!, {}, quem, AGORA);
    const k = (id: string) => r.quadro.colunas.findIndex((c) => c.id === id);
    expect(r.quadro.linhas.map((l) => [l.celulas[k("liquido")], l.filhas!.map((f) => [f.rotulo, f.celulas[k("notas")], f.celulas[k("liquido")]])])).toEqual([
      [6500.5, [["Distribuidora Exemplo", 2, 5300], ["Ferragens Fictícias", 1, 1200.5]]],
      [800, [["Distribuidora Exemplo", 1, 800]]],
    ]);
    expect([r.quadro.total![k("notas")], r.quadro.total![k("liquido")]]).toEqual([4, 7300.5]);
    // O item detalhado fecha com o valor da nota: bruto − desconto + frete e outros
    const { comprasDetalheDaEmpresa } = await import("@/lib/financeiro/compras-relatorio-server");
    const itens = (await comprasDetalheDaEmpresa("e1", { visao: "itens", por: "25" }, {}, AGORA)).itens!;
    for (const i of itens.linhas) expect(Math.round((i.bruto - i.desconto + i.acrescimo) * 100), i.nome).toBe(Math.round(i.valor * 100));
    expect(itens.linhas.map((i) => [i.bruto, i.acrescimo])).toEqual([[4000, 81.63], [900, 18.37], [1200.5, 0], [800, 0]]);
  });

  it("giro e curva ABC: o saldo de antes lido do razão, o consumo líquido, o médio até hoje e o custo médio", async () => {
    const { giroDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const r = await giroDaEmpresa("e1", { mes: "2026-03" }, AGORA);
    expect(r.dias).toBe(10);
    expect(r.linhas.map((l) => [l.nome, l.classe, l.saldoInicial, l.consumo, l.saldoFinal, l.estoqueMedio, l.giro, l.cobertura, l.custoMedio, l.valorConsumo, l.acumulado, l.valorEstoque])).toEqual([
      ["Gás R-410A", "A", 100, 40, 100, 78, 0.5, 25, 10, 400, 80, 1000],
      ["Capacitor 35uF", "B", 0, 50, 0, 10, 5, null, 2, 100, 100, 0],
      ["Tubo de cobre 1/4", "sem", 8, 0, 8, 8, 0, null, 5, 0, 0, 40],
    ]);
    // 500 ÷ (780 + 20 + 40)
    expect(r.total).toEqual({ produtos: 3, valorConsumo: 500, valorEstoque: 1040, giro: 0.6 });

    // O separado para OS, ainda não usado (10 − 4), soma ao valor em estoque de hoje; no período que já passou, não
    await prisma.cliente.create({ data: { id: "cli", empresaId: "e1", nome: "Cliente Exemplo" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "cli", criadoPorId: "uA", descricao: "Carga de gás" } });
    await prisma.osItemOrcamento.create({ data: { id: "it1", ordemServicoId: "os1", tipo: "PRODUTO", descricao: "Gás R-410A", quantidade: 10, valorUnitario: 0, valorTotal: 0, produtoId: "P1" } });
    await prisma.osMaterial.create({ data: { ordemServicoId: "os1", osItemId: "it1", produtoId: "P1", descricao: "Gás R-410A", unidade: "kg", comportamento: "INCLUSO_NO_SERVICO",
      quantidade: 10, quantidadePadrao: 10, valorVendaUnit: 0, quantidadeSeparada: 10, quantidadeConsumida: 4, estadoSeparacao: "CONSUMIDO" } });
    const hoje = await giroDaEmpresa("e1", { mes: "2026-03" }, AGORA), fevereiro = await giroDaEmpresa("e1", { mes: "2026-02" }, AGORA);
    expect(hoje.linhas.map((l) => l.valorEstoque)).toEqual([1060, 0, 40]);
    expect(hoje.total).toEqual({ ...r.total, valorEstoque: 1100 });
    expect(fevereiro.linhas.find((l) => l.produtoId === "P1")!.valorEstoque).toBe(1000);
    await prisma.ordemServico.delete({ where: { id: "os1" } });
  });

  it("movimentações: o mês, o filtro, o resumo e o custo", async () => {
    const { movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const r = await movimentacoesDaEmpresa("e1", { mes: "2026-03" }, { comCusto: true }, AGORA);
    expect(r.total).toBe(7);
    expect(r.linhas[0]).toMatchObject({ produto: "1 · Gás R-410A", tipo: "ENTRADA", quantidade: 40, saldoApos: 100, custoUnitario: 10, valor: 400, usuario: "Ana Lima" });
    expect(r.resumo.map((x) => [x.tipo, x.movimentos, x.valor])).toEqual([["ENTRADA", 2, 500], ["SAIDA", 2, 400], ["TRANSFERENCIA", 0, 0], ["RESERVA", 2, 150], ["DEVOLUCAO", 1, 50], ["AJUSTE", 0, 0]]);
    const saidas = await movimentacoesDaEmpresa("e1", { mes: "2026-03", tipo: "SAIDA" }, { comCusto: false }, AGORA);
    expect(saidas.linhas.map((l) => [l.produto, l.origem, l.quantidade, l.custoUnitario])).toEqual([["2 · Capacitor 35uF", "AJUSTE", -50, null], ["1 · Gás R-410A", "OS", -30, null]]);
    const pag = await movimentacoesDaEmpresa("e1", { mes: "2026-03", por: "25", pagina: "9" }, { comCusto: true }, AGORA);
    expect(pag.pagina).toBe(1);
  });

  it("as páginas e o Exportar; a permissão; o técnico não vê o giro nem o custo", async () => {
    entrar();
    const { default: Compras } = await import("@/app/(dashboard)/financeiro/relatorios/compras-categorias/page");
    expect(renderToStaticMarkup(await Compras({ searchParams: Promise.resolve({ periodo: "ano", ref: "2026-03-10" }) }))).toContain("data-relatorio-compras");
    const { default: Giro } = await import("@/app/(dashboard)/estoque/relatorios/giro-abc/page");
    expect(renderToStaticMarkup(await Giro({ searchParams: Promise.resolve({ mes: "2026-03" }) }))).toContain("Gás R-410A");
    const { default: Movs } = await import("@/app/(dashboard)/estoque/relatorios/movimentacoes/page");
    expect(renderToStaticMarkup(await Movs({ searchParams: Promise.resolve({ mes: "2026-03" }) }))).toContain("data-relatorio-movimentacoes");

    const rotas = {
      compras: (await import("@/app/api/financeiro/relatorios/compras-categorias/route")).GET,
      giro: (await import("@/app/api/estoque/relatorios/giro-abc/route")).GET,
      movs: (await import("@/app/api/estoque/relatorios/movimentacoes/route")).GET,
    };
    const req = (r: string, q: string) => new NextRequest(`http://localhost/api/${r}?${q}`);
    const csv = await rotas.compras(req("financeiro/relatorios/compras-categorias", "formato=csv&de=2026-01-01&ate=2026-12-31"));
    expect(csv.headers.get("content-disposition")).toContain("compras-por-categoria-2026.csv");
    const tc = await csv.text();
    expect(tc).toContain("Materiais");
    expect(tc).not.toContain("4444");
    // As visões: a página e o Exportar de cada uma. O período vai na URL: sem ele a tela abre no ano de hoje, e as notas são de 2026
    for (const [visao, texto] of [["produtos", "Gás R-410A"], ["notas", "Ferragens Fictícias"], ["itens", "Alicate amperímetro"]] as const) {
      expect(renderToStaticMarkup(await Compras({ searchParams: Promise.resolve({ visao, periodo: "ano", ref: "2026-03-10" }) }))).toContain(texto);
      const r = await rotas.compras(req("financeiro/relatorios/compras-categorias", `formato=csv&visao=${visao}&de=2026-01-01&ate=2026-12-31`));
      expect(r.headers.get("content-disposition")).toContain({ produtos: "compras-por-produto-2026", notas: "relacao-das-compras-2026", itens: "produtos-comprados-2026" }[visao]);
      expect(await r.text()).toContain(texto);
      expect((await rotas.compras(req("x", `formato=pdf&visao=${visao}`))).status).toBe(200);
    }
    const giro = await rotas.giro(req("estoque/relatorios/giro-abc", "formato=csv&mes=2026-03&classe=A"));
    expect(giro.headers.get("content-disposition")).toContain("giro-de-estoque-2026-03.csv");
    const tg = await giro.text();
    expect(tg).toContain("Gás R-410A");
    expect(tg).not.toContain("Capacitor");
    const movs = await rotas.movs(req("estoque/relatorios/movimentacoes", "formato=csv&mes=2026-03"));
    expect(await movs.text()).toContain("Custo unitário");
    for (const f of ["pdf", "xlsx"]) {
      expect((await rotas.compras(req("x", `formato=${f}`))).status).toBe(200);
      expect((await rotas.giro(req("x", `formato=${f}&mes=2026-03`))).status).toBe(200);
      expect((await rotas.movs(req("x", `formato=${f}&mes=2026-03`))).status).toBe(200);
    }

    // Só o estoque: sem as compras; o técnico com estoque: as movimentações sem custo, sem o giro
    entrar(montarPermissoes({ estoque: ["visualizar"] }));
    expect((await rotas.compras(req("x", "formato=csv"))).status).toBe(403);
    await expect(Compras({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    entrar(montarPermissoes({ estoque: ["visualizar"] }), "TECNICO");
    expect((await rotas.giro(req("x", "formato=csv"))).status).toBe(403);
    await expect(Giro({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    const tecnico = await rotas.movs(req("x", "formato=csv&mes=2026-03"));
    expect(tecnico.status).toBe(200);
    expect(await tecnico.text()).not.toContain("Custo unitário");
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await rotas.movs(req("x", "formato=csv"))).status).toBe(403);
    expect((await rotas.compras(req("x", "formato=csv"))).status).toBe(200);
    sessao.atual = null;
    for (const r of Object.values(rotas)) expect((await r(req("x", "formato=csv"))).status).toBe(401);
    entrar();
  });
});
