/**
 * Biblioteca de climatização: importar pela rota real (Prisma real, PostgreSQL real; schema descartável). Dados fictícios.
 *  - o SQL de produção cria só as 4 colunas, vazias, é idempotente e não cria serviço nem produto;
 *  - importar cria serviços e produtos SÓ na empresa da sessão, com tempo, materiais e sem preço;
 *  - o que já existe (com preço) não muda e não é criado de novo; dois pedidos ao mesmo tempo não dobram;
 *  - unidade diferente usa a unidade de uso ou fica fora; inativo e kit ficam fora, e a resposta diz;
 *  - permissões: serviço pede Configurações › Gerenciar; produto aceita Estoque › Cadastrar produtos.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/climatizacao-biblioteca-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { PRODUTOS, produtosDosServicos, SERVICOS, servicoDaBiblioteca } from "@/lib/climatizacao/biblioteca";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_clima_biblioteca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SQL = path.join(RAIZ, "prisma/sql/2027-07-25_biblioteca_climatizacao.sql");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string, permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(metodo: "GET" | "POST", corpo?: unknown) {
  const mod: any = await import("@/app/api/climatizacao/biblioteca/route");
  const res: Response = metodo === "GET" ? await mod.GET() : await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json() };
}
const importar = (servicos: string[], produtos: string[] = []) => chamar("POST", { servicos, produtos });
const psql = (...args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

describe.skipIf(!URL_PG)("Biblioteca de climatização: importar (PostgreSQL real)", () => {
  let prisma: any;
  const colunas = () => psql("-c", `SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || coalesce(numeric_precision::text, '') || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' ORDER BY 1`).split("\n");
  const NOVAS = ["produtos.origem_biblioteca text  YES", "servicos.equipe_pessoas integer 32 YES", "servicos.horas_previstas numeric 6 YES", "servicos.origem_biblioteca text  YES"];
  const completo = (empresaId: string, id: string) => prisma.servico.findFirst({ where: { empresaId, origemBiblioteca: `${id}@1` }, include: { materiais: { orderBy: { ordem: "asc" }, include: { produto: true } } } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: ["e1", "e2", "e3", "e4"].map((id, i) => ({ id, nome: `Clima Fictícia ${i + 1}`, cnpj: `12.345.678/000${i}-90`, email: `${id}@ficticio.test` })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("o SQL cria só as 4 colunas, vazias, igual ao Prisma; roda de novo sem erro e não cria nenhum cadastro", async () => {
    const esperado = colunas();
    psql("-c", `ALTER TABLE "servicos" DROP COLUMN "horas_previstas", DROP COLUMN "equipe_pessoas", DROP COLUMN "origem_biblioteca"; ALTER TABLE "produtos" DROP COLUMN "origem_biblioteca"`);
    psql("-c", `INSERT INTO "servicos" ("id", "empresa_id", "nome", "valor_padrao") VALUES ('antigo', 'e2', 'Serviço da casa', 250)`);
    const antes = colunas();
    for (let i = 0; i < 3; i++) psql("-f", SQL);
    expect(colunas().filter((c) => !antes.includes(c))).toEqual(NOVAS);
    expect(colunas()).toEqual(esperado);
    expect(psql("-c", `SELECT "id" || '|' || "valor_padrao" || '|' || ("horas_previstas" IS NULL) || '|' || ("origem_biblioteca" IS NULL) FROM "servicos"`)).toBe("antigo|250.00|true|true");
    expect(psql("-c", `SELECT count(*) FROM "produtos"`)).toBe("0");
  });

  it("importa um serviço com tempo, equipe, descrição e materiais; sem preço; a outra empresa não recebe nada", async () => {
    como("e1");
    expect((await chamar("GET")).json).toEqual({ servicos: {}, produtos: {} });
    const id = "instalacao-hi-wall-12", modelo = servicoDaBiblioteca(id)!;
    const r = await importar([id]);
    expect(r).toEqual({ status: 201, json: { servicos: 1, produtos: modelo.materiais.length, jaExistiam: 0, foraDosMateriais: [] } });
    const s = await completo("e1", id);
    expect(s).toMatchObject({ nome: modelo.nome, descricao: modelo.descricao, codigo: "INST01", unidade: "un", categoria: "Instalação", equipePessoas: 2, tipo: "PRESTADO", ativo: true, valorPadrao: null, valorCusto: null, codigoLc116: null });
    expect(Number(s.horasPrevistas)).toBe(3);
    expect(s.materiais.map((m: any) => [m.produto.origemBiblioteca, Number(m.quantidade)])).toEqual(modelo.materiais.map((m) => [`${m.produto}@1`, m.quantidade]));
    const ps = await prisma.produto.findMany({ where: { empresaId: "e1" }, orderBy: { codigo: "asc" } });
    expect(ps.map((p: any) => p.codigo)).toEqual(ps.map((_: any, i: number) => i + 1));
    expect(ps.filter((p: any) => p.valorPadrao != null || p.margemVenda != null || p.ncm != null || Number(p.saldo) !== 0)).toEqual([]);
    expect(await prisma.servico.count({ where: { empresaId: "e2" } })).toBe(1);
    expect(await prisma.produto.count({ where: { empresaId: { not: "e1" } } })).toBe(0);
    expect(await prisma.empresaEvento.findMany({ where: { empresaId: "e1" }, select: { usuarioId: true, detalhe: true } }))
      .toEqual([{ usuarioId: "u-e1", detalhe: `Importou da biblioteca de climatização\nServiços: 1\nProdutos: ${modelo.materiais.length}` }]);
  });

  it("importar de novo não muda nem dobra: preço, nome e tempo ajustados ficam", async () => {
    como("e1");
    const s = await completo("e1", "instalacao-hi-wall-12");
    await prisma.servico.update({ where: { id: s.id }, data: { nome: "Instalação 12 mil", valorPadrao: 890, horasPrevistas: 2.5 } });
    const foto = async () => JSON.stringify([await prisma.servico.findMany({ where: { empresaId: "e1" }, include: { materiais: true } }), await prisma.produto.findMany({ where: { empresaId: "e1" }, orderBy: { codigo: "asc" } })]);
    const antes = await foto();
    expect((await importar(["instalacao-hi-wall-12"], ["tubo-cobre-1-4"])).json).toEqual({ servicos: 0, produtos: 0, jaExistiam: 2, foraDosMateriais: [] });
    expect(await foto()).toBe(antes);
    expect((await chamar("GET")).json.servicos).toEqual({ "instalacao-hi-wall-12": "ativo" });
  });

  it("usa o produto que a empresa já tem: mesma unidade, unidade de uso ou fora dos materiais, sem mudar nada nele", async () => {
    como("e3");
    const criar = (data: any) => prisma.produto.create({ data: { empresaId: "e3", ...data } });
    await criar({ codigo: 7, nome: "TUBO DE COBRE 1/4\"", unidade: "kg", unidadeUso: "m", fatorUso: 0.123, valorPadrao: 99 });
    await criar({ codigo: 8, nome: "Tubo de cobre 1/2\"", unidade: "br" });
    await criar({ codigo: 9, nome: "Fita de PVC para acabamento da linha", unidade: "rl", ativo: false });
    await criar({ codigo: 10, nome: "Calço de borracha antivibração", unidade: "un", sku: "11" });
    const r = await importar(["instalacao-hi-wall-12"]);
    expect(r.json.foraDosMateriais.sort((a: any, b: any) => a.nome.localeCompare(b.nome))).toEqual([
      { nome: "Fita de PVC para acabamento da linha", motivo: "INATIVO" }, { nome: "Tubo de cobre 1/2\"", motivo: "UNIDADE" },
    ]);
    const s = await completo("e3", "instalacao-hi-wall-12");
    const porCodigo = new Map(s.materiais.map((m: any) => [m.produto.codigo, Number(m.quantidade)]));
    expect(porCodigo.get(7)).toBe(0.369); // 3 m × 0,123 kg
    expect(porCodigo.get(10)).toBe(4);
    expect([porCodigo.has(8), porCodigo.has(9)]).toEqual([false, false]);
    // O número 11 já é o SKU de outro produto: a numeração nova pula
    const novos = (await prisma.produto.findMany({ where: { empresaId: "e3", origemBiblioteca: { not: null } } })).map((p: any) => p.codigo);
    expect(Math.min(...novos)).toBe(12);
    expect(await prisma.produto.findFirst({ where: { empresaId: "e3", codigo: 7 } })).toMatchObject({ nome: "TUBO DE COBRE 1/4\"", unidade: "kg", origemBiblioteca: null });
    expect(Number((await prisma.produto.findFirst({ where: { empresaId: "e3", codigo: 7 } })).valorPadrao)).toBe(99);
  });

  it("a biblioteca inteira importa em um pedido, e dois cliques ao mesmo tempo não dobram", async () => {
    como("e4");
    const tudo = [SERVICOS.map((s) => s.id), PRODUTOS.map((p) => p.id)] as const;
    const [a, b] = await Promise.all([importar(...tudo), importar(...tudo)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.json.servicos + b.json.servicos).toBe(SERVICOS.length);
    expect(a.json.produtos + b.json.produtos).toBe(PRODUTOS.length);
    const servicos = await prisma.servico.findMany({ where: { empresaId: "e4" }, include: { _count: { select: { materiais: true } } } });
    expect(servicos).toHaveLength(SERVICOS.length);
    expect(new Set(servicos.map((s: any) => s.codigo)).size).toBe(SERVICOS.length);
    expect(servicos.reduce((n: number, s: any) => n + s._count.materiais, 0)).toBe(SERVICOS.reduce((n, s) => n + s.materiais.length, 0));
    expect(servicos.every((s: any) => s.valorPadrao === null)).toBe(true);
    expect(await prisma.produto.count({ where: { empresaId: "e4" } })).toBe(PRODUTOS.length);
    // o cadastro continua a numeração de onde a biblioteca parou
    const { criarCadastro } = await import("@/lib/cadastros/servidor");
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const r: any = await criarCadastro(CADASTROS.servicos, { id: "u-e4", empresaId: "e4", permissoes: permissoesTotais(), role: "ADMIN" } as any, { nome: "Troca de gaxeta", horasPrevistas: "1,5", equipePessoas: "2" });
    expect(r.ok).toBe(true);
    expect(Number(r.item.horasPrevistas)).toBe(1.5);
    expect(servicos.some((s: any) => s.codigo === r.item.codigo)).toBe(false);
  });

  it("permissão: serviço só com Configurações › Gerenciar; produto também com Estoque › Cadastrar produtos; pedido inválido não grava", async () => {
    const antes = await prisma.servico.count();
    como("e2", { estoque: { cadastrarProdutos: true } }, "USUARIO");
    expect((await importar(["corretiva-dreno"])).status).toBe(403);
    expect((await importar([], ["fluido-r32"])).json).toMatchObject({ servicos: 0, produtos: 1 });
    como("e2", { ordens: { visualizar: true } }, "USUARIO");
    expect([(await importar([], ["fluido-r32"])).status, (await chamar("GET")).status]).toEqual([403, 403]);
    como("e2");
    expect((await importar([])).status).toBe(400);
    expect((await importar(["nao-existe"])).status).toBe(404);
    expect((await chamar("POST", { servicos: ["corretiva-dreno"], produtos: [], valorPadrao: 10 })).status).toBe(400);
    sessao.atual = null;
    expect((await importar(["corretiva-dreno"])).status).toBe(401);
    expect(await prisma.servico.count()).toBe(antes);
    expect(produtosDosServicos(["corretiva-dreno"])).toEqual(["pastilha-bandeja"]);
  });
});
