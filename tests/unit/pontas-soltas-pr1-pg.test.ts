/**
 * PONTAS SOLTAS DO ESCRITÓRIO (auditoria 05/12), PR 1, F1: editar uma conta a pagar recorrente com o alcance "esta e as
 * próximas" descartava tudo além de valor e vencimento (descrição, categoria, observação, boleto…). PostgreSQL real,
 * schema descartável, dados fictícios.
 *
 *  - valor e vencimento seguem mudando a regra e as futuras em aberto;
 *  - os demais campos valem para a conta editada (só para ela) e o status é recalculado;
 *  - o que é inválido (boleto, categoria de outra empresa) é recusado ANTES de mexer na regra: nada muda;
 *  - "só esta" segue como sempre.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/pontas-soltas-pr1-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pontas_pr1_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-16T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("F1: conta a pagar recorrente, 'esta e as próximas' com os demais campos", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Imobiliária Centro" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catAluguel", empresaId: "e1", nome: "Aluguel" },
      { id: "catOutra", empresaId: "e2", nome: "Da outra empresa" },
    ] });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.setSystemTime(AGORA);
    await prisma.contaPagar.deleteMany({});
    await prisma.contaPagarRecorrencia.deleteMany({});
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  const criarRegra = async () => {
    const r = await chamar("contas-pagar/recorrencias", "POST", {}, {
      descricao: "Aluguel do galpão", fornecedorId: "f1", categoriaId: null, centroCustoId: null,
      passoMeses: 1, diaVencimento: 10, ajusteDiaNaoUtil: "MANTER", valor: 2500, valorEstimado: false,
      inicioAno: 2026, inicioMes: 11, ocorrencias: 4, // nov/2026 a fev/2027 (sempre com fim, P4)
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const contas = async (recorrenciaId: string) =>
    prisma.contaPagar.findMany({ where: { recorrenciaId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });

  it("descrição, categoria e observação gravam na conta editada; valor e vencimento seguem para as próximas", async () => {
    const regra = await criarRegra();
    const dez = (await contas(regra)).find((c: any) => c.refMes === 12);
    const r = await chamar("contas-pagar/[id]", "PUT", { id: dez.id }, {
      escopo: "ESTA_E_PROXIMAS", valorTotal: 3000, dataVencimento: "2026-12-15",
      descricao: "Aluguel do galpão (reajuste)", categoriaId: "catAluguel", observacao: "Reajuste anual pelo IGP-M",
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.alcancadas).toBe(3);
    const depois = await contas(regra);
    const d = depois.find((c: any) => c.refMes === 12);
    expect([d.descricao, d.categoriaId, d.observacao, Number(d.valorTotal), Number(d.saldoRestante), d.status, d.dataVencimento.toISOString().slice(0, 10)])
      .toEqual(["Aluguel do galpão (reajuste)", "catAluguel", "Reajuste anual pelo IGP-M", 3000, 3000, "PENDENTE", "2026-12-15"]);
    // as próximas: valor e dia novos; a descrição e a categoria delas ficam como estavam
    const jan = depois.find((c: any) => c.refMes === 1);
    expect([Number(jan.valorTotal), jan.dataVencimento.toISOString().slice(0, 10), jan.categoriaId]).toEqual([3000, "2027-01-15", null]);
    expect(jan.descricao).not.toContain("reajuste");
    // o passado não muda
    const nov = depois.find((c: any) => c.refMes === 11);
    expect([Number(nov.valorTotal), nov.descricao]).toEqual([2500, dez.descricao.replace("dez/2026", "nov/2026")]);
    const regraDepois = await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra } });
    expect([Number(regraDepois.valor), regraDepois.diaVencimento]).toEqual([3000, 15]);
  });

  it("o dia novo nas próximas segue o 'fim de semana' da série (POSTERGAR)", async () => {
    const r0 = await chamar("contas-pagar/recorrencias", "POST", {}, {
      descricao: "Aluguel do galpão", fornecedorId: "f1", categoriaId: null, centroCustoId: null,
      passoMeses: 1, diaVencimento: 10, ajusteDiaNaoUtil: "POSTERGAR", valor: 2500, valorEstimado: false,
      inicioAno: 2026, inicioMes: 11, ocorrencias: 4,
    });
    expect(r0.status, JSON.stringify(r0.json)).toBe(201);
    const regra = r0.json.id as string;
    const dez = (await contas(regra)).find((c: any) => c.refMes === 12);
    // 13/12/2026 é domingo: a data digitada fica; 13/01/2027 é quarta; 13/02/2027 é sábado → segunda, 15/02
    const r = await chamar("contas-pagar/[id]", "PUT", { id: dez.id }, { escopo: "ESTA_E_PROXIMAS", dataVencimento: "2026-12-13" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const datas = (await contas(regra)).filter((c: any) => c.refMes !== 11).map((c: any) => c.dataVencimento.toISOString().slice(0, 10));
    expect(datas).toEqual(["2026-12-13", "2027-01-13", "2027-02-15"]);
    const regraDepois = await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra } });
    expect([regraDepois.diaVencimento, regraDepois.ajusteDiaNaoUtil]).toEqual([13, "POSTERGAR"]);
  });

  it("categoria de outra empresa é recusada antes de mexer na regra: nada muda", async () => {
    const regra = await criarRegra();
    const antes = await contas(regra);
    const regraAntes = await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra } });
    const dez = antes.find((c: any) => c.refMes === 12);
    const r = await chamar("contas-pagar/[id]", "PUT", { id: dez.id }, { escopo: "ESTA_E_PROXIMAS", valorTotal: 9999, categoriaId: "catOutra" });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await contas(regra)).toEqual(antes);
    expect(await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra } })).toEqual(regraAntes);
  });

  it("boleto com dígito errado é recusado antes de mexer na regra: nada muda", async () => {
    const regra = await criarRegra();
    const antes = await contas(regra);
    const dez = antes.find((c: any) => c.refMes === 12);
    const r = await chamar("contas-pagar/[id]", "PUT", { id: dez.id }, { escopo: "ESTA_E_PROXIMAS", valorTotal: 9999, boleto: "123" });
    expect(r.status).toBe(400);
    expect(await contas(regra)).toEqual(antes);
  });

  it("'só esta' segue como sempre: valor e descrição só nela", async () => {
    const regra = await criarRegra();
    const dez = (await contas(regra)).find((c: any) => c.refMes === 12);
    const r = await chamar("contas-pagar/[id]", "PUT", { id: dez.id }, { escopo: "ESTA", valorTotal: 2700, descricao: "Aluguel de dezembro" });
    expect(r.status).toBe(200);
    const depois = await contas(regra);
    expect(depois.map((c: any) => Number(c.valorTotal))).toEqual([2500, 2700, 2500, 2500]);
    expect(depois.find((c: any) => c.refMes === 12).descricao).toBe("Aluguel de dezembro");
  });
});
