/**
 * VF-29 (varredura do financeiro): a busca das listas do receber, do pagar e das medições tratava "%" e "_" como
 * curinga do LIKE (o Prisma não escapa). Buscar "%" trazia todas as contas; "50%" achava "500". Agora o texto é
 * procurado como está: "%" acha só o que tem "%".
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/varredura-busca-curinga-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { literalNaBusca, whereContasPagar, whereContasReceber, whereMedicoes } from "@/lib/listas/filtros";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_busca_curinga_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

describe("literalNaBusca", () => {
  it("põe a barra antes de %, _ e da própria barra; o resto fica igual", () => {
    expect(literalNaBusca("50%")).toBe("50\\%");
    expect(literalNaBusca("CR_1")).toBe("CR\\_1");
    expect(literalNaBusca("a\\b")).toBe("a\\\\b");
    expect(literalNaBusca("Manutenção 1.500,00")).toBe("Manutenção 1.500,00");
  });
});

describe.skipIf(!URL_PG)("VF-29: a busca acha o texto como está (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    const descricoes = ["Desconto 50% filtros", "Desconto 500 filtros", "Peça CR_1", "Peça CRX1"];
    await prisma.contaReceber.createMany({ data: descricoes.map((descricao, i) => ({
      id: `cr${i}`, empresaId: "e1", clienteId: "c1", numero: `CR-${i}`, descricao, valor: 100, status: "A_RECEBER",
    })) });
    await prisma.contaPagar.createMany({ data: descricoes.map((descricao, i) => ({
      id: `cp${i}`, empresaId: "e1", numero: `CP-${i}`, fornecedor: "Clima Peças", descricao, valorTotal: 100, valorPago: 0, saldoRestante: 100, status: "PENDENTE",
    })) });
    await prisma.medicao.createMany({ data: descricoes.map((descricao, i) => ({
      id: `m${i}`, empresaId: "e1", clienteId: "c1", numero: `MED-${i}`, descricao, tipo: "FATURA_UNICA", tokenPublico: `tok-${i}`,
    })) });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const achados = async (modelo: string, where: object) =>
    (await prisma[modelo].findMany({ where, select: { descricao: true }, orderBy: { descricao: "asc" } })).map((c: any) => c.descricao);

  it("receber: \"%\" e \"50%\" acham só a conta com %, e \"CR_1\" só a do sublinhado", async () => {
    expect(await achados("contaReceber", whereContasReceber("e1", { q: "%" }))).toEqual(["Desconto 50% filtros"]);
    expect(await achados("contaReceber", whereContasReceber("e1", { q: "50%" }))).toEqual(["Desconto 50% filtros"]);
    expect(await achados("contaReceber", whereContasReceber("e1", { q: "CR_1" }))).toEqual(["Peça CR_1"]);
    expect(await achados("contaReceber", whereContasReceber("e1", { q: "desconto" }))).toHaveLength(2);
  });

  it("pagar: a mesma coisa na busca por fornecedor, descrição ou número", async () => {
    expect(await achados("contaPagar", whereContasPagar("e1", { fornecedor: "%" }))).toEqual(["Desconto 50% filtros"]);
    expect(await achados("contaPagar", whereContasPagar("e1", { fornecedor: "50%" }))).toEqual(["Desconto 50% filtros"]);
    expect(await achados("contaPagar", whereContasPagar("e1", { fornecedor: "CR_1" }))).toEqual(["Peça CR_1"]);
    expect(await achados("contaPagar", whereContasPagar("e1", { fornecedor: "clima" }))).toHaveLength(4);
  });

  it("medições: a mesma coisa", async () => {
    expect(await achados("medicao", whereMedicoes("e1", { busca: "%" }))).toEqual(["Desconto 50% filtros"]);
    expect(await achados("medicao", whereMedicoes("e1", { busca: "50%" }))).toEqual(["Desconto 50% filtros"]);
    expect(await achados("medicao", whereMedicoes("e1", { busca: "CR_1" }))).toEqual(["Peça CR_1"]);
  });
});
