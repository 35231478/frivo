/**
 * Inventários como no Conta Azul (linhas 603 a 619), pelas rotas reais com o Prisma real num PostgreSQL real (schema
 * descartável). Dados fictícios.
 *  - descrição obrigatória, data do inventário (também anterior), produtos escolhidos um a um;
 *  - Concluir já ajusta o saldo; a aprovação por outra pessoa é opção, desligada;
 *  - inventário de outro local de estoque; lista com pesquisa e período; planilha do resumo;
 *  - outra empresa não vê nem muda nada.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/inventarios-conta-azul-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { chaveHojeBR } from "@/lib/fuso";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inventario_ca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const PERM_CONTAR = montarPermissoes({ ordens: ["visualizar"], estoque: ["contar"] });
const PERM_GESTOR = montarPermissoes({ estoque: ["visualizar", "aprovarContagem"] });
const como = (id: string, permissoes: any, empresaId = "e1", role = "OPERADOR") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } }; };
const gestor = () => como("u-gestor", PERM_GESTOR);
const contador = () => como("u-conta", PERM_CONTAR);
/** ES-20 (varredura 16/12): a rota GET da lista saiu (sem chamador); a lista é a da tela (listarContagens, com o ator da sessão) */
async function listaDaSessao() {
  const { listarContagens } = await import("@/lib/estoque/contagem-server");
  const u = sessao.atual.user;
  return listarContagens({ empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes });
}

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

describe.skipIf(!URL_PG)("Inventários como no Conta Azul (PostgreSQL real)", () => {
  let prisma: any;
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const abrir = async (corpo: Record<string, unknown> = {}) => {
    gestor();
    const r = await chamar("estoque/contagens", "POST", {}, { descricao: "Contagem geral", localTipo: "ALMOXARIFADO", responsavelId: "u-conta", ...corpo });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const contar = (id: string, itens: unknown[]) => { contador(); return chamar("estoque/contagens/[id]/itens", "POST", { id }, { itens }); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    for (const t of ["contagemEstoqueItem", "contagemEstoque", "movimentacaoEstoque", "produto", "categoriaProduto", "localEstoque", "veiculo", "usuario", "perfilAcesso", "configuracao", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@outra.ficticio" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pConta", empresaId: "e1", nome: "Contador", tipo: "PERSONALIZADO", permissoes: PERM_CONTAR },
      { id: "pGestor", empresaId: "e1", nome: "Gestor de estoque", tipo: "PERSONALIZADO", permissoes: PERM_GESTOR },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-gestor", empresaId: "e1", nome: "Gina Gestora", email: "gina@ficticio.test", senha: "x", perfilAcessoId: "pGestor" },
      { id: "u-conta", empresaId: "e1", nome: "Caio Contador", email: "caio@ficticio.test", senha: "x", perfilAcessoId: "pConta" },
      { id: "u-outro", empresaId: "e1", nome: "Olga Sem Permissão", email: "olga@ficticio.test", senha: "x", perfilAcessoId: "pGestor" },
      { id: "u-e2", empresaId: "e2", nome: "Da Outra", email: "e2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.categoriaProduto.createMany({ data: [{ id: "cat-cobre", empresaId: "e1", nome: "Cobre" }, { id: "cat-gas", empresaId: "e1", nome: "Gás" }] });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Furgão", fotos: [] } });
    await prisma.produto.createMany({ data: [
      { id: "p-tubo", empresaId: "e1", codigo: 1, nome: "Tubo de cobre 1/4", unidade: "kg", categoriaProdutoId: "cat-cobre", gtin: "7891234567895" },
      { id: "p-cap", empresaId: "e1", codigo: 2, nome: "Capacitor 35uF", unidade: "un", categoriaProdutoId: "cat-cobre" },
      { id: "p-gas", empresaId: "e1", codigo: 3, nome: "Gás R-410A", unidade: "kg", categoriaProdutoId: "cat-gas" },
      { id: "p-fora", empresaId: "e1", codigo: 4, nome: "Fita aluminizada", unidade: "un", controlaEstoque: false },
      { id: "p-inativo", empresaId: "e1", codigo: 5, nome: "Produto inativo", unidade: "un", ativo: false },
      { id: "p-e2", empresaId: "e2", codigo: 1, nome: "Produto da outra", unidade: "un" },
    ] });
    // Saldos pelo razão: tubo 10 kg a R$ 50,00; capacitor 6 un a R$ 20,00; gás 3 kg (sem custo)
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-tubo", operacao: "ENTRADA", valor: 10, custoUnitario: 50 });
    await movimentar({ empresaId: "e1", produtoId: "p-cap", operacao: "ENTRADA", valor: 6, custoUnitario: 20 });
    await movimentar({ empresaId: "e1", produtoId: "p-gas", operacao: "INVENTARIO", valor: 3 });
  });

  const contarTudo = async (id: string, itens: unknown[]) => { expect((await contar(id, itens)).status).toBe(200); contador(); return chamar("estoque/contagens/[id]/concluir", "POST", { id }); };
  const resumo = async (id: string) => { gestor(); return (await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=conferir")).json; };

  it("a descrição é obrigatória e a data vai de 90 dias atrás até hoje", async () => {
    gestor();
    const base = { localTipo: "ALMOXARIFADO", responsavelId: "u-conta" };
    expect((await chamar("estoque/contagens", "POST", {}, base)).json.campos).toEqual({ descricao: "Informe a descrição." });
    const comData = (dataInventario: string) => chamar("estoque/contagens", "POST", {}, { ...base, descricao: "Geral", dataInventario });
    expect((await comData(chaveHojeBR(1))).json.campos).toEqual({ dataInventario: "A data não pode ser depois de hoje. Informe hoje ou um dia anterior." });
    expect((await comData(chaveHojeBR(-91))).status).toBe(400);
    expect((await comData("31/12/2026")).status).toBe(400);
    expect(await prisma.contagemEstoque.count()).toBe(0);
    const id = await abrir({ descricao: "  Geral de dezembro  " });
    expect(await prisma.contagemEstoque.findUnique({ where: { id } })).toMatchObject({ descricao: "Geral de dezembro", localTipo: "ALMOXARIFADO" });
  });

  it("concluir já ajusta o saldo, mesmo por quem só conta; o não contado fica como estava; concluir de novo é recusado", async () => {
    const id = await abrir();
    const r = await contarTudo(id, [{ produtoId: "p-tubo", quantidade: 7.5 }, { produtoId: "p-cap", quantidade: 6 }]);
    expect(r).toMatchObject({ status: 200, json: { ok: true, situacao: "APROVADA" } });
    expect([await saldo("p-tubo"), await saldo("p-cap"), await saldo("p-gas")]).toEqual([7.5, 6, 3]);
    const movs = await prisma.movimentacaoEstoque.findMany({ where: { refId: id } });
    expect(movs.map((m: any) => [m.produtoId, m.origem, Number(m.quantidade), m.usuarioId, m.observacao])).toEqual([["p-tubo", "INVENTARIO", -2.5, "u-conta", "Inventário CNT-1 · contou Caio Contador · concluiu Caio Contador"]]);
    expect(await prisma.contagemEstoque.findUnique({ where: { id } })).toMatchObject({ situacao: "APROVADA", aprovadoPorId: "u-conta", concluidaEm: expect.any(Date), aprovadaEm: expect.any(Date) });
    contador();
    expect((await chamar("estoque/contagens/[id]/concluir", "POST", { id })).status).toBe(409);
    expect(await saldo("p-tubo")).toBe(7.5);
    const c = await resumo(id);
    expect(c.linhas.map((l: any) => [l.nome, l.saldoSistema, l.quantidade, l.diferenca, l.situacao])).toEqual([
      ["Capacitor 35uF", 6, 6, 0, expect.any(String)], ["Gás R-410A", null, null, null, "PENDENTE"], ["Tubo de cobre 1/4", 10, 7.5, -2.5, "APROVADO"],
    ]);
    const { conferirSaldos } = await import("@/lib/estoque/servidor");
    expect(await conferirSaldos("e1")).toEqual([]);
  });

  it("dois cliques em Concluir ao mesmo tempo ajustam uma vez só", async () => {
    const id = await abrir();
    await contar(id, [{ produtoId: "p-tubo", quantidade: 4 }]);
    contador();
    const rs = await Promise.all([1, 2].map(() => chamar("estoque/contagens/[id]/concluir", "POST", { id })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await saldo("p-tubo")).toBe(4);
    expect(await prisma.movimentacaoEstoque.count({ where: { refId: id } })).toBe(1);
  });

  it("com a aprovação de outra pessoa ligada, concluir deixa o saldo como está até aprovar", async () => {
    await prisma.configuracao.create({ data: { empresaId: "e1", aprovarInventario: true } });
    const id = await abrir();
    expect((await contarTudo(id, [{ produtoId: "p-tubo", quantidade: 7 }])).json).toEqual({ ok: true, situacao: "CONFERENCIA" });
    expect(await saldo("p-tubo")).toBe(10);
    expect((await resumo(id)).comAprovacao).toBe(true);
    expect((await chamar("estoque/contagens/[id]/decidir", "POST", { id }, { aprovar: "todos" })).json.situacao).toBe("APROVADA");
    expect(await saldo("p-tubo")).toBe(7);
  });

  it("só os produtos escolhidos entram; o de outra empresa, o inativo e o que não controla estoque são recusados", async () => {
    const id = await abrir({ produtoIds: ["p-gas", "p-tubo"] });
    expect((await prisma.contagemEstoqueItem.findMany({ where: { contagemId: id }, orderBy: { produtoId: "asc" } })).map((i: any) => i.produtoId)).toEqual(["p-gas", "p-tubo"]);
    gestor();
    for (const ruim of ["p-e2", "p-inativo", "p-fora"])
      expect((await chamar("estoque/contagens", "POST", {}, { descricao: "x1", localTipo: "ALMOXARIFADO", responsavelId: "u-conta", produtoIds: ["p-gas", ruim] })).status, ruim).toBe(400);
    expect((await chamar("estoque/contagens", "POST", {}, { descricao: "x1", localTipo: "ALMOXARIFADO", responsavelId: "u-conta", produtoIds: [] })).status).toBe(400);
  });

  it("a lista de produtos para escolher: pesquisa, categoria, todos, só da empresa e só para quem cria inventário", async () => {
    const pedir = async (q: string) => (await chamar("estoque/contagens/produtos", "GET", {}, undefined, q)).json;
    gestor();
    expect((await pedir("")).itens.map((p: any) => p.id)).toEqual(["p-cap", "p-gas", "p-tubo"]);
    expect((await pedir("?q=TUBO")).itens.map((p: any) => [p.id, p.categoria])).toEqual([["p-tubo", "Cobre"]]);
    expect((await pedir("?q=2")).itens.map((p: any) => p.id)).toContain("p-cap");
    expect(await pedir("?categoria=cat-cobre&todos=1")).toMatchObject({ total: 2 });
    expect((await pedir("?categoria=sem")).itens).toEqual([]);
    contador();
    expect((await chamar("estoque/contagens/produtos", "GET")).status).toBe(403);
    como("u-e2", permissoesTotais(), "e2", "ADMIN");
    expect((await pedir("?todos=1")).itens.map((p: any) => p.id)).toEqual(["p-e2"]);
  });

  it("data anterior: a quantidade vale para o fim daquele dia, e o que entrou depois continua valendo", async () => {
    // Tudo o que existe é de três dias atrás; ontem não houve nada; hoje entram 5 kg de tubo
    await prisma.movimentacaoEstoque.updateMany({ data: { data: new Date(Date.now() - 3 * 86_400_000) } });
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-tubo", operacao: "ENTRADA", valor: 5, custoUnitario: 50 });
    const id = await abrir({ dataInventario: chaveHojeBR(-1), produtoIds: ["p-tubo"] });
    // No fim de ontem havia 10; contados 9: falta 1. O saldo de agora, 15, vai para 14
    expect((await contarTudo(id, [{ produtoId: "p-tubo", quantidade: 9 }])).status).toBe(200);
    expect((await resumo(id)).linhas[0]).toMatchObject({ saldoSistema: 10, quantidade: 9, diferenca: -1 });
    expect(await saldo("p-tubo")).toBe(14);
  });

  it("outro local de estoque: compara com o saldo dele e ajusta só ele; local de outra empresa é recusado", async () => {
    await prisma.localEstoque.createMany({ data: [
      { id: "l-principal", empresaId: "e1", nome: "Almoxarifado", principal: true, padrao: true }, { id: "l-filial", empresaId: "e1", nome: "Filial Anápolis" }, { id: "l-e2", empresaId: "e2", nome: "Da outra" },
    ] });
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-cap", operacao: "ENTRADA", valor: 4, custoUnitario: 20, localId: "l-filial" });
    gestor();
    expect((await chamar("estoque/contagens", "POST", {}, { descricao: "Filial", localTipo: "LOCAL", veiculoId: "l-e2", responsavelId: "u-conta" })).json.campos).toHaveProperty("veiculoId");
    const id = await abrir({ descricao: "Filial", localTipo: "LOCAL", veiculoId: "l-filial", produtoIds: ["p-cap"] });
    expect((await contarTudo(id, [{ produtoId: "p-cap", quantidade: 3 }])).status).toBe(200);
    const c = await resumo(id);
    expect([c.local, c.linhas[0].saldoSistema, c.linhas[0].diferenca]).toEqual(["Filial Anápolis", 4, -1]);
    const { saldoNoLocal } = await import("@/lib/estoque/locais-server");
    expect(await saldoNoLocal("e1", "p-cap", "l-filial")).toBe(3);
    expect(await saldoNoLocal("e1", "p-cap", "l-principal")).toBe(6);
    expect(await saldo("p-cap")).toBe(9);
    // O almoxarifado contado depois compara só com o que é dele
    const id2 = await abrir({ produtoIds: ["p-cap"] });
    await contarTudo(id2, [{ produtoId: "p-cap", quantidade: 6 }]);
    expect((await resumo(id2)).linhas[0]).toMatchObject({ saldoSistema: 6, diferenca: 0 });
    expect(await saldo("p-cap")).toBe(9);
  });

  it("a lista: nome, datas, pesquisa e período de criação", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, update: { controlarEstoqueVeiculo: true }, create: { empresaId: "e1", controlarEstoqueVeiculo: true } });
    const a = await abrir({ descricao: "Geral de dezembro" }), b = await abrir({ descricao: "Furgão", localTipo: "VEICULO", veiculoId: "v1" });
    await prisma.contagemEstoque.update({ where: { id: a }, data: { criadoEm: new Date("2026-01-10T12:00:00Z") } });
    // De antes da descrição: o nome vem do número
    await prisma.contagemEstoque.update({ where: { id: b }, data: { descricao: null, dataInventario: null } });
    const { listarContagens } = await import("@/lib/estoque/contagem-server");
    gestor();
    const u = sessao.atual.user, ator = { empresaId: "e1", usuarioId: u.id, role: u.role, permissoes: u.permissoes };
    const nomes = async (f: object) => (await listarContagens(ator, f)).map((c) => c.numero);
    expect((await listarContagens(ator)).map((c) => c.nome)).toEqual(["Inventário CNT-2", "Geral de dezembro"]);
    expect((await listarContagens(ator))[0].dataInventario).toBeTruthy();
    expect(await nomes({ q: "DEZEMBRO" })).toEqual(["CNT-1"]);
    expect(await nomes({ q: "abc1" })).toEqual(["CNT-2"]);
    expect(await nomes({ criadoEm: { gte: new Date("2026-01-01T03:00:00Z"), lt: new Date("2026-02-01T03:00:00Z") } })).toEqual(["CNT-1"]);
  });

  it("exportar planilha: todos os produtos com inicial, inventariada e ajuste; só quem aprova, só da empresa", async () => {
    const id = await abrir();
    await contarTudo(id, [{ produtoId: "p-tubo", quantidade: 7.5 }]);
    const baixar = async () => { const { GET } = await import("@/app/api/estoque/contagens/[id]/exportar/route"); return GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id }) }); };
    contador();
    expect((await baixar()).status).toBe(404);
    como("u-e2", permissoesTotais(), "e2", "ADMIN");
    expect((await baixar()).status).toBe(404);
    gestor();
    const r = await baixar();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toContain("inventario-cnt-1.xlsx");
    const { lerXlsx } = await import("@/lib/folha/planilha");
    const linhas = lerXlsx(Buffer.from(await r.arrayBuffer()));
    expect(linhas[0]).toEqual(["Código", "Produto", "Unidade", "Quantidade inicial", "Quantidade inventariada", "Ajuste", "Valor (R$)", "Situação"]);
    const doTubo = linhas.find((l) => l[1] === "Tubo de cobre 1/4")!, doGas = linhas.find((l) => l[1] === "Gás R-410A")!;
    expect(doTubo.slice(3, 7).map(Number)).toEqual([10, 7.5, -2.5, -125]);
    expect([doTubo[7], doGas[7]]).toEqual(["Ajustado", "Não contado"]);
  });
});
