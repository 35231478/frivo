/**
 * Formação de preço (Prisma real, PostgreSQL real; schema descartável). Dados fictícios.
 *  - o SQL de produção cria só as 4 colunas, vazias, é idempotente e não muda preço nenhum;
 *  - o custo de cada produto: estoque, depois nota de compra, depois o informado; nunca o de outra empresa;
 *  - quem não vê custo não recebe nem grava o custo informado;
 *  - informar custos não muda preço cadastrado; o serviço por metro da biblioteca entra sem deslocamento.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/formacao-preco-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_formacao_preco_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SQL = path.join(RAIZ, "prisma/sql/2027-07-26_formacao_de_preco.sql");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string, permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } };
};
const semCusto = () => como("e1", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), "OPERADOR");
const pedido = (metodo: string, url: string, corpo?: unknown) => new NextRequest(`http://localhost${url}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
async function produto(metodo: "GET" | "PATCH" | "POST", id: string, corpo?: unknown) {
  const mod: any = metodo === "POST" ? await import("@/app/api/cadastros/[entidade]/route") : await import("@/app/api/cadastros/[entidade]/[id]/route");
  const res: Response = await mod[metodo](pedido(metodo, `/api/cadastros/produtos/${id}`, corpo), { params: Promise.resolve({ entidade: "produtos", id }) });
  return { status: res.status, json: await res.json() };
}
const custos = async (...ids: string[]) => {
  const { GET } = await import("@/app/api/estoque/custos/route");
  const r = await GET(pedido("GET", `/api/estoque/custos?ids=${ids.join(",")}`));
  return { status: r.status, custos: (await r.json()).custos };
};
const psql = (...args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

describe.skipIf(!URL_PG)("Formação de preço (PostgreSQL real)", () => {
  let prisma: any;
  const colunas = () => psql("-c", `SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || coalesce(numeric_precision::text, '') || ',' || coalesce(numeric_scale::text, '') || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' ORDER BY 1`).split("\n");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: `Clima Fictícia ${i + 1}`, cnpj: `12.345.678/000${i}-90`, email: `${id}@ficticio.test` })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("o SQL cria só as 4 colunas, vazias, igual ao Prisma; roda de novo sem erro e não muda preço", async () => {
    const esperado = colunas();
    psql("-c", `ALTER TABLE "orcamento_preco_custo" DROP COLUMN "custo_hora", DROP COLUMN "km_visita"; ALTER TABLE "produtos" DROP COLUMN "custo_informado"; ALTER TABLE "servicos" DROP COLUMN "visitas_previstas"`);
    psql("-c", `INSERT INTO "servicos" ("id", "empresa_id", "nome", "valor_padrao") VALUES ('antigo', 'e1', 'Serviço da casa', 250)`);
    const antes = colunas();
    for (let i = 0; i < 3; i++) psql("-f", SQL);
    expect(colunas().filter((c) => !antes.includes(c))).toEqual([
      "orcamento_preco_custo.custo_hora numeric 10,2 YES", "orcamento_preco_custo.km_visita numeric 8,2 YES",
      "produtos.custo_informado numeric 12,4 YES", "servicos.visitas_previstas numeric 6,2 YES",
    ]);
    expect(colunas()).toEqual(esperado);
    expect(psql("-c", `SELECT "valor_padrao" || '|' || ("visitas_previstas" IS NULL) FROM "servicos"`)).toBe("250.00|true");
  });

  it("o custo do produto: estoque, depois nota, depois o informado; o de outra empresa nunca entra", async () => {
    await prisma.produto.createMany({ data: [
      { id: "estoque", empresaId: "e1", codigo: 1, nome: "Com estoque", custoInformado: 1 }, { id: "nota", empresaId: "e1", codigo: 2, nome: "Com nota", custoInformado: 1 },
      { id: "informado", empresaId: "e1", codigo: 3, nome: "Só informado", custoInformado: 7.5, valorPadrao: 20 }, { id: "nada", empresaId: "e1", codigo: 4, nome: "Sem custo" },
      { id: "zero", empresaId: "e1", codigo: 5, nome: "Custo zero", custoInformado: 0 }, { id: "outra", empresaId: "e2", codigo: 1, nome: "Da outra", custoInformado: 99 },
    ] });
    await prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId: "estoque", tipo: "ENTRADA", origem: "AJUSTE", quantidade: 10, saldoApos: 10, custoUnitario: 40 } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora (fictícia)" } });
    await prisma.notaCompra.create({ data: { id: "n1", empresaId: "e1", fornecedorId: "f1", chaveAcesso: "ch1", numero: "1", serie: "1", dataEmissao: new Date("2026-10-01"), valorTotal: 1, xml: "<x/>", emitenteNome: "F", emitenteCnpj: "1" } });
    await prisma.notaCompraItem.create({ data: { notaId: "n1", numeroItem: 1, produtoId: "nota", valorUnitario: 120, fatorConversao: 12, codigoFornecedor: "X", descricaoFornecedor: "Item", unidade: "cx", quantidade: 1, valorTotal: 120 } });
    como("e1");
    expect(await custos("estoque", "nota", "informado", "nada", "zero", "outra")).toEqual({ status: 200, custos: { estoque: 40, nota: 10, informado: 7.5 } });
    como("e2");
    expect((await custos("informado", "outra")).custos).toEqual({ outra: 99 });
    semCusto();
    expect((await custos("informado")).status).toBe(403);
  });

  it("informar o custo não muda o preço; sem ver custo, o campo não vem nem é gravado", async () => {
    como("e1");
    expect((await produto("PATCH", "informado", { custoInformado: "8,25" })).status).toBe(200);
    let p = await prisma.produto.findUnique({ where: { id: "informado" } });
    expect([Number(p.custoInformado), Number(p.valorPadrao)]).toEqual([8.25, 20]);
    expect((await produto("PATCH", "informado", { custoInformado: "-1" })).status).toBe(400);
    expect(Number((await produto("GET", "informado")).json.custoInformado)).toBe(8.25);

    semCusto();
    expect((await produto("GET", "informado")).json).not.toHaveProperty("custoInformado");
    const r = await produto("PATCH", "informado", { custoInformado: "1", nome: "Só informado 2" });
    expect([r.status, "custoInformado" in r.json]).toEqual([200, false]);
    expect(Number((await prisma.produto.findUnique({ where: { id: "informado" } })).custoInformado)).toBe(8.25);
    const novo = await produto("POST", "", { nome: "Criado sem ver custo", custoInformado: "5" });
    expect(novo.status).toBe(201);
    expect((await prisma.produto.findUnique({ where: { id: novo.json.id } })).custoInformado).toBeNull();
    // Outra empresa não alcança o produto
    como("e2");
    expect((await produto("PATCH", "informado", { custoInformado: "2" })).status).toBe(404);
  });

  it("os custos da empresa gravam a hora e o km por visita, cada empresa os seus, sem mexer em serviço nem produto", async () => {
    const rota = await import("@/app/api/configuracoes/preco-custo/route");
    const foto = async () => JSON.stringify([await prisma.servico.findMany(), await prisma.produto.findMany({ orderBy: { id: "asc" } })]);
    const antes = await foto();
    const cfg = { margemPct: 30, impostosPct: 8, custoKm: 1.2, custoVisita: 15, custoHora: 42.5, kmVisita: 18 };
    como("e1");
    expect((await rota.PUT(pedido("PUT", "/x", { ...cfg, custoHora: 0 }))).status).toBe(400);
    expect((await (await rota.PUT(pedido("PUT", "/x", cfg))).json()).config).toEqual(cfg);
    expect((await (await rota.GET()).json()).config).toEqual(cfg);
    como("e2");
    expect((await (await rota.GET()).json()).config).toMatchObject({ custoHora: null, kmVisita: null, margemPct: 0 });
    expect(await foto()).toBe(antes);
  });

  it("biblioteca: o serviço por metro entra com zero visitas; o serviço por unidade, em branco", async () => {
    como("e2");
    const { SERVICOS } = await import("@/lib/climatizacao/biblioteca");
    const metro = SERVICOS.find((s) => s.unidade === "m")!, unidade = SERVICOS.find((s) => s.unidade === "un")!;
    const { POST } = await import("@/app/api/climatizacao/biblioteca/route");
    expect((await POST(pedido("POST", "/x", { servicos: [metro.id, unidade.id], produtos: [] }))).status).toBe(201);
    const v = async (nome: string) => (await prisma.servico.findFirst({ where: { empresaId: "e2", nome } })).visitasPrevistas;
    expect(Number(await v(metro.nome))).toBe(0);
    expect(await v(metro.nome)).not.toBeNull();
    expect(await v(unidade.nome)).toBeNull();
    expect(await prisma.servico.count({ where: { empresaId: "e2", valorPadrao: { not: null } } })).toBe(0);
  });
});
