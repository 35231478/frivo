/**
 * Painel financeiro › Saldo em contas: as conciliações pendentes de cada conta (a mesma contagem da coluna Conciliações
 * de Contas financeiras, lib/financeiro/conciliacao-server › resumoConciliacaoDasContas), PostgreSQL real.
 *  - pendente = linha PENDENTE (a arquivada e a conciliada não contam);
 *  - conta que nunca importou extrato: null (sem selo);
 *  - por empresa: a outra empresa nunca entra.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/painel-saldo-conciliacoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_painel_conc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-22T12:00:00Z");

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Saldo em contas: conciliações pendentes (PostgreSQL real)", () => {
  let prisma: any;
  let dadosSaldo: typeof import("@/lib/dashboard/visao-geral-server")["dadosSaldo"];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ dadosSaldo } = await import("@/lib/dashboard/visao-geral-server"));

    for (const [id, cnpj] of [["e1", "12345678000190"], ["e2", "11222333000181"]]) {
      await prisma.empresa.create({ data: { id, nome: `Empresa ${id}`, cnpj, email: `${id}@x.com` } });
    }
    // e1: "Itaú" com extrato (2 pendentes e 1 arquivada) e "Caixa" sem extrato; e2: uma conta com 5 pendentes
    await prisma.contaBancaria.create({ data: { id: "itau", empresaId: "e1", nome: "Itaú" } });
    await prisma.contaBancaria.create({ data: { id: "caixa", empresaId: "e1", nome: "Caixa" } });
    await prisma.contaBancaria.create({ data: { id: "outra", empresaId: "e2", nome: "Outra" } });
    const importar = async (empresaId: string, contaBancariaId: string, situacoes: string[]) => {
      const imp = await prisma.extratoImportacao.create({ data: { empresaId, contaBancariaId, arquivoNome: "extrato.ofx" } });
      for (const [i, situacao] of situacoes.entries()) {
        await prisma.extratoItem.create({ data: {
          empresaId, contaBancariaId, importacaoId: imp.id, data: new Date("2026-12-1" + i), valor: 100 + i, descricao: `Linha ${i}`, idBanco: `${contaBancariaId}-${i}`, situacao,
        } });
      }
    };
    await importar("e1", "itau", ["PENDENTE", "PENDENTE", "ARQUIVADO"]);
    await importar("e2", "outra", ["PENDENTE", "PENDENTE", "PENDENTE", "PENDENTE", "PENDENTE"]);
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("cada conta com as pendentes dela; sem extrato importado, null; a outra empresa não entra", async () => {
    const d = await dadosSaldo("e1", AGORA);
    const porId = Object.fromEntries(d.contas.map((c) => [c.id, c.pendencias]));
    expect(porId).toEqual({ itau: 2, caixa: null });
    const d2 = await dadosSaldo("e2", AGORA);
    expect(d2.contas.map((c) => [c.id, c.pendencias])).toEqual([["outra", 5]]);
  });

  it("todas resolvidas: 0 (o selo 'Conciliação em dia')", async () => {
    await prisma.extratoItem.updateMany({ where: { contaBancariaId: "itau", situacao: "PENDENTE" }, data: { situacao: "ARQUIVADO" } });
    const d = await dadosSaldo("e1", AGORA);
    expect(d.contas.find((c) => c.id === "itau")?.pendencias).toBe(0);
  });
});
