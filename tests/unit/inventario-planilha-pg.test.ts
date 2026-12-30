/**
 * Frente F (item 5): INVENTÁRIO POR PLANILHA pelas rotas reais, num PostgreSQL real (schema descartável). Dados fictícios.
 *  - a planilha a baixar traz só os produtos do inventário (ativos, que controlam estoque, da categoria), sem saldo;
 *  - prévia: não grava; casa por código e por nome; mostra os erros por linha;
 *  - confirmar: cria a contagem de origem PLANILHA já em conferência, com o saldo e o custo médio de agora; nada muda
 *    no estoque até aprovar; aprovar lança a diferença como na contagem pelo celular;
 *  - sem recontagem (409); nenhuma linha válida = 400 e nada gravado;
 *  - multiempresa: produto de outra empresa não casa; veículo/categoria de outra empresa = 400;
 *  - RBAC: sem Estoque › Aprovar contagem = 403 (modelo, prévia e confirmar).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/inventario-planilha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";
import { lerPlanilha } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inv_planilha_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const PERM_GESTOR = montarPermissoes({ estoque: ["visualizar", "aprovarContagem"] });
const como = (id: string, permissoes: any, empresaId = "e1", role = "OPERADOR") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } }; };
const gestor = () => como("u-gestor", PERM_GESTOR);

async function baixar(query: string) {
  const mod = await import("@/app/api/estoque/contagens/planilha/modelo/route");
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/estoque/contagens/planilha/modelo?${query}`));
  return res;
}
async function enviar(csv: string, campos: Record<string, string> = {}) {
  const mod = await import("@/app/api/estoque/contagens/planilha/route");
  const form = new FormData();
  form.set("arquivo", new File([csv], "inventario.csv", { type: "text/csv" }));
  form.set("local", "ALMOXARIFADO");
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/estoque/contagens/planilha", { method: "POST", body: form }));
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
async function decidir(id: string, corpo: unknown) {
  const mod = await import("@/app/api/estoque/contagens/[id]/decidir/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

const CSV = [
  "codigo;produto;unidade;quantidade_contada",
  "1;Tubo de cobre 1/4;kg;8",       // sistema 10 → falta 2 (R$ 100,00)
  "2;Capacitor 35uF;un;6",          // igual
  ";gás r-410a;kg;4,5",             // pelo nome: sistema 3 → sobra 1,5 (sem custo)
  "9;Produto da outra;un;1",        // não está no inventário
].join("\n");

describe.skipIf(!URL_PG)("Inventário por planilha (PostgreSQL real)", () => {
  let prisma: any;
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    for (const t of ["contagemEstoqueItem", "contagemEstoque", "movimentacaoEstoque", "produto", "categoriaProduto", "veiculo", "usuario", "perfilAcesso", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@outra.ficticio" },
    ] });
    await prisma.perfilAcesso.create({ data: { id: "pGestor", empresaId: "e1", nome: "Gestor de estoque", tipo: "PERSONALIZADO", permissoes: PERM_GESTOR } });
    await prisma.usuario.createMany({ data: [
      { id: "u-gestor", empresaId: "e1", nome: "Gina Gestora", email: "gina@ficticio.test", senha: "x", perfilAcessoId: "pGestor" },
      { id: "u-e2", empresaId: "e2", nome: "Da Outra", email: "e2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.categoriaProduto.createMany({ data: [
      { id: "cat-cobre", empresaId: "e1", nome: "Cobre" }, { id: "cat-gas", empresaId: "e1", nome: "Gás" }, { id: "cat-e2", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Furgão", fotos: [] },
      { id: "v-e2", empresaId: "e2", placa: "ZZZ9Z99", modelo: "Outro", fotos: [] },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "p-tubo", empresaId: "e1", codigo: 1, nome: "Tubo de cobre 1/4", unidade: "kg", categoriaProdutoId: "cat-cobre" },
      { id: "p-cap", empresaId: "e1", codigo: 2, nome: "Capacitor 35uF", unidade: "un", categoriaProdutoId: "cat-cobre" },
      { id: "p-gas", empresaId: "e1", codigo: 3, nome: "Gás R-410A", unidade: "kg", categoriaProdutoId: "cat-gas" },
      { id: "p-fora", empresaId: "e1", codigo: 4, nome: "Fita aluminizada", unidade: "un", controlaEstoque: false },
      { id: "p-inativo", empresaId: "e1", codigo: 5, nome: "Produto inativo", unidade: "un", ativo: false },
      { id: "p-e2", empresaId: "e2", codigo: 9, nome: "Produto da outra", unidade: "un" },
    ] });
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-tubo", operacao: "ENTRADA", valor: 10, custoUnitario: 50 });
    await movimentar({ empresaId: "e1", produtoId: "p-cap", operacao: "ENTRADA", valor: 6, custoUnitario: 20 });
    await movimentar({ empresaId: "e1", produtoId: "p-gas", operacao: "INVENTARIO", valor: 3 });
    await movimentar({ empresaId: "e2", produtoId: "p-e2", operacao: "INVENTARIO", valor: 7 });
    gestor();
  });

  it("a planilha a baixar: só os produtos do inventário, às cegas", async () => {
    const res = await baixar("local=ALMOXARIFADO");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/inventario-almoxarifado-\d{4}-\d{2}-\d{2}\.xlsx/);
    const tabela = lerPlanilha(Buffer.from(await res.arrayBuffer()), "x.xlsx");
    expect(tabela[0]).toEqual(["codigo", "produto", "unidade", "quantidade_contada"]);
    expect(tabela.slice(1).map((l) => [Number(l[0]), l[1], l[2], l[3] ?? ""])).toEqual([
      [2, "Capacitor 35uF", "un", ""], [3, "Gás R-410A", "kg", ""], [1, "Tubo de cobre 1/4", "kg", ""],
    ]);
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, update: { controlarEstoqueVeiculo: true }, create: { empresaId: "e1", controlarEstoqueVeiculo: true } });
    const cat = lerPlanilha(Buffer.from(await (await baixar("local=VEICULO&veiculoId=v1&categoriaProdutoId=cat-gas")).arrayBuffer()), "x.xlsx");
    expect(cat.slice(1).map((l) => l[1])).toEqual(["Gás R-410A"]);
    expect((await baixar("local=VEICULO")).status).toBe(400);
    expect((await baixar("local=VEICULO&veiculoId=v-e2")).status).toBe(400);
    expect((await baixar("local=ALMOXARIFADO&categoriaProdutoId=cat-e2")).status).toBe(400);
  });

  it("prévia: não grava; casa por código e nome; o produto da outra empresa é erro da linha", async () => {
    const r = await enviar(CSV);
    expect(r.status).toBe(200);
    expect(r.json.contadas.map((l: any) => [l.produtoId, l.quantidade])).toEqual([["p-tubo", 8], ["p-cap", 6], ["p-gas", 4.5]]);
    expect(r.json.erros.map((e: any) => [e.linha, e.erro])).toEqual([[5, expect.stringMatching(/código 9 não está neste inventário/)]]);
    expect(r.json).toMatchObject({ produtos: 3, semQuantidade: 0 });
    expect(await prisma.contagemEstoque.count()).toBe(0);
  });

  it("confirmar: contagem PLANILHA em conferência, saldo e custo de agora; nada muda até aprovar; aprovar lança as diferenças", async () => {
    // Com a linha 5 em erro, nada é criado; sem ela, a contagem entra inteira
    const recusada = await enviar(CSV, { descricao: "Fim de ano", etapa: "confirmar" });
    expect(recusada).toMatchObject({ status: 400, json: { erro: "1 linha está com erro. Nada foi gravado. Corrija a planilha e envie de novo." } });
    expect(await prisma.contagemEstoque.count()).toBe(0);
    const r = await enviar(CSV.split("\n").filter((_, i) => i !== 4).join("\n"), { descricao: "Fim de ano", etapa: "confirmar", observacao: "Inventário de fim de ano" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toMatchObject({ numero: "CNT-1", contados: 3, naoContados: 0, erros: 0 });
    const c = await prisma.contagemEstoque.findUnique({ where: { id: r.json.id }, include: { itens: { orderBy: { produtoId: "asc" } } } });
    expect(c).toMatchObject({ empresaId: "e1", origem: "PLANILHA", situacao: "CONFERENCIA", responsavelId: "u-gestor", criadoPorId: "u-gestor", observacao: "Inventário de fim de ano", localTipo: "ALMOXARIFADO" });
    expect(c.concluidaEm).toBeTruthy();
    expect(c.itens.map((i: any) => [i.produtoId, Number(i.quantidade), Number(i.saldoSistema), i.custoUnitario == null ? null : Number(i.custoUnitario), i.contadoPorId])).toEqual([
      ["p-cap", 6, 6, 20, "u-gestor"], ["p-gas", 4.5, 3, null, "u-gestor"], ["p-tubo", 8, 10, 50, "u-gestor"],
    ]);
    expect(await saldo("p-tubo")).toBe(10);

    const { conferenciaDaContagem, listarContagens } = await import("@/lib/estoque/contagem-server");
    const ator = { empresaId: "e1", usuarioId: "u-gestor", role: "OPERADOR", permissoes: PERM_GESTOR };
    const conf = await conferenciaDaContagem(ator, r.json.id);
    expect(conf).toMatchObject({ planilha: true, resumo: { contados: 3, iguais: 1, sobras: 1, faltas: 1, valorFalta: -100 } });
    expect((await listarContagens(ator))[0]).toMatchObject({ numero: "CNT-1", planilha: true, contados: 3, itens: 3 });

    // Sem recontagem na contagem por planilha
    const tubo = conf.diferencas.find((d: any) => d.produtoId === "p-tubo")!;
    expect((await decidir(r.json.id, { recontar: [tubo.id] })).status).toBe(409);
    const ap = await decidir(r.json.id, { aprovar: "todos" });
    expect(ap).toMatchObject({ status: 200, json: { situacao: "APROVADA", aprovados: 2 } });
    expect(await saldo("p-tubo")).toBe(8);
    expect(await saldo("p-gas")).toBe(4.5);
    expect(await saldo("p-cap")).toBe(6);
  });

  it("sem linha válida = 400 e nada gravado; sem a coluna = 400", async () => {
    const r = await enviar("codigo;produto;quantidade_contada\n1;Tubo;", { descricao: "Fim de ano", etapa: "confirmar" });
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/Nenhuma linha com quantidade válida/);
    expect((await enviar("codigo;produto\n1;Tubo")).json.erro).toMatch(/quantidade_contada/);
    expect(await prisma.contagemEstoque.count()).toBe(0);
  });

  it("veículo: o local certo; veículo de outra empresa = 400", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, update: { controlarEstoqueVeiculo: true }, create: { empresaId: "e1", controlarEstoqueVeiculo: true } });
    const r = await enviar("codigo;quantidade_contada\n3;2", { descricao: "Fim de ano", etapa: "confirmar", local: "VEICULO", veiculoId: "v1", categoriaProdutoId: "cat-gas" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await prisma.contagemEstoque.findUnique({ where: { id: r.json.id } })).toMatchObject({ localTipo: "VEICULO", veiculoId: "v1", categoriaProdutoId: "cat-gas" });
    const outra = await enviar("codigo;quantidade_contada\n3;2", { descricao: "Fim de ano", etapa: "confirmar", local: "VEICULO", veiculoId: "v-e2" });
    expect(outra).toMatchObject({ status: 400, json: { campos: { veiculoId: "Veículo inválido. Escolha outro." } } });
  });

  it("outra empresa: os produtos da e1 não casam", async () => {
    como("u-e2", PERM_GESTOR, "e2");
    const r = await enviar("codigo;quantidade_contada\n1;5\n9;6");
    expect(r.json.contadas.map((l: any) => l.produtoId)).toEqual(["p-e2"]);
    expect(r.json.erros.map((e: any) => e.linha)).toEqual([2]);
  });

  it("RBAC: sem Estoque › Aprovar contagem = 403 no modelo, na prévia e no confirmar", async () => {
    como("u-x", montarPermissoes({ estoque: ["visualizar", "contar"] }));
    expect((await baixar("local=ALMOXARIFADO")).status).toBe(403);
    expect((await enviar(CSV)).status).toBe(403);
    expect((await enviar(CSV, { descricao: "Fim de ano", etapa: "confirmar" })).status).toBe(403);
    como("u-y", montarPermissoes({ estoque: ["visualizar", "gerenciar"] }));
    expect((await enviar(CSV, { descricao: "Fim de ano", etapa: "confirmar" })).status).toBe(403);
    expect(await prisma.contagemEstoque.count()).toBe(0);
  });
});
