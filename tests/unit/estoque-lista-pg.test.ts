/**
 * ANOTAÇÕES 02/12 — ESTOQUE: a lista com uma informação por coluna, num PostgreSQL real (Prisma real, rotas e tela reais).
 * Prova:
 *  - colunas: Cód., Produto (só o nome), Categoria, Un., Saldo, Custo médio, Local e Situação visíveis; Cód. origem,
 *    Descrição, Uso e Mínimo escondidas por padrão (no menu "Colunas");
 *  - custo médio PONDERADO MÓVEL calculado do razão, em lote, conferido à mão em cenários com várias entradas e saídas
 *    (saldo zerado, saldo negativo, estoque sem custo, ajuste de inventário, entrada pela planilha de estoque);
 *  - custo só para quem pode ver custo: o papel TECNICO não recebe a coluna nem a chave na API;
 *  - busca pelo código de origem, pelo código do Frivo e pelo local; ordenação pelas colunas novas;
 *  - multiempresa: nada da outra empresa aparece nem entra na conta do custo;
 *  - cadastro (Configurações › Produtos) e planilha de produtos gravam os dois campos novos.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/estoque-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_estoque_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));
const url = vi.hoisted(() => ({ atual: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/estoque", useSearchParams: () => new URLSearchParams(url.atual),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
}));
vi.setConfig({ testTimeout: 60_000 });

const logar = (o: { permissoes?: Permissoes; role?: string; empresaId?: string; id?: string } = {}) => {
  sessao.atual = { user: { id: o.id ?? "u1", name: "Ana", email: "ana@ficticio.test", empresaId: o.empresaId ?? "e1", role: o.role ?? "ADMIN", permissoes: o.permissoes ?? permissoesTotais(), tecnicoId: null } };
};
const soEstoque = (): Permissoes => ({ ...permissoesVazias(), estoque: { visualizar: true, gerenciar: false, separar: false, contar: false, aprovarContagem: false } } as Permissoes);

/**
 * ES-20 (varredura 16/12): a rota GET /api/estoque saiu (nenhuma tela a chamava; a tela lê o lib direto). A lista é a
 * mesma da tela: lib/estoque/servidor › listarEstoque com o custo só para quem pode ver (usuarioVeCustoDeCompra).
 */
async function listaApi(qs = "") {
  const [{ listarEstoque }, { usuarioVeCustoDeCompra }, { paramsDe }] = await Promise.all([
    import("@/lib/estoque/servidor"), import("@/lib/estoque/custo-acesso"), import("@/lib/listagem"),
  ]);
  const u = sessao.atual.user;
  const lista = await listarEstoque(u.empresaId, paramsDe(new URLSearchParams(qs)), { comCusto: usuarioVeCustoDeCompra(u) });
  return { status: 200, json: JSON.parse(JSON.stringify(lista)) as any };
}
async function tela(qs = "") {
  url.atual = qs;
  const { default: P } = await import("@/app/(dashboard)/estoque/page");
  return renderToStaticMarkup(await P({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) }));
}
const attrs = (h: string, a: string) => [...h.matchAll(new RegExp(`${a}="([^"]*)"`, "g"))].map((m) => m[1]);
async function cadastro(metodo: "POST" | "PUT", corpo: unknown, id?: string) {
  const mod: any = id ? await import("@/app/api/cadastros/[entidade]/[id]/route") : await import("@/app/api/cadastros/[entidade]/route");
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(id ? { entidade: "produtos", id } : { entidade: "produtos" }) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
async function importar(entidade: string, linhas: string[][], etapa: "previa" | "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", new File([gerarCsv(linhas)], "dados.csv", { type: "text/csv" }));
  fd.append("etapa", etapa);
  const { POST } = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

describe.skipIf(!URL_PG)("Estoque — lista com uma informação por coluna (PostgreSQL real)", () => {
  let prisma: any;
  let movimentar: typeof import("@/lib/estoque/servidor").movimentar;
  const mov = (produtoId: string, operacao: any, valor: number, extra: Record<string, unknown> = {}, empresaId = "e1") =>
    movimentar({ empresaId, produtoId, operacao, valor, usuarioId: null, ...extra });

  beforeAll(async () => {
    const dbUrl = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: dbUrl }, stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ movimentar } = await import("@/lib/estoque/servidor"));
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e@outra.ficticio" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.categoriaProduto.createMany({ data: [
      { id: "cat-gas", empresaId: "e1", nome: "Gases" }, { id: "cat-ele", empresaId: "e1", nome: "Elétrica" }, { id: "cat-B", empresaId: "e2", nome: "Gases da outra" },
    ] });
    const p = (id: string, codigo: number, nome: string, extra: Record<string, unknown> = {}, empresaId = "e1") =>
      ({ id, empresaId, codigo, nome, unidade: "un", ...extra });
    await prisma.produto.createMany({ data: [
      // custo: 10 → (6×10 + 4×15) ÷ 10 = 12 → saldo 0 → 20 → inventário a 8 (sem custo) → (8×20 + 2×30) ÷ 10 = 22
      p("p1", 1, "Gás R410A", { unidade: "kg", descricao: "Cilindro 11 kg", categoriaProdutoId: "cat-gas", localEstoque: "Almoxarifado · prateleira B3", codigoOrigem: "FLD-0042", estoqueMinimo: 2 }),
      // entradas sem custo: "—"
      p("p2", 2, "Fita PVC", { categoriaProdutoId: "cat-ele" }),
      // 5 sem custo (não entram) → 5 a 8 → 8; depois 10 a 11 sobre saldo 10 → 9,5
      p("p3", 3, "Capacitor 35uF", { categoriaProdutoId: "cat-ele", localEstoque: "Veículo 2", codigoOrigem: "FLD-0107" }),
      // saldo negativo antes da compra: recomeça no custo da compra (10); a planilha de estoque (custo 12,50) entra na média
      p("p4", 12, "Filtro secador", { localEstoque: "Almoxarifado · gaveta 1" }),
      // inativo (só com "Mostrar inativos")
      p("p5", 5, "Tubo antigo", { ativo: false }),
      // da OUTRA empresa, com o mesmo código de origem e local
      p("pB", 1, "Gás R410A (outra)", { categoriaProdutoId: "cat-B", localEstoque: "Almoxarifado · prateleira B3", codigoOrigem: "FLD-0042" }, "e2"),
    ] });

    await mov("p1", "ENTRADA", 10, { custoUnitario: 10 });
    await mov("p1", "SAIDA", 4);
    await mov("p1", "ENTRADA", 4, { custoUnitario: 15 });
    await mov("p1", "SAIDA", 10);
    await mov("p1", "ENTRADA", 5, { custoUnitario: 20 });
    await mov("p1", "INVENTARIO", 8);
    await mov("p1", "ENTRADA", 2, { custoUnitario: 30 });
    await mov("p2", "ENTRADA", 7);
    await mov("p3", "ENTRADA", 5);
    await mov("p3", "ENTRADA", 5, { custoUnitario: 8 });
    await mov("p3", "SAIDA", 0.5);
    await mov("p3", "DEVOLUCAO", 0.5);
    await mov("p3", "ENTRADA", 10, { custoUnitario: 11 });
    await mov("p4", "SAIDA", 3);
    await mov("p4", "ENTRADA", 5, { custoUnitario: 10 });
    // a planilha de estoque (saldo inicial com custo) é uma ENTRADA de origem Inventário: (2×10 + 2×12,5) ÷ 4 = 11,25
    await mov("p4", "ENTRADA", 2, { custoUnitario: 12.5, origem: "INVENTARIO" });
    // a outra empresa compra caro: não pode mexer na média de ninguém aqui
    await mov("pB", "ENTRADA", 100, { custoUnitario: 999 }, "e2");
    logar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("custo médio ponderado móvel, do razão, em lote (uma consulta), conferido à mão", async () => {
    const { custosMedios } = await import("@/lib/estoque/custo");
    const m = await custosMedios("e1", ["p1", "p2", "p3", "p4", "pB"]);
    expect(Object.fromEntries(m)).toEqual({ p1: 22, p3: 9.5, p4: 11.25 });
    // o produto da outra empresa não entra nem pedindo pelo id
    expect((await custosMedios("e2", ["p1"])).size).toBe(0);
    expect(Object.fromEntries(await custosMedios("e2", ["pB"]))).toEqual({ pB: 999 });
    // sem N+1: uma consulta para a página inteira
    let consultas = 0;
    const contando = { movimentacaoEstoque: { findMany: (a: unknown) => { consultas++; return prisma.movimentacaoEstoque.findMany(a); } }, kitMaterial: prisma.kitMaterial };
    expect((await custosMedios("e1", ["p1", "p2", "p3", "p4"], contando as any)).size).toBe(3);
    expect(consultas).toBe(1);
  });

  it("lista: uma informação por campo; custo médio para quem vê custo; o papel TECNICO nem recebe a chave", async () => {
    const r = await listaApi();
    expect(r.status).toBe(200);
    const p1 = r.json.itens.find((i: any) => i.id === "p1");
    expect(p1).toMatchObject({ codigo: 1, nome: "Gás R410A", descricao: "Cilindro 11 kg", categoria: "Gases", unidade: "kg", saldo: 10, custoMedio: 22, localEstoque: "Almoxarifado · prateleira B3", codigoOrigem: "FLD-0042" });
    expect(r.json.itens.map((i: any) => [i.id, i.custoMedio])).toEqual([["p3", 9.5], ["p4", 11.25], ["p2", null], ["p1", 22]]);
    // só Estoque › visualizar (a regra da casa: quem vê o estoque vê o custo de compra) — vê
    logar({ role: "OPERADOR", permissoes: soEstoque() });
    expect((await listaApi()).json.itens.find((i: any) => i.id === "p1").custoMedio).toBe(22);
    // papel TECNICO: nunca vê custo
    logar({ role: "TECNICO", permissoes: soEstoque() });
    const t = await listaApi();
    expect(t.status).toBe(200);
    expect(t.json.itens.every((i: any) => !("custoMedio" in i))).toBe(true);
    logar();
  });

  it("multiempresa: a outra empresa vê só o dela (mesmo código de origem), com o custo dela", async () => {
    logar({ empresaId: "e2", id: "u1" });
    const r = await listaApi("busca=FLD-0042");
    expect(r.json.itens.map((i: any) => [i.id, i.categoria, i.custoMedio])).toEqual([["pB", "Gases da outra", 999]]);
    logar();
    expect((await listaApi("busca=FLD-0042")).json.itens.map((i: any) => i.id)).toEqual(["p1"]);
  });

  it("busca: código de origem (parte, sem maiúsculas), código do Frivo (número) e local", async () => {
    const ids = async (qs: string) => (await listaApi(qs)).json.itens.map((i: any) => i.id);
    expect(await ids("busca=fld-01")).toEqual(["p3"]);
    expect(await ids("busca=12")).toEqual(["p4"]); // o código 12 (e nada com "12" no texto)
    expect(await ids("busca=3")).toEqual(["p3", "p1"]); // código 3 e o "B3" do local / "35uF" do nome
    expect(await ids("busca=prateleira b3")).toEqual(["p1"]);
    expect(await ids("busca=almoxarifado")).toEqual(["p4", "p1"]);
    expect(await ids("busca=Tubo&inativos=1")).toEqual(["p5"]);
  });

  it("ordenação pelas colunas novas (vazios por último)", async () => {
    const ids = async (qs: string) => (await listaApi(qs)).json.itens.map((i: any) => i.id);
    expect(await ids("ordem=codigo")).toEqual(["p1", "p2", "p3", "p4"]);
    expect(await ids("ordem=codigo&dir=desc")).toEqual(["p4", "p3", "p2", "p1"]);
    expect((await ids("ordem=local")).slice(0, 3)).toEqual(["p4", "p1", "p3"]);
    expect((await ids("ordem=origem")).slice(0, 2)).toEqual(["p1", "p3"]);
    // Elétrica (p2, p3 — empate decidido pelo id), Gases (p1), sem categoria (p4) por último
    expect(await ids("ordem=categoria")).toEqual(["p2", "p3", "p1", "p4"]);
  });

  it("tela: as colunas visíveis e as escondidas por padrão; uma informação por célula; custo médio formatado", async () => {
    const h = await tela();
    expect(h).toContain('data-tabela-estoque');
    // A ordem e os nomes do Conta Azul; Categoria, Mínimo, Uso, Descrição e Cód. origem no menu Colunas
    expect(attrs(h, "data-coluna")).toEqual(["sel", "nome", "codigo", "local", "unidade", "reservado", "saldo", "custoMedio", "custoTotal", "preco", "situacao", "acoes"]);
    expect(h).toContain(">Custo médio (R$)<");
    expect(h).toMatch(/data-coluna="custoMedio"[^>]*title="Custo médio ponderado/);
    // célula do nome: só o nome (a descrição vai para o hover); o código na sua coluna
    expect(h).toMatch(/title="Gás R410A — Cilindro 11 kg" data-celula="nome"[^>]*><a [^>]*data-nome-produto="true"[^>]*>Gás R410A<\/a><\/td>/);
    expect(h).toMatch(/data-celula="codigo"[^>]*><span [^>]*data-codigo="true">1<\/span>/);
    expect(h).toMatch(/data-celula="local"[^>]*><span [^>]*data-local="true">Almoxarifado · prateleira B3<\/span>/);
    expect(attrs(h, "data-custo-medio")).toEqual(["9.5", "11.25", "", "22"]);
    expect(h).toMatch(/data-custo-medio="9.5">9,50</);
    expect(h).toMatch(/title="R\$ 11,25 por un" data-celula="custoMedio"/);
    for (const c of ["categoria", "origem", "descricao", "uso", "minimo"]) expect(h).not.toContain(`data-coluna="${c}"`);
    expect(h).not.toContain("FLD-0042");
    // cartões do celular: código, saldo, custo médio, categoria · local
    expect([...h.matchAll(/data-codigo-cartao="true">(\d+)</g)].map((m) => m[1])).toEqual(["3", "12", "2", "1"]);
    expect(h).toContain("médio R$ 22,00/kg");
    expect(h).toContain("Gases · Almoxarifado · prateleira B3");
    // o inativo diz "Inativo" na coluna Situação (e não colado no nome)
    const i = await tela("aba=todos&inativos=1");
    expect(i).toMatch(/data-celula="situacao"[^>]*>(?:(?!<\/td>).)*data-inativo="true">Inativo</);
  });

  it("tela: quem não vê custo não tem a coluna (nem no cartão)", async () => {
    logar({ role: "TECNICO", permissoes: soEstoque() });
    const h = await tela();
    expect(attrs(h, "data-coluna")).not.toContain("custoMedio");
    expect(h).not.toContain("Custo médio");
    expect(h).not.toContain("médio R$");
    expect(h).not.toContain("data-custo-medio");
    logar();
  });

  it("cadastro do produto grava local e código de origem (texto, com limite); vazio = sem", async () => {
    const r = await cadastro("POST", { nome: "Válvula Schrader", localEstoque: "  Almoxarifado · gaveta 4 ", codigoOrigem: "FLD-9" });
    expect(r.status).toBeLessThan(300);
    expect(await prisma.produto.findUnique({ where: { id: r.json.id }, select: { localEstoque: true, codigoOrigem: true } })).toEqual({ localEstoque: "Almoxarifado · gaveta 4", codigoOrigem: "FLD-9" });
    expect((await cadastro("PUT", { localEstoque: "", codigoOrigem: "FLD-10" }, r.json.id)).status).toBe(200);
    expect(await prisma.produto.findUnique({ where: { id: r.json.id }, select: { localEstoque: true, codigoOrigem: true } })).toEqual({ localEstoque: null, codigoOrigem: "FLD-10" });
    expect((await cadastro("PUT", { codigoOrigem: "x".repeat(61) }, r.json.id)).status).toBe(400);
    expect((await cadastro("PUT", { localEstoque: "x".repeat(121) }, r.json.id)).status).toBe(400);
  });

  it("planilha de produtos: 'Cód. Field' e 'Local' entram; vazio não apaga; exportar traz as duas colunas", async () => {
    const linhas = [["codigo", "nome", "Cód. Field", "Localização"], ["2", "Fita PVC", "FLD-0200", "Almoxarifado · prateleira A1"], ["1", "Gás R410A", "", ""], ["", "Produto novo da planilha", "FLD-0300", ""]];
    const p = await importar("produtos", linhas, "previa");
    expect(p.status).toBe(200);
    expect(p.json.analise.resumo).toMatchObject({ criar: 1, erros: 0 });
    const c = await importar("produtos", linhas, "confirmar");
    expect(c.json).toMatchObject({ criados: 1, comErro: 0 });
    const ler = (id: string) => prisma.produto.findUnique({ where: { id }, select: { localEstoque: true, codigoOrigem: true } });
    expect(await ler("p2")).toEqual({ localEstoque: "Almoxarifado · prateleira A1", codigoOrigem: "FLD-0200" });
    expect(await ler("p1")).toEqual({ localEstoque: "Almoxarifado · prateleira B3", codigoOrigem: "FLD-0042" }); // vazio = não muda
    expect(await prisma.produto.findFirst({ where: { empresaId: "e1", nome: "Produto novo da planilha" }, select: { codigoOrigem: true, localEstoque: true } })).toEqual({ codigoOrigem: "FLD-0300", localEstoque: null });
    // a outra empresa não foi tocada
    expect(await ler("pB")).toEqual({ localEstoque: "Almoxarifado · prateleira B3", codigoOrigem: "FLD-0042" });
    const { carregarExportacao } = await import("@/lib/importacao/servidor");
    const { linhasExportacao } = await import("@/lib/importacao/motor");
    const { IMPORTACOES } = await import("@/lib/importacao/entidades");
    const x = linhasExportacao(IMPORTACOES.produtos, await carregarExportacao("produtos", "e1"));
    const col = (t: string) => x[0].indexOf(t);
    const fita = x.find((l) => l[col("nome")] === "Fita PVC")!;
    expect([fita[col("local_estoque")], fita[col("codigo_origem")]]).toEqual(["Almoxarifado · prateleira A1", "FLD-0200"]);
  });

  it("separado para OS pesa no custo médio da compra seguinte, e o valor em estoque é o que foi pago", async () => {
    logar();
    await prisma.produto.create({ data: { id: "p-sep", empresaId: "e1", codigo: 990, nome: "Zeta contatora", unidade: "un" } });
    await mov("p-sep", "ENTRADA", 10, { custoUnitario: 40 });
    await mov("p-sep", "RESERVA", 10, { refId: "os-x" });
    await mov("p-sep", "ENTRADA", 10, { custoUnitario: 50 });
    const { custosMedios } = await import("@/lib/estoque/custo");
    expect((await custosMedios("e1", ["p-sep"])).get("p-sep")).toBe(45);
    // Usou as 10: o consumo desfaz a reserva e sai do estoque; a próxima compra pondera só as 10 que ficaram
    await mov("p-sep", "ESTORNO_RESERVA", 10, { refId: "os-x" });
    await mov("p-sep", "SAIDA", 10, { refId: "os-x" });
    await mov("p-sep", "ENTRADA", 10, { custoUnitario: 55 });
    expect((await custosMedios("e1", ["p-sep"])).get("p-sep")).toBe(50);
  });
});
