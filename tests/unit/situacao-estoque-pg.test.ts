/**
 * SITUAÇÃO DE ESTOQUE como no Conta Azul, em PostgreSQL real (schema descartável; pulado sem PG_TESTE_URL): abre em
 * Disponível, filtra por categoria e local, ordena pelos custos, soma os filtrados e edita na lista (tudo ou nada).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `t_sit_est_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ user: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => (sessao.user ? { user: sessao.user } : null) }));

let prisma: any;
let mod: typeof import("@/lib/estoque/servidor");
const ana = { id: "ana", empresaId: "e1", role: "ADMIN", permissoes: null };
const lista = async (qs = "", o: any = { comCusto: true, abaPadrao: "disponivel" }) => mod.listarEstoque("e1", Object.fromEntries(new URLSearchParams(qs)) as any, o);
const ids = async (qs = "") => (await lista(qs)).itens.map((i) => i.id);
async function editar(corpo: unknown) {
  const { POST } = await import("@/app/api/estoque/edicao-lote/route");
  const r = await POST(new NextRequest("http://localhost/api/estoque/edicao-lote", { method: "POST", body: JSON.stringify(corpo) }));
  return { status: r.status, corpo: await r.json() };
}
const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);

describe.skipIf(!URL_PG)("Situação de estoque (PostgreSQL real)", () => {
  beforeAll(async () => {
    const dbUrl = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: dbUrl }, stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    mod = await import("@/lib/estoque/servidor");
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e@outra.ficticio" } });
    await prisma.usuario.create({ data: { id: "ana", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.categoriaProduto.create({ data: { id: "gas", empresaId: "e1", nome: "Gases" } });
    await prisma.localEstoque.createMany({ data: [
      { id: "alm", empresaId: "e1", nome: "Almoxarifado", principal: true, padrao: true }, { id: "fil", empresaId: "e1", nome: "Filial" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "a", empresaId: "e1", codigo: 1, sku: "GAS-410", nome: "Gás", unidade: "kg", categoriaProdutoId: "gas", valorPadrao: 90 },
      { id: "b", empresaId: "e1", codigo: 2, nome: "Fita", unidade: "un", valorPadrao: 5 },
      { id: "c", empresaId: "e1", codigo: 3, nome: "Suporte", unidade: "un" },
      { id: "d", empresaId: "e1", codigo: 4, nome: "Tubo", unidade: "m" },
      { id: "x", empresaId: "e2", codigo: 1, nome: "De outra", unidade: "un" },
    ] });
    const m = (produtoId: string, operacao: any, valor: number, extra = {}) => mod.movimentar({ empresaId: "e1", produtoId, operacao, valor, ...extra });
    await m("a", "ENTRADA", 10, { custoUnitario: 50 });
    await m("b", "ENTRADA", 4, { custoUnitario: 2, localId: "fil" });
    await m("b", "ENTRADA", 6, { custoUnitario: 2 });
    await m("d", "SAIDA", 2);
    await mod.movimentar({ empresaId: "e2", produtoId: "x", operacao: "ENTRADA", valor: 9 });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { sessao.user = ana; });

  it("abre em Disponível; com o filtro de situação, em Todos (o aviso de saldo negativo não abre vazio)", async () => {
    const r = await lista();
    expect([r.aba, r.itens.map((i) => i.id)]).toEqual(["disponivel", ["b", "a"]]);
    expect(r.contagemAbas).toEqual({ disponivel: 2, reservado: 0, esgotado: 2, todos: 4 });
    expect(await ids("situacao=negativo")).toEqual(["d"]);
    expect(await ids("aba=esgotado")).toEqual(["c", "d"]);
  });

  it("linha 732: os números da faixa acompanham a pesquisa e os filtros, e são o que a lista mostra ao clicar", async () => {
    const faixa = async (qs = "") => (await lista(qs)).contagemSituacao;
    expect(await faixa()).toEqual({ semEstoque: 1, abaixo: 0, negativo: 1 });
    expect(await faixa("busca=gas")).toEqual({ semEstoque: 0, abaixo: 0, negativo: 0 });
    expect(await faixa("busca=tubo")).toEqual({ semEstoque: 0, abaixo: 0, negativo: 1 });
    expect(await faixa("categoria=gas")).toEqual({ semEstoque: 0, abaixo: 0, negativo: 0 });
    // Com um deles ligado, os outros continuam contando
    expect(await faixa("situacao=negativo")).toEqual({ semEstoque: 1, abaixo: 0, negativo: 1 });
    expect((await lista("busca=tubo&situacao=negativo")).total).toBe(1);
  });

  it("filtra por categoria, sem categoria e local; no local, o disponível é o dele", async () => {
    expect(await ids("categoria=gas")).toEqual(["a"]);
    expect(await ids("categoria=sem")).toEqual(["b"]);
    const r = await lista("local=fil");
    expect(r.itens.map((i) => [i.id, i.saldo, i.custoTotal])).toEqual([["b", 4, 8]]);
    expect(r.totais).toEqual({ disponivel: 4, custo: 8 });
    expect((await lista()).itens[0].locais).toEqual([{ id: "alm", nome: "Almoxarifado", quantidade: 6 }, { id: "fil", nome: "Filial", quantidade: 4 }]);
    // o local de outra empresa não filtra
    expect((await lista("local=outro")).local).toBeNull();
  });

  it("soma todos os filtrados, não só a página, e só mostra custo a quem vê custo", async () => {
    expect((await lista()).totais).toEqual({ disponivel: 20, custo: 520 });
    await prisma.produto.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ id: `z${i}`, empresaId: "e1", codigo: 100 + i, nome: `Zinco ${i}`, unidade: "un", saldo: 1 })) });
    const r = await lista("por=25");
    expect([r.itens.length, r.total, r.totais.disponivel]).toEqual([25, 32, 50]);
    await prisma.produto.deleteMany({ where: { empresaId: "e1", nome: { startsWith: "Zinco" } } });
    expect((await lista("", { abaPadrao: "disponivel" })).totais).toEqual({ disponivel: 20, custo: null });
  });

  it("ordena por custo médio, custo total, preço e SKU, com os sem valor por último", async () => {
    expect(await ids("aba=todos&ordem=custoMedio&dir=desc")).toEqual(["a", "b", "c", "d"]);
    expect((await ids("aba=todos&ordem=custoTotal")).slice(0, 2)).toEqual(["b", "a"]);
    expect((await ids("aba=todos&ordem=preco")).slice(0, 2)).toEqual(["b", "a"]);
    expect((await ids("aba=todos&ordem=sku"))[0]).toBe("a");
    expect(await ids("busca=gas-4")).toEqual(["a"]);
  });

  it("edita na lista: o saldo vira ajuste no local padrão e o custo vira ajuste de custo médio", async () => {
    expect(await editar({ itens: [{ produtoId: "a", visto: 10, saldo: "12", custo: 55 }, { produtoId: "b", visto: 10, saldo: 9 }] })).toEqual({ status: 200, corpo: { produtos: 2 } });
    const r = await lista();
    expect(r.itens.map((i) => [i.id, i.saldo, i.custoMedio])).toEqual([["b", 9, 2], ["a", 12, 55]]);
    expect(r.itens[0].locais).toEqual([{ id: "alm", nome: "Almoxarifado", quantidade: 5 }, { id: "fil", nome: "Filial", quantidade: 4 }]);
    const { MANUAL_NO_RAZAO } = await import("@/lib/estoque/movimentacao-manual-server");
    expect(await prisma.movimentacaoEstoque.count({ where: { empresaId: "e1", observacao: { contains: "Edição em lote" }, ...MANUAL_NO_RAZAO } })).toBe(3);
    // com o filtro Local, o saldo é o daquele local
    expect((await editar({ localId: "fil", itens: [{ produtoId: "b", visto: 4, saldo: 7 }] })).status).toBe(200);
    expect(await saldo("b")).toBe(12);
    expect(await mod.conferirSaldos("e1")).toEqual([]);
  });

  it("tudo ou nada: o saldo que mudou enquanto a lista estava aberta recusa a edição inteira, com o nome do produto", async () => {
    const r = await editar({ itens: [{ produtoId: "a", visto: 12, saldo: 1 }, { produtoId: "b", visto: 9, saldo: 1 }] });
    expect(r).toEqual({ status: 400, corpo: { erro: "Fita: o saldo mudou para 12 un. Confira a lista e edite de novo." } });
    expect([await saldo("a"), await saldo("b")]).toEqual([12, 12]);
  });

  it("recusa produto de outra empresa, corpo inválido e quem não pode", async () => {
    expect((await editar({ itens: [{ produtoId: "x", visto: 9, saldo: 1 }] })).status).toBe(400);
    expect(Number((await prisma.produto.findUnique({ where: { id: "x" } })).saldo)).toBe(9);
    expect((await editar({ itens: [{ produtoId: "a", visto: 12, saldo: -1 }] })).status).toBe(400);
    expect((await editar({ itens: [{ produtoId: "a", visto: 12 }] })).corpo.erro).toBe("Nenhum valor mudou.");
    expect((await editar({ itens: [] })).status).toBe(400);
    sessao.user = { ...ana, role: "OPERADOR", permissoes: { estoque: { visualizar: true } } };
    expect((await editar({ itens: [{ produtoId: "a", visto: 12, saldo: 1 }] })).status).toBe(403);
    sessao.user = null;
    expect((await editar({ itens: [{ produtoId: "a", visto: 12, saldo: 1 }] })).status).toBe(401);
    expect(await saldo("a")).toBe(12);
  });

  describe("linha 731: a transferência no histórico do produto e no relatório de movimentações", () => {
    const extrato = async (qs = "") => (await mod.extratoProduto("e1", "t", Object.fromEntries(new URLSearchParams(qs)) as any, new Date("2026-12-24T12:00:00Z")))!;
    const em = (d: string) => new Date(`${d}T12:00:00.000Z`);
    beforeAll(async () => {
      await prisma.produto.create({ data: { id: "t", empresaId: "e1", codigo: 9, nome: "Cabo", unidade: "m" } });
      await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });
      const m = (operacao: any, valor: number, d: string) => mod.movimentar({ empresaId: "e1", produtoId: "t", operacao, valor, usuarioId: "ana", data: em(d) });
      await m("ENTRADA", 20, "2026-10-01");
      await m("SAIDA", 5, "2026-10-10");
      await m("SAIDA", 3, "2026-10-20");
      const loc = (id: string, d: string, quantidade: number, observacao: string | null = null) => prisma.estoqueTransferenciaLocal.create({ data: { id, empresaId: "e1", produtoId: "t", deLocalId: "alm", paraLocalId: "fil", quantidade, data: em(d), criadoPorId: "ana", observacao } });
      await loc("tr1", "2026-10-05", 4, "Reposição da filial");
      await loc("tr2", "2026-10-25", 2);
      await prisma.estoqueTransferencia.create({ data: { id: "tv1", empresaId: "e1", produtoId: "t", veiculoId: "v1", quantidade: -1, criadoEm: em("2026-10-15"), criadoPorId: "ana" } });
    });

    it("entra na ordem da data, com de onde e para onde, e o saldo da empresa igual", async () => {
      const r = await extrato();
      expect(r.movimentacoes.map((x) => [x.tipo, x.quantidade, x.saldoApos, x.locais, x.usuario])).toEqual([
        ["TRANSFERENCIA", 2, 12, "Almoxarifado → Filial", "Ana"],
        ["SAIDA", -3, 12, null, "Ana"],
        ["TRANSFERENCIA", 1, 15, "ABC1D23 · Fiorino → Almoxarifado", "Ana"],
        ["SAIDA", -5, 15, null, "Ana"],
        ["TRANSFERENCIA", 4, 20, "Almoxarifado → Filial", "Ana"],
        ["ENTRADA", 20, 20, null, "Ana"],
      ]);
      expect([r.total, r.somaRazao]).toEqual([6, 12]);
    });

    it("os filtros: o tipo, o período, a busca na observação e a origem (que a transferência não tem)", async () => {
      const tipos = async (qs: string) => (await extrato(qs)).movimentacoes.map((x) => x.id);
      expect(await tipos("tipo=TRANSFERENCIA")).toEqual(["tr2", "tv1", "tr1"]);
      expect(await tipos("tipo=SAIDA")).toHaveLength(2);
      expect(await tipos("de=2026-10-04&ate=2026-10-06")).toEqual(["tr1"]);
      expect(await tipos("busca=reposicao")).toEqual(["tr1"]);
      expect(await tipos("origem=AJUSTE")).not.toContain("tr1");
    });

    it("nenhuma linha some nem se repete entre as páginas", async () => {
      const { paginaComTransferencias, transferenciasDoEstoque } = await import("@/lib/estoque/transferencias-server");
      const transferencias = await transferenciasDoEstoque("e1", { produtoId: "t" });
      const movs = await prisma.movimentacaoEstoque.findMany({ where: { produtoId: "t" }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }] });
      const pagina = async (skip: number, take: number) => (await paginaComTransferencias({ totalMovs: movs.length, transferencias, skip, take, lerMovs: async (s, n) => movs.slice(s, s + n) })).map((x: any) => x.id);
      const todas = await pagina(0, 99);
      expect(todas).toHaveLength(6);
      for (const n of [1, 2, 4, 5]) {
        const juntas: string[] = [];
        for (let k = 0; k < 6; k += n) juntas.push(...await pagina(k, n));
        expect(juntas, `páginas de ${n}`).toEqual(todas);
      }
    });

    it("no relatório: a linha, o quadro por tipo e o arquivo", async () => {
      const { movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
      const { tabelaMovimentacoes } = await import("@/lib/estoque/relatorios-estoque");
      const r = await movimentacoesDaEmpresa("e1", { mes: "2026-10" }, { comCusto: true });
      expect(r.total).toBe(6);
      expect(r.resumo.find((x) => x.tipo === "TRANSFERENCIA")).toMatchObject({ rotulo: "Transferência", movimentos: 3, valor: 0 });
      const so = await movimentacoesDaEmpresa("e1", { mes: "2026-10", tipo: "TRANSFERENCIA" }, { comCusto: true, exportar: true });
      expect(so.linhas.map((l) => [l.produto, l.quantidade, l.saldoApos, l.usuario])).toEqual([["9 · Cabo", 2, 12, "Ana"], ["9 · Cabo", 1, 15, "Ana"], ["9 · Cabo", 4, 20, "Ana"]]);
      const t = tabelaMovimentacoes(so.linhas, so.resumo, { rotuloPeriodo: "x", tipo: so.tipo, origem: so.origem, comCusto: true, arquivo: "x" });
      expect(t.secoes[0].linhas[0].celulas.slice(2, 5)).toEqual(["Transferência", "Almoxarifado → Filial", 2]);
    });
  });
});
