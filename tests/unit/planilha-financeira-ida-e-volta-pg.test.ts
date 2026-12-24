/**
 * Categorias e contas financeiras: a planilha que o Frivo exporta volta sem recusa (PostgreSQL real). A categoria a
 * classificar sai sem tipo e não barra as outras; a conta sem tipo sai na exportação; o cartão continua de fora.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/planilha-financeira-ida-e-volta-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarXlsx, lerPlanilha, type Tabela } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_volta_financeira_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

async function importar(entidade: string, t: Tabela, etapa = "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(gerarXlsx([{ nome: "Plan1", linhas: t.map((l) => l.map((c) => c ?? "")) }]))], `${entidade}.xlsx`));
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res = await mod.POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json()) as any };
}
async function exportar(entidade: string): Promise<Tabela> {
  const mod = await import("@/app/api/importacao/[entidade]/exportar/route");
  const res = await mod.GET(new Request(`http://localhost/api/importacao/${entidade}/exportar`), { params: Promise.resolve({ entidade }) });
  expect(res.status).toBe(200);
  return lerPlanilha(Buffer.from(await res.arrayBuffer()), "x.xlsx");
}
const situacoes = (r: any) => Object.fromEntries(r.json.analise.linhas.map((l: any) => [l.rotulo, l.status]));

describe.skipIf(!URL_PG)("planilhas do financeiro, ida e volta (PostgreSQL real)", () => {
  let prisma: any;
  const cat = (id: string) => prisma.categoriaFinanceira.findUnique({ where: { id }, select: { tipo: true, grupoId: true } });
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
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
    for (const m of ["importacaoLote", "categoriaFinanceira", "contaBancaria", "usuario", "empresa"]) await prisma[m].deleteMany({});
    const e1 = { empresaId: "e1" };
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", ...e1, nome: "Zé", email: "ze@x.com", senha: "x" } });
    sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.categoriaFinanceira.create({ data: { id: "g1", ...e1, nome: "Despesas administrativas", tipo: "DESPESA", grupo: true } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "c1", ...e1, nome: "Aluguel", tipo: "DESPESA", grupoId: "g1" },
      { id: "c2", ...e1, nome: "Ferramentas", tipo: null },
      { id: "c3", ...e1, nome: "Serviços avulsos", tipo: null },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "b1", ...e1, nome: "Conta principal", banco: "Banco Exemplo", tipo: null },
      { id: "b2", ...e1, nome: "Conta corrente", tipo: "CONTA_CORRENTE" },
      { id: "b3", ...e1, nome: "Cartão da empresa", tipo: "CARTAO_CREDITO" },
    ] });
  });

  it("categorias: a planilha exportada volta sem erro; a classificar fica de fora e não muda", async () => {
    const r = await importar("categorias-financeiras", await exportar("categorias-financeiras"), "previa");
    expect(r.json.analise.resumo.erros).toBe(0);
    expect(situacoes(r)).toMatchObject({ Ferramentas: "fora", "Serviços avulsos": "fora" });
    expect(situacoes(r).Aluguel).not.toBe("erro");
    expect(r.json.analise.linhas.find((l: any) => l.rotulo === "Ferramentas").erros[0]).toContain("A classificar no Frivo");
  });

  it("categorias: preencher o tipo e o grupo na planilha classifica a categoria, sem duplicar", async () => {
    const t = (await exportar("categorias-financeiras")).map((l) => (l[1] === "Ferramentas" ? ["Despesa", l[1], "Despesas administrativas"] : l));
    const r = await importar("categorias-financeiras", t);
    expect(r.status).toBe(200);
    expect(await cat("c2")).toEqual({ tipo: "DESPESA", grupoId: "g1" });
    expect(await cat("c3")).toEqual({ tipo: null, grupoId: null });
    expect(await cat("c1")).toEqual({ tipo: "DESPESA", grupoId: "g1" });
    expect(await prisma.categoriaFinanceira.count({ where: { empresaId: "e1" } })).toBe(4);
  });

  it("categorias: a mesma a classificar nos dois lados é recusada, e a nova sem tipo também", async () => {
    const r = await importar("categorias-financeiras", [["tipo", "nome"], ["Receita", "Ferramentas"], ["Despesa", "Ferramentas"], ["", "Categoria nova"]], "previa");
    expect(r.json.analise.linhas.map((l: any) => l.status)).toEqual(["atualizar", "erro", "erro"]);
    expect(r.json.analise.linhas[1].erros.join()).toContain("já classifica");
    expect(r.json.analise.linhas[2].erros.join()).toContain("tipo: obrigatório");
  });

  it("contas financeiras: a conta sem tipo sai na planilha e volta; o cartão não sai", async () => {
    const t = await exportar("contas-bancarias");
    expect(t.slice(1).map((l) => l[0]).sort()).toEqual(["Conta corrente", "Conta principal"]);
    const r = await importar("contas-bancarias", t, "previa");
    expect(r.json.analise.resumo).toMatchObject({ erros: 0, criar: 0 });
  });
});
