/**
 * Mudar de sistema: as duas planilhas do Conta Azul com o saldo (a de produtos e a Situação de estoque), com as rotas reais
 * num PostgreSQL real. O "Código do produto" vira o Código (SKU) do Frivo, e o saldo acha o produto por ele, com ou sem nome.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { analisar } from "@/lib/importacao/motor";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mudar_produto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const PRODUTOS = [
  ["Código do produto", "Código de barras (EAN)", "Nome do produto", "Valor de venda", "Quantidade em estoque", "Quantidade mínima", "Quantidade máxima", "Observações"],
  ["500", "7891000315507", 'Tubo de cobre 1/4"', "12,90", "12", "2", "20", ""],
  ["PRD-002", "", "Gás R-410A", "1.087,60", "7,5", "3", "30", ""],
];
const SITUACAO = [
  ["Código do produto", "Unidade de medida", "Categoria do produto", "Custo médio", "Valor de venda", "Estoque reservado", "Estoque disponível", "Custo total"],
  ["500", "UN", "Peças", "6,00", "12,90", "0", "12", "72,00"],
  ["prd-002", "KG", "Gases", "500,00", "1.087,60", "2", "7,5", "3.750,00"],
];

async function importar(entidade: string, etapa: "previa" | "confirmar", linhas: string[][]) {
  const fd = new FormData();
  fd.append("arquivo", new File([gerarCsv(linhas)], "dados.csv", { type: "text/csv" }));
  fd.append("etapa", etapa);
  const { POST } = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

it("o código que o Excel leu como número também acha o produto", () => {
  const ctx = { existentes: new Map([["sku:500", "p1"]]), refs: {}, podeAtualizar: true, mapas: {} } as any;
  const a = analisar([["Código do produto", "Estoque disponível"], [500, 12], [501, 3]], IMPORTACOES.estoque, ctx);
  expect(a.linhas.map((l) => [l.existenteId, l.rotulo, l.erros])).toEqual([["p1", "código 500", []], [undefined, "código 501", ["codigo: nenhum produto com o código “501”. Importe a planilha de produtos antes."]]]);
});

describe.skipIf(!URL_PG)("produtos e saldo do Conta Azul (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/importacao/[entidade]/route");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLoteItem", "importacaoLote", "movimentacaoEstoque", "produto", "categoriaProduto", "usuario", "empresa"]) await prisma[m].deleteMany({});
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Zé", email: "ze@x.com", senha: "x" } });
    sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } };
  });
  const saldos = async () => (await prisma.produto.findMany({ orderBy: { nome: "asc" } })).map((p: any) => [p.sku, p.gtin, Number(p.saldo)]);

  it("produtos: código e código de barras entram; a mesma planilha, no estoque, traz o saldo; de novo, não repete", async () => {
    expect((await importar("produtos", "confirmar", PRODUTOS)).json).toMatchObject({ criados: 2 });
    expect(await saldos()).toEqual([["PRD-002", null, 0], ["500", "7891000315507", 0]]);
    expect((await importar("produtos", "previa", PRODUTOS)).json.analise.resumo).toMatchObject({ criar: 0, erros: 0 });
    expect((await importar("estoque", "previa", PRODUTOS)).json.analise.resumo).toMatchObject({ atualizar: 2, erros: 0 });
    expect((await importar("estoque", "confirmar", PRODUTOS)).status).toBe(200);
    expect((await saldos()).map((s: any) => s[2])).toEqual([7.5, 12]);
  });

  it("Situação de estoque, sem o nome do produto: saldo e custo médio pelo código, com aviso do reservado", async () => {
    await importar("produtos", "confirmar", PRODUTOS);
    const p = await importar("estoque", "previa", SITUACAO);
    expect(p.json.analise.linhas.map((l: any) => [l.erros, l.avisos ?? []])).toEqual([[[], []], [[], ["Há 2 em estoque reservado no sistema anterior: conferir se faz parte do saldo."]]]);
    await importar("estoque", "confirmar", SITUACAO);
    expect(await saldos()).toEqual([["PRD-002", null, 7.5], ["500", "7891000315507", 12]]);
    expect((await prisma.movimentacaoEstoque.findMany()).map((m: any) => Number(m.custoUnitario)).sort((a: number, b: number) => a - b)).toEqual([6, 500]);
  });

  it("produtos com categoria e aplicação: a que não existe é criada uma vez, a inativa fica de fora, e o lote desfaz as duas coisas", async () => {
    await prisma.categoriaProduto.createMany({ data: [{ id: "c-ele", empresaId: "e1", nome: "Elétrica" }, { id: "c-ant", empresaId: "e1", nome: "Antiga", ativo: false }, { id: "c-e2", empresaId: (await prisma.empresa.create({ data: { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" } })).id, nome: "Fluidos" }] });
    const t = [["Nome", "Categoria", "Aplicação"], ["Cabo PP", "eletrica", "Material"], ["R-410A", "Fluidos", "Consumo"], ["R-32", "FLUIDOS", ""], ["Gaxeta", "Antiga", "Peça"]];
    const p = (await importar("produtos", "previa", t)).json.analise;
    expect([p.resumo.erros, p.resumo.avisos, p.colunasIgnoradas]).toEqual([0, 2, []]);
    expect(p.linhas.map((l: any) => l.avisos ?? [])).toEqual([[], ["categoria “Fluidos” não existe: será criada."], [], ["categoria “Antiga” está inativa e fica de fora. Reative em Estoque › Categorias de produto."]]);
    const r = (await importar("produtos", "confirmar", t)).json;
    expect(r.observacoes).toContain("Categoria criada (revise em Estoque › Categorias de produto): Fluidos.");
    expect(r.avisos.map((a: any) => a.linha)).toEqual([5]); // só a inativa: as criadas já estão na observação
    const lista = async () => (await prisma.produto.findMany({ where: { empresaId: "e1" }, orderBy: { nome: "asc" }, include: { categoriaProduto: true } })).map((x: any) => [x.nome, x.categoriaProduto?.nome ?? null, x.categoriaProduto?.empresaId ?? null, x.uso]);
    expect(await lista()).toEqual([["Cabo PP", "Elétrica", "e1", "MATERIAL"], ["Gaxeta", null, null, "PECA"], ["R-32", "Fluidos", "e1", "MATERIAL"], ["R-410A", "Fluidos", "e1", "MATERIAL"]]);
    // Trocar a categoria na planilha diz o nome, não o código; igual fica de fora
    const de = (await importar("produtos", "previa", [["Nome", "Categoria"], ["R-32", "Elétrica"], ["R-410A", "Fluidos"], ["Cabo PP", "Cabos"]])).json.analise.linhas;
    expect(de.map((l: any) => [l.status, l.muda ?? null])).toEqual([["atualizar", "Muda: categoria (Fluidos → Elétrica)."], ["fora", null], ["atualizar", null]]);
    // Desfazer apaga os produtos e a categoria que a importação criou; a que já existia fica
    const { POST } = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
    expect((await POST(new Request("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id: r.loteId }) })).status).toBe(200);
    expect(await lista()).toEqual([]);
    expect((await prisma.categoriaProduto.findMany({ where: { empresaId: "e1" }, orderBy: { nome: "asc" } })).map((c: any) => c.nome)).toEqual(["Antiga", "Elétrica"]);
  });

  it("produto contado, ainda sem custo: a planilha com o mesmo saldo traz o custo médio; de novo, não muda", async () => {
    const { movimentar } = await import("@/lib/estoque/servidor"), { custosMedios } = await import("@/lib/estoque/custo");
    await importar("produtos", "confirmar", [["Nome", "Unidade"], ["R-410A", "kg"], ["Fita", "un"]]);
    const [fita, gas] = await prisma.produto.findMany({ orderBy: { nome: "asc" } });
    await movimentar({ empresaId: "e1", produtoId: gas.id, operacao: "DIFERENCA_CONTAGEM", valor: 32.903, usuarioId: "u1" });
    await movimentar({ empresaId: "e1", produtoId: fita.id, operacao: "ENTRADA", valor: 10, custoUnitario: 4, usuarioId: "u1" });
    const t = [["produto", "quantidade", "custo_unitario"], ["R-410A", "32,903", "87,50"], ["Fita", "10", "9,00"]];
    expect((await importar("estoque", "previa", t)).json.analise.linhas.map((l: any) => [l.muda, l.avisos])).toEqual([
      ["Saldo inicial: custo médio de R$ 87,50. A quantidade não muda.", undefined],
      [undefined, ["O saldo já é 10: nada a lançar.", "O produto já tem custo médio, e ele não muda."]],
    ]);
    const r = (await importar("estoque", "confirmar", t)).json;
    expect([r.atualizados, r.observacoes]).toEqual([1, ["1 custo entrou como Saldo inicial.", "1 produto já estava com esse saldo: nada foi lançado."]]);
    expect(await custosMedios("e1", [gas.id, fita.id])).toEqual(new Map([[gas.id, 87.5], [fita.id, 4]]));
    expect(Number((await prisma.produto.findUnique({ where: { id: gas.id } })).saldo)).toBe(32.903);
    expect((await importar("estoque", "confirmar", [t[0], ["R-410A", "32,903", "99,00"]])).json).toMatchObject({ atualizados: 0 });
    expect((await custosMedios("e1", [gas.id])).get(gas.id)).toBe(87.5);
  });
});
