/**
 * F8-2, valor exato no banco (lib/valores-exatos): toda consulta por valor acha o valor, num PostgreSQL real, pelo cliente
 * do sistema (também dentro da transação e pela relação). E o que não pode mudar: Json, número inteiro, campo que não é Decimal.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { comValoresExatos } from "@/lib/valores-exatos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_valores_exatos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Valores que o Prisma manda errado quando recebe number */
const VALORES = [0.07, 8.05, 64.01, 91.35, 512.07, 8192.03, 9999.99];

describe("comValoresExatos", () => {
  it("troca só os campos Decimal, dentro de AND/OR, filtros e relações", () => {
    const r: any = comValoresExatos("ContaPagar", { where: { AND: [{ OR: [{ valorTotal: 91.35 }, { valorTotal: { in: [8.05, 10], gte: 0.07 } }] }], lancamento: { is: { saldoRestante: { lt: 64.01 } } } } });
    const ou = r.where.AND[0].OR;
    expect(ou[0].valorTotal).toBeInstanceOf(Prisma.Decimal);
    expect(ou[0].valorTotal.toString()).toBe("91.35");
    expect(ou[1].valorTotal.in.map(String)).toEqual(["8.05", "10"]);
    expect(String(ou[1].valorTotal.gte)).toBe("0.07");
    expect(String(r.where.lancamento.is.saldoRestante.lt)).toBe("64.01");
  });
  it("Json, data, inteiro e campo de outro tipo ficam como estão; sem nada a trocar, o mesmo objeto", () => {
    const doc = { data: { leitura: { valor: 91.35 }, criadoEm: new Date() } };
    expect(comValoresExatos("DocumentoImportado", doc)).toBe(doc);
    const args = { where: { valorTotal: 100, numero: "CP-1" }, take: 10 };
    expect(comValoresExatos("ContaPagar", args)).toBe(args);
    expect(comValoresExatos(undefined, args)).toBe(args);
  });
});

describe.skipIf(!URL_PG)("consultas por valor (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total Ltda", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.contaPagar.createMany({ data: VALORES.map((v, i) => ({ id: `cp-${i}`, empresaId: "e1", numero: `CP-${i}`, fornecedor: "Posto", descricao: "x", valorTotal: v, saldoRestante: v, dataVencimento: new Date("2026-12-28") })) });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("igual, na lista, de/até e dentro da transação", async () => {
    for (const [i, v] of VALORES.entries()) {
      const id = [{ id: `cp-${i}` }], select = { id: true };
      expect(await prisma.contaPagar.findMany({ where: { valorTotal: v }, select }), `igual ${v}`).toEqual(id);
      expect(await prisma.contaPagar.findMany({ where: { valorTotal: { gte: v, lte: v } }, select }), `de/até ${v}`).toEqual(id);
      expect(await prisma.$transaction((tx: any) => tx.contaPagar.findMany({ where: { OR: [{ saldoRestante: v }] }, select })), `transação ${v}`).toEqual(id);
    }
    expect(await prisma.contaPagar.count({ where: { valorTotal: { in: VALORES } } })).toBe(VALORES.length);
  });

  it("a NFS-e recebida acha a conta que já existe, e a rotina não lança outra", async () => {
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Energia Clara", documento: "11222333000181" } });
    await prisma.contaPagar.updateMany({ data: { fornecedorId: "f1", fornecedorCnpj: "11222333000181" } });
    const { contasParecidas } = await import("@/lib/notas-recebidas/lancar-server");
    for (const [i, v] of VALORES.entries()) {
      const r = await contasParecidas(prisma, "e1", [{ id: "n1", fornecedorId: "f1", emitenteCnpj: "11222333000181", valor: v, valorLiquido: null, dataEmissao: new Date("2026-12-20") }]);
      expect(r.get("n1")?.map((c) => c.id), String(v)).toEqual([`cp-${i}`]);
    }
  });

  it("a trava pelo valor lido (compara e grava) pega a linha, e somar e tirar fecham no centavo", async () => {
    for (const [i, v] of VALORES.entries()) {
      expect((await prisma.contaPagar.updateMany({ where: { id: `cp-${i}`, saldoRestante: v }, data: { saldoRestante: { decrement: v } } })).count, String(v)).toBe(1);
      expect(Number((await prisma.contaPagar.findUnique({ where: { id: `cp-${i}` } })).saldoRestante)).toBe(0);
    }
  });
});
