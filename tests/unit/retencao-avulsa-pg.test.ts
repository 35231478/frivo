/**
 * 17/12, item 5 — retenção na fonte da Nova receita avulsa, rota real, Prisma real, PostgreSQL real:
 *  - sem retenção, tudo como antes (a conta sai pelo valor, colunas novas vazias);
 *  - com retenção, a conta sai pelo líquido e guarda alíquotas, valor da nota e total retido;
 *  - parcelada: as parcelas dividem o líquido e só o lançamento guarda a retenção (o relatório não conta duas vezes);
 *  - a gaveta mostra valor da nota, cada retenção e o líquido (na parcela também, pelo lançamento);
 *  - o valor fica travado no Editar (o motivo aparece); a descrição muda normalmente;
 *  - recusas: valor que não confere com o líquido, retenção sem nada marcado, junto com a repetição;
 *  - multiempresa: a gaveta de outra empresa não abre.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/retencao-avulsa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ret_avulsa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const base = { clienteId: "c1", descricao: "Laudo técnico", dataCompetencia: "2026-12-10", dataVencimento: "2027-01-10", categoriaId: "cat1" };
const ret = (aliquotas: Record<string, number | null>, valorBruto = 1000) => ({ valorBruto, aliquotas });

describe.skipIf(!URL_PG)("Retenção na Nova receita avulsa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat1", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" } });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem retenção: igual a hoje (a conta sai pelo valor, colunas novas vazias)", async () => {
    const r = await chamar("contas-receber", "POST", { ...base, valor: 500 });
    expect(r.status).toBe(201);
    const c = await prisma.contaReceber.findUnique({ where: { id: r.json.id } });
    expect(Number(c.valor)).toBe(500);
    expect(c.valorBruto).toBeNull();
    expect(Number(c.valorRetencoes)).toBe(0);
    expect(c.retIrAliquota).toBeNull();
  });

  it("com retenção: a conta sai pelo líquido e guarda alíquotas, valor da nota e total retido; a gaveta mostra", async () => {
    // 1.000 com IR 1,5 + PIS 0,65 + COFINS 3 + CSLL 1 = 61,50 retidos → 938,50
    const r = await chamar("contas-receber", "POST", { ...base, valor: 938.5, retencao: ret({ ir: 1.5, pis: 0.65, cofins: 3, csll: 1, iss: null, inss: null }) });
    expect(r.status).toBe(201);
    const c = await prisma.contaReceber.findUnique({ where: { id: r.json.id } });
    expect(Number(c.valor)).toBe(938.5);
    expect(Number(c.valorBruto)).toBe(1000);
    expect(Number(c.valorRetencoes)).toBe(61.5);
    expect([c.retIrAliquota, c.retPisAliquota, c.retCofinsAliquota, c.retCsllAliquota].map(Number)).toEqual([1.5, 0.65, 3, 1]);
    expect(c.retIssAliquota).toBeNull();
    expect(c.retInssAliquota).toBeNull();

    const g = await chamar("contas-receber/[id]", "GET", undefined, { id: c.id });
    expect(g.status).toBe(200);
    expect(g.json.retencoes).toMatchObject({ bruto: 1000, total: 61.5, liquido: 938.5 });
    expect(g.json.retencoes.linhas.map((l: any) => [l.rotulo, l.valor])).toEqual([["IR", 15], ["PIS", 6.5], ["COFINS", 30], ["CSLL", 10]]);

    // O valor fica travado no Editar (com o motivo); a descrição muda normalmente
    expect(g.json.valorBruto).toBe(1000);
    const mudarValor = await chamar("contas-receber/[id]", "PUT", { valor: 900 }, { id: c.id });
    expect(mudarValor.status).toBe(409);
    expect(mudarValor.json.erro).toContain("retenção na fonte");
    const mudarDescricao = await chamar("contas-receber/[id]", "PUT", { descricao: "Laudo técnico (revisado)" }, { id: c.id });
    expect(mudarDescricao.status).toBe(200);
    expect(Number((await prisma.contaReceber.findUnique({ where: { id: c.id } })).valor)).toBe(938.5);

    // Outra empresa não abre a gaveta
    logar("e2");
    expect((await chamar("contas-receber/[id]", "GET", undefined, { id: c.id })).status).toBe(404);
    logar();
  });

  it("parcelada: as parcelas dividem o líquido; só o lançamento guarda a retenção; a parcela mostra a do lançamento", async () => {
    const r = await chamar("contas-receber", "POST", {
      ...base, valor: 950, retencao: ret({ iss: 5 }),
      parcelas: [{ vencimento: "2027-01-10", valor: 475 }, { vencimento: "2027-02-10", valor: 475 }],
    });
    expect(r.status).toBe(201);
    const lanc = await prisma.contaReceber.findUnique({ where: { id: r.json.id } });
    expect(lanc.status).toBe("PARCELADO");
    expect(Number(lanc.valorRetencoes)).toBe(50);
    const parcelas = await prisma.contaReceber.findMany({ where: { lancamentoId: lanc.id }, orderBy: { parcelaNumero: "asc" } });
    expect(parcelas.map((p: any) => Number(p.valor))).toEqual([475, 475]);
    expect(parcelas.every((p: any) => Number(p.valorRetencoes) === 0 && p.valorBruto == null && p.retIssAliquota == null)).toBe(true);
    const g = await chamar("contas-receber/[id]", "GET", undefined, { id: parcelas[0].id });
    expect(g.json.retencoes).toMatchObject({ bruto: 1000, total: 50, liquido: 950 });
  });

  it("recusa: valor que não confere com o líquido, nada marcado, alíquota fora da faixa e junto com a repetição", async () => {
    const naoConfere = await chamar("contas-receber", "POST", { ...base, valor: 1000, retencao: ret({ ir: 1.5 }) });
    expect(naoConfere.status).toBe(400);
    expect(JSON.stringify(naoConfere.json)).toContain("não confere");

    const nada = await chamar("contas-receber", "POST", { ...base, valor: 1000, retencao: ret({ ir: null, pis: null }) });
    expect(nada.status).toBe(400);
    expect(JSON.stringify(nada.json)).toContain("Marque ao menos uma retenção");

    const fora = await chamar("contas-receber", "POST", { ...base, valor: 1000, retencao: ret({ ir: 150 }) });
    expect(fora.status).toBe(400);
    expect(JSON.stringify(fora.json)).toContain("acima de 100%");

    const repetir = await chamar("contas-receber", "POST", {
      ...base, valor: 985, retencao: ret({ ir: 1.5 }),
      repeticao: { unidade: "MES", passo: 1, ocorrencias: 3, primeiroVencimento: "2027-01-10" },
    });
    expect(repetir.status).toBe(400);
    expect(JSON.stringify(repetir.json)).toContain("não se combinam");

    expect(await prisma.contaReceber.count({ where: { empresaId: "e1", descricao: base.descricao, valor: 1000 } })).toBe(0);
  });

  it("regime do cliente para a regra automática: Simples, Regime normal, Órgão público; só da empresa; exige Contas a receber", async () => {
    await prisma.cliente.createMany({ data: [
      { id: "cS", empresaId: "e1", nome: "Do Simples", cpfCnpj: "22.222.222/0001-22", optanteSimples: true },
      { id: "cO", empresaId: "e1", nome: "Prefeitura", cpfCnpj: "33.333.333/0001-33", orgaoPublico: true, optanteSimples: true },
      { id: "cB", empresaId: "e2", nome: "Da outra", cpfCnpj: "44.444.444/0001-44" },
    ] });
    const { GET } = await import("@/app/api/financeiro/retencoes/regime-cliente/route");
    const regime = async (q: string) => {
      const res = await GET(new NextRequest(`http://localhost/api/financeiro/retencoes/regime-cliente${q}`));
      return { status: res.status, json: await res.json() };
    };
    logar();
    expect(await regime("?clienteId=c1")).toEqual({ status: 200, json: { regime: "NORMAL" } });
    expect(await regime("?clienteId=cS")).toEqual({ status: 200, json: { regime: "SIMPLES" } });
    expect(await regime("?clienteId=cO")).toEqual({ status: 200, json: { regime: "ORGAO_PUBLICO" } });
    expect((await regime("?clienteId=cB")).status).toBe(404);
    expect((await regime("")).status).toBe(400);
    sessao.atual = { user: { ...sessao.atual.user, role: "OPERADOR", permissoes: montarPermissoes({ financeiro: ["visualizar"] }) } };
    expect((await regime("?clienteId=c1")).status).toBe(403);
    sessao.atual = null;
    expect((await regime("?clienteId=c1")).status).toBe(401);
    logar();
  });
});
