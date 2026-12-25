/**
 * Prova das funções: a lista dos centros de custo na ordem do código (e a coluna clicada valendo) e a categoria e o centro
 * padrão do fornecedor trocados pela ficha, com o Prisma real num PostgreSQL real.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/centros-ordem-padrao
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_centros_ordem_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const req = (url: string, method = "GET", corpo?: unknown) => new NextRequest(`http://localhost${url}`, {
  method, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
});
describe.skipIf(!URL_PG)("Ordem dos centros de custo e padrão do fornecedor (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [id, cnpj] of [["e1", "12345678000190"], ["e2", "98765432000110"]]) await prisma.empresa.create({ data: { id, nome: id, cnpj, email: `${id}@x.com` } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    const centros = [["adm", "Administrativo", null], ["com", "Comercial", "10.01"], ["fro", "Frota", "2.02"], ["ins", "Instalação", "1.01"], ["obr", "Obras", null]] as const;
    for (const [id, nome, codigo] of centros) await prisma.centroCusto.create({ data: { id, empresaId: "e1", nome, codigo } });
    await prisma.centroCusto.create({ data: { id: "ina", empresaId: "e1", nome: "Encerrada", codigo: "9.09", ativo: false } });
    await prisma.centroCusto.create({ data: { id: "outra", empresaId: "e2", nome: "Obras", codigo: "1.02" } });
    for (const [id, empresaId, tipo, grupo] of [["pec", "e1", "DESPESA", false], ["fre", "e1", "DESPESA", false], ["gru", "e1", "DESPESA", true], ["rec", "e1", "RECEITA", false], ["alh", "e2", "DESPESA", false]] as const)
      await prisma.categoriaFinanceira.create({ data: { id, empresaId, nome: `Categoria ${id}`, tipo, grupo } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const lista = async (q: string) => {
    const { GET } = await import("@/app/api/cadastros/[entidade]/route");
    return (await GET(req(`/api/cadastros/centros-custo?${q}`), { params: Promise.resolve({ entidade: "centros-custo" }) } as any)).json();
  };
  const ids = (l: { id: string }[]) => l.map((x) => x.id);

  it("a lista abre por código, a página segue a ordem e o clique na coluna continua valendo", async () => {
    expect(ids(await lista("ativo=sim"))).toEqual(["ins", "fro", "com", "adm", "obr"]);
    const p1 = await lista("pagina=1&por=10&ativo=sim");
    expect([ids(p1.itens), p1.total]).toEqual([["ins", "fro", "com", "adm", "obr"], 5]);
    expect(p1.itens[0].uso).toEqual({ receitas: 0, despesas: 0, contratos: 0 });
    expect(ids((await lista("pagina=1&por=10&ativo=sim&ordem=nome")).itens)).toEqual(["adm", "com", "fro", "ins", "obr"]);
    expect(ids((await lista("pagina=1&por=10&ativo=sim&ordem=nome&dir=desc")).itens)).toEqual(["obr", "ins", "fro", "com", "adm"]);
    expect(ids((await lista("pagina=1&por=10&ativo=sim&ordem=codigo&dir=desc")).itens)).toEqual(["com", "fro", "ins", "adm", "obr"]);
  });

  it("empresa sem código: a lista fica pelo nome", async () => {
    const { listarCadastroPaginado } = await import("@/lib/cadastros/servidor");
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    for (const nome of ["Zona sul", "Almoxarifado"]) await prisma.centroCusto.create({ data: { empresaId: "e2", nome } });
    await prisma.centroCusto.update({ where: { id: "outra" }, data: { codigo: null } });
    expect((await listarCadastroPaginado(CADASTROS["centros-custo"], "e2", { ativo: "sim" }, {})).itens.map((x) => x.nome)).toEqual(["Almoxarifado", "Obras", "Zona sul"]);
  });

  const salvar = async (id: string, corpo: unknown) => {
    const { PUT } = await import("@/app/api/cadastros-perfis/fornecedor/[id]/route");
    const r = await PUT(req(`/api/cadastros-perfis/fornecedor/${id}`, "PUT", corpo), { params: Promise.resolve({ id }) } as any) as Response;
    return { status: r.status, json: await r.json() };
  };
  const padrao = async (id: string) => { const f = await prisma.fornecedor.findUnique({ where: { id } }); return [f.categoriaPadraoId, f.centroCustoPadraoId]; };

  it("só fornecedor: troca, tira e não perde o que não veio no corpo", async () => {
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Frio Peças", categoriaPadraoId: "pec", centroCustoPadraoId: "ina" } });
    expect((await salvar("f1", { nome: "Frio Peças Ltda" })).status).toBe(200);
    expect(await padrao("f1")).toEqual(["pec", "ina"]);
    // O centro inativo que já era o padrão pode ficar; escolher outro inativo, não
    expect((await salvar("f1", { nome: "Frio Peças", padraoFornecedor: { categoriaId: "fre", centroCustoId: "ina" } })).status).toBe(200);
    expect(await padrao("f1")).toEqual(["fre", "ina"]);
    expect((await salvar("f1", { nome: "Frio Peças", padraoFornecedor: { centroCustoId: "" } })).status).toBe(200);
    expect(await padrao("f1")).toEqual(["fre", null]);
  });

  it("recusa grupo, receita, inativo e o que é de outra empresa, no campo certo", async () => {
    for (const categoriaId of ["gru", "rec", "alh"]) {
      const r = await salvar("f1", { nome: "Frio Peças", padraoFornecedor: { categoriaId } });
      expect([categoriaId, r.status, Object.keys(r.json.campos)]).toEqual([categoriaId, 400, ["categoriaPadraoId"]]);
    }
    for (const centroCustoId of ["ina", "outra"]) {
      const r = await salvar("f1", { nome: "Frio Peças", padraoFornecedor: { centroCustoId } });
      expect([centroCustoId, r.status, Object.keys(r.json.campos)]).toEqual([centroCustoId, 400, ["centroCustoPadraoId"]]);
    }
    expect(await padrao("f1")).toEqual(["fre", null]);
  });

  it("cadastro que é cliente e fornecedor: grava no fornecedor ligado; sem a permissão de fornecedor, recusa", async () => {
    await prisma.cliente.create({ data: { id: "k1", empresaId: "e1", nome: "Clima Peças Ltda", nomeFantasia: "Clima Peças", tipoPessoa: "JURIDICA" } });
    await prisma.fornecedor.create({ data: { id: "f2", empresaId: "e1", clienteId: "k1", nome: "Clima Peças" } });
    const { PUT } = await import("@/app/api/clientes/[id]/route");
    const enviar = (corpo: object) => PUT(req("/api/clientes/k1", "PUT", { nome: "Clima Peças Ltda", nomeFantasia: "Clima Peças", tipoPessoa: "JURIDICA", ...corpo }), { params: Promise.resolve({ id: "k1" }) } as any);
    expect((await enviar({ padraoFornecedor: { categoriaId: "pec", centroCustoId: "fro" } })).status).toBe(200);
    expect(await padrao("f2")).toEqual(["pec", "fro"]);
    const { carregarFichaCliente } = await import("@/lib/clientes/ficha-server");
    expect((await carregarFichaCliente("k1", "e1"))!.dados.fornecedor).toMatchObject({ categoriaPadrao: { nome: "Categoria pec" }, centroCustoPadrao: { nome: "Frota", codigo: "2.02" } });
    const admin = sessao.atual;
    const p = structuredClone(permissoesTotais()) as any;
    p.financeiro.fluxoCaixa = false; p.configuracoes.gerenciar = false;
    sessao.atual = { user: { ...admin.user, role: "OPERADOR", permissoes: p } };
    expect((await enviar({ padraoFornecedor: { categoriaId: "fre" } })).status).toBe(403);
    expect((await enviar({})).status).toBe(200);
    sessao.atual = admin;
    expect(await padrao("f2")).toEqual(["pec", "fro"]);
  });

  it("cadastro novo já nasce com o padrão escolhido", async () => {
    const { POST } = await import("@/app/api/cadastros-perfis/fornecedor/route");
    const r = await POST(req("/api/cadastros-perfis/fornecedor", "POST", { nome: "Gás Norte", padraoFornecedor: { categoriaId: "pec", centroCustoId: "ins" } })) as Response;
    expect(r.status).toBe(201);
    expect(await padrao((await r.json()).id)).toEqual(["pec", "ins"]);
  });
});
