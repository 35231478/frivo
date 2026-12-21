/**
 * Rateio da conta a pagar (Contas a pagar, P3; docs/contas-pagar/p3-rateio.md) com o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`), pelas rotas de verdade:
 *  - criar com rateio: as linhas (e os centros) gravadas, e a conta guarda a categoria e o centro da maior linha;
 *  - recusa: soma que não fecha, uma linha só, categoria de receita, categoria ou centro de outra empresa (400 no campo
 *    "rateio"; nada é gravado);
 *  - parcelado: cada parcela (uma conta a pagar inteira) recebe o rateio na proporção do valor dela;
 *  - editar: a lista troca as linhas, null tira o rateio, o valor novo redistribui; trocar só a categoria de uma conta
 *    com rateio recusa;
 *  - o filtro por categoria e por centro acha a conta por uma linha que não é a maior;
 *  - a despesa de veículo rateada acompanha o valor novo do documento;
 *  - a categoria usada só no rateio conta como uso.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/rateio-contas-pagar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rateio_cp_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: "lista" | "item", metodo: string, corpo?: unknown, id?: string) {
  const mod = rota === "lista" ? await import("@/app/api/contas-pagar/route") : await import("@/app/api/contas-pagar/[id]/route");
  const req = new NextRequest("http://localhost/api/contas-pagar", {
    method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const res = await (mod as any)[metodo](req, id ? { params: Promise.resolve({ id }) } : undefined);
  return { status: res.status as number, json: await res.json() };
}

const L = (categoriaId: string, valor: number, centros: [string, number][] = []) => ({
  categoriaId, valor, centros: centros.map(([centroCustoId, v]) => ({ centroCustoId, valor: v })),
});
const BASE = { fornecedorId: "f1", descricao: "Material e frete", dataVencimento: "2027-06-10", contaBancariaId: null };

describe.skipIf(!URL_PG)("Rateio das contas a pagar (PostgreSQL real)", () => {
  let prisma: any;
  const linhas = async (contaId: string) => (await prisma.contaPagarRateio.findMany({
    where: { contaPagarId: contaId }, orderBy: { ordem: "asc" }, include: { centros: { orderBy: { id: "asc" } } },
  })).map((r: any) => ({
    categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), ordem: r.ordem,
    centros: r.centros.map((c: any) => ({ centroCustoId: c.centroCustoId, valor: Number(c.valor), percentual: Number(c.percentual), empresaId: c.empresaId })),
  }));
  const conta = (id: string) => prisma.contaPagar.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Fictícia" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "material", empresaId: "e1", nome: "Material de instalação", tipo: "DESPESA" },
      { id: "frete", empresaId: "e1", nome: "Fretes pagos", tipo: "DESPESA" },
      { id: "ferramentas", empresaId: "e1", nome: "Ferramentas", tipo: "DESPESA" },
      { id: "receita", empresaId: "e1", nome: "Serviços avulsos", tipo: "RECEITA" },
      { id: "daOutra", empresaId: "e2", nome: "Da outra", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "manut", empresaId: "e1", nome: "Manutenção" },
      { id: "obras", empresaId: "e1", nome: "Obras" },
      { id: "centroOutra", empresaId: "e2", nome: "Da outra" },
    ] });
    logar();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let cp1 = "";

  it("criar com rateio: grava as linhas e os centros; a conta guarda a categoria e o centro da maior linha", async () => {
    const r = await chamar("lista", "POST", {
      ...BASE, valorTotal: 1850, categoriaId: "ferramentas", centroCustoId: "obras",
      rateio: [L("frete", 650), L("material", 1200, [["manut", 800], ["obras", 400]])],
    });
    expect(r.status).toBe(201);
    cp1 = r.json.id;
    expect(await conta(cp1)).toMatchObject({ categoriaId: "material", centroCustoId: "manut" });
    expect(await linhas(cp1)).toEqual([
      { categoriaId: "frete", valor: 650, percentual: 35.1351, ordem: 0, centros: [] },
      { categoriaId: "material", valor: 1200, percentual: 64.8649, ordem: 1, centros: [
        { centroCustoId: "manut", valor: 800, percentual: 66.6667, empresaId: "e1" },
        { centroCustoId: "obras", valor: 400, percentual: 33.3333, empresaId: "e1" },
      ] },
    ]);
  });

  it("recusa (400 no rateio, nada gravado): soma errada, uma linha só, categoria de receita, categoria ou centro de outra empresa", async () => {
    const antes = await prisma.contaPagar.count();
    const casos = [
      [L("frete", 600), L("material", 1200)],
      [L("frete", 1850)],
      [L("frete", 650), L("receita", 1200)],
      [L("frete", 650), L("daOutra", 1200)],
      [L("frete", 650), L("material", 1200, [["centroOutra", 1200]])],
    ];
    for (const rateio of casos) {
      const r = await chamar("lista", "POST", { ...BASE, valorTotal: 1850, rateio });
      expect(r.status).toBe(400);
      expect(r.json.campos?.rateio ?? r.json.erro).toBeTruthy();
    }
    expect(await prisma.contaPagar.count()).toBe(antes);
    expect(await prisma.contaPagarRateio.count({ where: { contaPagarId: { not: cp1 } } })).toBe(0);
  });

  it("parcelado: cada parcela leva o rateio na proporção do valor dela, fechando em centavos", async () => {
    const r = await chamar("lista", "POST", {
      ...BASE, valorTotal: 1000, rateio: [L("material", 700), L("frete", 300)],
      parcelas: [{ vencimento: "2027-06-10", valor: 333.34 }, { vencimento: "2027-07-10", valor: 333.33 }, { vencimento: "2027-08-10", valor: 333.33 }],
    });
    expect(r.status).toBe(201);
    expect(r.json.parcelas).toHaveLength(3);
    for (const p of r.json.parcelas) {
      const c = await conta(p.id);
      const ls = await linhas(p.id);
      expect(ls.map((l: any) => l.categoriaId)).toEqual(["material", "frete"]);
      expect(Math.round(ls.reduce((s: number, l: any) => s + l.valor * 100, 0))).toBe(Math.round(Number(c.valorTotal) * 100));
      expect(c.categoriaId).toBe("material");
    }
    expect((await linhas(r.json.parcelas[0].id)).map((l: any) => l.valor)).toEqual([233.34, 100]);
    // VF-25: a sobra vai para a linha mais atrás da proporção, e as parcelas somam o rateio do lançamento (700 / 300)
    expect((await linhas(r.json.parcelas[1].id)).map((l: any) => l.valor)).toEqual([233.33, 100]);
    expect((await linhas(r.json.parcelas[2].id)).map((l: any) => l.valor)).toEqual([233.33, 100]);
  });

  it("editar: o valor novo redistribui; trocar só a categoria recusa; a lista troca as linhas; null tira o rateio", async () => {
    let r = await chamar("item", "PUT", { valorTotal: 3700 }, cp1);
    expect(r.status).toBe(200);
    expect((await linhas(cp1)).map((l: any) => [l.categoriaId, l.valor, l.centros.map((c: any) => c.valor)])).toEqual([["frete", 1300, []], ["material", 2400, [1600, 800]]]);

    r = await chamar("item", "PUT", { categoriaId: "ferramentas" }, cp1);
    expect(r.status).toBe(409);
    expect((await conta(cp1)).categoriaId).toBe("material");

    r = await chamar("item", "PUT", { rateio: [L("ferramentas", 2000), L("frete", 1700)] }, cp1);
    expect(r.status).toBe(200);
    expect((await linhas(cp1)).map((l: any) => l.categoriaId)).toEqual(["ferramentas", "frete"]);
    expect((await conta(cp1)).categoriaId).toBe("ferramentas");

    r = await chamar("item", "PUT", { rateio: null, categoriaId: "frete", centroCustoId: "obras" }, cp1);
    expect(r.status).toBe(200);
    expect(await linhas(cp1)).toEqual([]);
    expect(await conta(cp1)).toMatchObject({ categoriaId: "frete", centroCustoId: "obras" });
  });

  it("o filtro por categoria e por centro acha a conta por uma linha que não é a maior; a categoria só do rateio está em uso", async () => {
    const { whereContasPagar } = await import("@/lib/listas/filtros");
    const r = await chamar("lista", "POST", { ...BASE, descricao: "Filtro", valorTotal: 500, rateio: [L("material", 400), L("ferramentas", 100, [["obras", 100]])] });
    expect(r.status).toBe(201);
    const ids = async (sp: Record<string, string>) => (await prisma.contaPagar.findMany({ where: whereContasPagar("e1", sp), select: { id: true } })).map((c: any) => c.id);
    expect(await ids({ categoria: "ferramentas" })).toContain(r.json.id);
    expect(await ids({ centro: "obras" })).toContain(r.json.id);
    expect(await ids({ categoria: "ferramentas", fornecedor: "Filtro" })).toEqual([r.json.id]);

    const { usoDasCategorias } = await import("@/lib/financeiro/plano-categorias-server");
    const uso = await usoDasCategorias("e1", ["ferramentas"]);
    expect(uso.get("ferramentas")?.contasPagar).toBeGreaterThanOrEqual(1);
  });

  it("despesa de veículo rateada: o valor novo do documento leva o rateio junto", async () => {
    const { sincronizarDespesasDoVeiculo } = await import("@/lib/veiculos/despesas-server");
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada", documentos: { create: [{ id: "d1", tipo: "IPVA", nome: "IPVA", valor: 1000, dataVencimento: new Date("2027-01-20") }] } } });
    await sincronizarDespesasDoVeiculo("v1", "e1");
    const contaId = (await prisma.veiculoDocumento.findUnique({ where: { id: "d1" } })).contaPagarId;
    expect((await chamar("item", "PUT", { rateio: [L("material", 600), L("frete", 400)] }, contaId)).status).toBe(200);
    await prisma.veiculoDocumento.update({ where: { id: "d1" }, data: { valor: 1500 } });
    await sincronizarDespesasDoVeiculo("v1", "e1");
    expect((await linhas(contaId)).map((l: any) => l.valor)).toEqual([900, 600]);
  });
});
