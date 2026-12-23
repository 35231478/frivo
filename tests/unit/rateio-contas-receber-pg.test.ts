/**
 * Rateio da conta a receber (Contas a receber, PR 3; docs/contas-receber/proposta.md, 1.6) com o Prisma real num
 * PostgreSQL real (schema descartável via `prisma db push`), pelas rotas de verdade:
 *  - criar com rateio: as linhas (e os centros) gravadas, e a conta guarda a categoria e o centro da maior linha;
 *  - recusa: soma que não fecha, categoria repetida, uma linha só, categoria de despesa, categoria ou centro de outra
 *    empresa (400 no campo "rateio"; nada é gravado);
 *  - parcelado: cada parcela recebe o rateio na proporção do valor dela, com os centavos na primeira linha; o Parcelar
 *    da lista faz o mesmo; reajustar as parcelas leva o rateio junto;
 *  - editar: a lista troca as linhas, null tira o rateio, o valor novo redistribui; trocar só a categoria de uma conta
 *    com rateio recusa;
 *  - o filtro por categoria e por centro acha a conta por uma linha que não é a maior;
 *  - a gaveta mostra o rateio; a categoria usada só no rateio fica inativa em vez de sumir.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/rateio-contas-receber-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rateio_cr_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: "lista" | "item" | "parcelar", metodo: string, corpo?: unknown, id?: string) {
  const mod = rota === "lista" ? await import("@/app/api/contas-receber/route")
    : rota === "item" ? await import("@/app/api/contas-receber/[id]/route")
      : await import("@/app/api/contas-receber/[id]/parcelar/route");
  const req = new NextRequest("http://localhost/api/contas-receber", {
    method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const res = await (mod as any)[metodo](req, id ? { params: Promise.resolve({ id }) } : undefined);
  return { status: res.status as number, json: await res.json() };
}

const L = (categoriaId: string, valor: number, centros: [string, number][] = []) => ({
  categoriaId, valor, centros: centros.map(([centroCustoId, v]) => ({ centroCustoId, valor: v })),
});
const BASE = { clienteId: "c1", descricao: "Manutenção e peças", dataVencimento: "2027-06-10" };

describe.skipIf(!URL_PG)("Rateio das contas a receber (PostgreSQL real)", () => {
  let prisma: any;
  const linhas = async (contaId: string) => (await prisma.contaReceberRateio.findMany({
    where: { contaReceberId: contaId }, orderBy: { ordem: "asc" }, include: { centros: { orderBy: { id: "asc" } } },
  })).map((r: any) => ({
    categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), ordem: r.ordem,
    centros: r.centros.map((c: any) => ({ centroCustoId: c.centroCustoId, valor: Number(c.valor), percentual: Number(c.percentual), empresaId: c.empresaId })),
  }));
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "serv", empresaId: "e1", nome: "Serviços avulsos", tipo: "RECEITA" },
      { id: "pecas", empresaId: "e1", nome: "Venda de peças", tipo: "RECEITA" },
      { id: "locacao", empresaId: "e1", nome: "Locação de equipamentos", tipo: "RECEITA" },
      { id: "aluguel", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
      { id: "daOutra", empresaId: "e2", nome: "Da outra", tipo: "RECEITA" },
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

  let cr1 = "";

  it("criar com rateio: grava as linhas e os centros; a conta guarda a categoria e o centro da maior linha", async () => {
    const r = await chamar("lista", "POST", {
      ...BASE, valor: 1850, categoriaId: "locacao", centroCustoId: "obras",
      rateio: [L("pecas", 650), L("serv", 1200, [["manut", 800], ["obras", 400]])],
    });
    expect(r.status).toBe(201);
    cr1 = r.json.id;
    // O corpo não vale com rateio: categoria e centro da maior linha (Serviços avulsos; o maior centro dela, Manutenção)
    expect(await conta(cr1)).toMatchObject({ categoriaId: "serv", categoria: "Serviços avulsos", centroCustoId: "manut" });
    expect(await linhas(cr1)).toEqual([
      { categoriaId: "pecas", valor: 650, percentual: 35.1351, ordem: 0, centros: [] },
      { categoriaId: "serv", valor: 1200, percentual: 64.8649, ordem: 1, centros: [
        { centroCustoId: "manut", valor: 800, percentual: 66.6667, empresaId: "e1" },
        { centroCustoId: "obras", valor: 400, percentual: 33.3333, empresaId: "e1" },
      ] },
    ]);
    expect(await prisma.contaReceberRateio.count({ where: { contaReceberId: cr1, empresaId: "e1" } })).toBe(2);
  });

  it("sem rateio, nada muda: a conta usa a categoria e o centro do corpo e não ganha linhas", async () => {
    const r = await chamar("lista", "POST", { ...BASE, valor: 10, categoriaId: "locacao", centroCustoId: "obras" });
    expect(r.status).toBe(201);
    expect(await conta(r.json.id)).toMatchObject({ categoriaId: "locacao", centroCustoId: "obras" });
    expect(await prisma.contaReceberRateio.count({ where: { contaReceberId: r.json.id } })).toBe(0);
  });

  it("recusa (400 no campo rateio, nada gravado): soma, repetida, uma linha, despesa, outra empresa", async () => {
    const antes = await prisma.contaReceber.count();
    const tentar = (rateio: unknown, valor = 100) => chamar("lista", "POST", { ...BASE, valor, rateio });
    const soma = await tentar([L("serv", 60), L("pecas", 39.99)]);
    expect(soma.status).toBe(400);
    expect(soma.json.campos.rateio).toMatch(/O rateio soma R\$\s?99,99: tem que ser igual ao valor da conta \(R\$\s?100,00\)/);
    expect((await tentar([L("serv", 60), L("serv", 40)])).json.campos.rateio).toMatch(/já está no rateio/);
    expect((await tentar([L("serv", 100)])).json.campos.rateio).toMatch(/pelo menos 2 categorias/);
    expect((await tentar([L("serv", 60), L("pecas", 40, [["manut", 30]])])).json.campos.rateio).toMatch(/centros de custo da linha 2 somam/);
    const despesa = await tentar([L("serv", 60), L("aluguel", 40)]);
    expect(despesa.status).toBe(400);
    expect(despesa.json.campos.rateio).toMatch(/^Rateio, linha 2: .*despesa/i);
    const outra = await tentar([L("serv", 60), L("daOutra", 40)]);
    expect(outra).toMatchObject({ status: 400, json: { campos: { rateio: "Rateio, linha 2: Categoria financeira: opção inválida. Escolha de novo." } } });
    const centro = await tentar([L("serv", 60, [["centroOutra", 60]]), L("pecas", 40)]);
    expect(centro).toMatchObject({ status: 400, json: { campos: { rateio: "Rateio, linha 1: Centro de custo: opção inválida. Escolha de novo." } } });
    expect(await prisma.contaReceber.count()).toBe(antes);
  });

  it("parcelado: cada parcela recebe o rateio na proporção do valor dela, e as parcelas somadas fecham com o rateio (VF-25)", async () => {
    const r = await chamar("lista", "POST", {
      ...BASE, valor: 1000,
      rateio: [L("serv", 600, [["manut", 300], ["obras", 300]]), L("pecas", 400)],
      parcelas: [{ vencimento: "2027-06-10", valor: 333.34 }, { vencimento: "2027-07-10", valor: 333.33 }, { vencimento: "2027-08-10", valor: 333.33 }],
    });
    expect(r.status).toBe(201);
    const ps = await prisma.contaReceber.findMany({ where: { lancamentoId: r.json.id }, orderBy: { parcelaNumero: "asc" } });
    expect(ps.map((p: any) => Number(p.valor))).toEqual([333.34, 333.33, 333.33]);
    const l1 = await linhas(ps[0].id);
    expect(l1.map((l: any) => [l.categoriaId, l.valor])).toEqual([["serv", 200], ["pecas", 133.34]]);
    expect(l1[0].centros.map((c: any) => c.valor)).toEqual([100, 100]);
    const l2 = await linhas(ps[1].id);
    expect(l2.map((l: any) => [l.categoriaId, l.valor])).toEqual([["serv", 200], ["pecas", 133.33]]);
    expect(l2[0].centros.map((c: any) => c.valor)).toEqual([100, 100]);
    const somas = await Promise.all(ps.map((p: any) => linhas(p.id)));
    expect([0, 1].map((i) => Math.round(somas.reduce((t: number, ls: any[]) => t + ls[i].valor * 100, 0)))).toEqual([60000, 40000]);
    for (const p of ps) expect(p).toMatchObject({ categoriaId: "serv", categoria: "Serviços avulsos", centroCustoId: "manut" });
    // O lançamento guarda o rateio do total
    expect((await linhas(r.json.id)).map((l: any) => l.valor)).toEqual([600, 400]);

    // Reajuste do total (retenções, valor da medição): o rateio de cada parcela vai junto
    const { reajustarParcelas } = await import("@/lib/financeiro/parcelas-server");
    const motivo = await prisma.$transaction((tx: any) => reajustarParcelas(tx, { empresaId: "e1", lancamentoId: r.json.id, novoTotal: 500, motivo: "Teste" }));
    expect(motivo).toBeNull();
    const depois = await prisma.contaReceber.findMany({ where: { lancamentoId: r.json.id }, orderBy: { parcelaNumero: "asc" } });
    expect(depois.map((p: any) => Number(p.valor))).toEqual([166.68, 166.66, 166.66]);
    // A parcela 1 (200,00 + 133,34) vai para 166,68 a partir das linhas DELA, com os centavos na primeira
    expect((await linhas(depois[0].id)).map((l: any) => l.valor)).toEqual([100.01, 66.67]);
    expect((await linhas(depois[1].id)).map((l: any) => l.valor)).toEqual([100, 66.66]);
    expect((await linhas(r.json.id)).map((l: any) => l.valor)).toEqual([300, 200]);
  });

  it("o Parcelar da lista leva o rateio da conta para as parcelas; parcela pequena demais recusa", async () => {
    const c = await chamar("lista", "POST", { ...BASE, valor: 100, rateio: [L("serv", 70), L("pecas", 30)] });
    const r = await chamar("parcelar", "POST", { parcelas: [{ vencimento: "2027-06-10", valor: 50 }, { vencimento: "2027-07-10", valor: 50 }] }, c.json.id);
    expect(r.status).toBe(201);
    for (const p of r.json.parcelas) expect((await linhas(p.id)).map((l: any) => [l.categoriaId, l.valor])).toEqual([["serv", 35], ["pecas", 15]]);

    const pequena = await chamar("lista", "POST", { ...BASE, valor: 10, rateio: [L("serv", 9.99), L("pecas", 0.01)] });
    const recusa = await chamar("parcelar", "POST", { parcelas: [{ vencimento: "2027-06-10", valor: 9.99 }, { vencimento: "2027-07-10", valor: 0.01 }] }, pequena.json.id);
    expect(recusa.status).toBe(400);
    // 9,99 / 0,01 em 9,99 + 0,01: a parcela de 0,01 não tem centavo para a segunda linha
    expect(recusa.json.erro).toMatch(/parcela 2 é pequena demais para o rateio: A linha 2 do rateio precisa ter valor maior que zero/);
    expect(await conta(pequena.json.id)).toMatchObject({ status: "A_RECEBER" });
  });

  it("editar: a lista troca as linhas; o valor novo redistribui; null tira o rateio", async () => {
    // Troca as linhas: a maior agora é Locação
    const troca = await chamar("item", "PUT", { rateio: [L("serv", 600), L("locacao", 1250, [["obras", 1250]])] }, cr1);
    expect(troca.status).toBe(200);
    expect(await conta(cr1)).toMatchObject({ categoriaId: "locacao", categoria: "Locação de equipamentos", centroCustoId: "obras" });
    expect((await linhas(cr1)).map((l: any) => [l.categoriaId, l.valor, l.percentual])).toEqual([["serv", 600, 32.4324], ["locacao", 1250, 67.5676]]);
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: cr1, tipo: "EDITADA" }, orderBy: { criadoEm: "desc" } });
    expect(ev.detalhe).toMatch(/Rateio alterado/);

    // Valor novo sem rateio no corpo: as linhas vão junto, na proporção
    expect((await chamar("item", "PUT", { valor: 925 }, cr1)).status).toBe(200);
    expect((await linhas(cr1)).map((l: any) => l.valor)).toEqual([300, 625]);
    expect((await linhas(cr1))[1].centros.map((c: any) => c.valor)).toEqual([625]);

    // Trocar só a categoria de uma conta com rateio: recusa (mude nas linhas)
    const so = await chamar("item", "PUT", { categoriaId: "pecas" }, cr1);
    expect(so.status).toBe(409);
    expect(so.json.campos.rateio).toMatch(/mude a categoria e o centro de custo nas linhas do rateio/);

    // Rateio que não fecha com o valor novo: recusa
    const naoFecha = await chamar("item", "PUT", { valor: 1000, rateio: [L("serv", 600), L("pecas", 300)] }, cr1);
    expect(naoFecha.status).toBe(400);
    expect(naoFecha.json.campos.rateio).toMatch(/soma/);

    // null tira o rateio; a categoria e o centro do corpo voltam a valer
    const tira = await chamar("item", "PUT", { rateio: null, categoriaId: "pecas", centroCustoId: null }, cr1);
    expect(tira.status).toBe(200);
    expect(await linhas(cr1)).toEqual([]);
    expect(await prisma.contaReceberRateioCentro.count({ where: { rateio: { contaReceberId: cr1 } } })).toBe(0);
    expect(await conta(cr1)).toMatchObject({ categoriaId: "pecas", categoria: "Venda de peças", centroCustoId: null });
    const ev2 = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: cr1, tipo: "EDITADA" }, orderBy: { criadoEm: "desc" } });
    expect(ev2.detalhe).toMatch(/Rateio: 2 categorias → sem rateio/);
  });

  it("o filtro por categoria e por centro acha a conta por uma linha que não é a maior", async () => {
    const { whereContasReceber } = await import("@/lib/listas/filtros");
    const c = await chamar("lista", "POST", { ...BASE, valor: 300, rateio: [L("serv", 200, [["manut", 200]]), L("locacao", 100, [["obras", 100]])] });
    expect(await conta(c.json.id)).toMatchObject({ categoriaId: "serv", centroCustoId: "manut" });
    const ids = async (sp: Record<string, string>) => (await prisma.contaReceber.findMany({ where: whereContasReceber("e1", sp), select: { id: true } })).map((x: any) => x.id);
    expect(await ids({ categoria: "locacao" })).toContain(c.json.id);
    expect(await ids({ categoria: "serv" })).toContain(c.json.id);
    expect(await ids({ centro: "obras" })).toContain(c.json.id);
    expect(await ids({ categoria: "pecas" })).not.toContain(c.json.id);
    // Sem rateio, o filtro de sempre: a conta da categoria dela
    const simples = await chamar("lista", "POST", { ...BASE, valor: 5, categoriaId: "pecas", centroCustoId: "obras" });
    expect(await ids({ categoria: "pecas" })).toContain(simples.json.id);
    expect(await ids({ centro: "obras" })).toContain(simples.json.id);
    expect(await ids({ centro: "manut" })).not.toContain(simples.json.id);

    // A gaveta mostra o rateio inteiro, com os nomes
    const { detalhesDaConta } = await import("@/lib/financeiro/conta-receber-server");
    const d = await detalhesDaConta("e1", c.json.id);
    expect(d!.rateio.map((l: any) => [l.categoriaNome, l.valor, l.centros.map((x: any) => x.nome)])).toEqual([
      ["Serviços avulsos", 200, ["Manutenção"]], ["Locação de equipamentos", 100, ["Obras"]],
    ]);
    // Outra empresa não vê
    expect(await detalhesDaConta("e2", c.json.id)).toBeNull();
  });

  it("a categoria usada só numa linha do rateio está em uso: excluir inativa (não quebra a chave)", async () => {
    const { excluirCategoria, usoDasCategorias } = await import("@/lib/financeiro/plano-categorias-server");
    // "locacao" só aparece como linha menor (a conta do teste do filtro); nenhuma conta a tem como categoria
    await prisma.contaReceber.updateMany({ where: { categoriaId: "locacao" }, data: { categoriaId: "serv" } });
    expect((await usoDasCategorias("e1", ["locacao"])).get("locacao")?.contasReceber).toBeGreaterThan(0);
    expect(await excluirCategoria("e1", "locacao")).toBe("inativada");
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: "locacao" } })).toMatchObject({ ativo: false });
  });
});
