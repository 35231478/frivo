/**
 * Os arquivos do ano inteiro de uma empresa grande: saem completos (sem corte) e em fluxo quando passam do limite da
 * resposta comum da hospedagem (4,5 MB).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/arquivos-ano-inteiro-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { lerListaInteira, lerNaOrdem } from "@/lib/exportacao/lista-inteira";
import { corpoDoTexto } from "@/lib/pdf/fluxo";
import { Desenho } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, MAX_FOLHAS_AJUSTE } from "@/lib/pdf/folhas";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 120_000 });

describe("a lista inteira em lotes", () => {
  const base = Array.from({ length: 53 }, (_, i) => ({ id: `n${i}` }));
  for (const total of [0, 1, 9, 10, 11, 40, 50, 53]) {
    it(`${total} linhas em lotes de 10: todas, uma vez, na ordem`, async () => {
      const lista = base.slice(0, total);
      const lidas = await lerListaInteira(async ({ skip, take }) => { await new Promise((ok) => setTimeout(ok, (60 - skip) / 10)); return lista.slice(skip, skip + take); }, 10);
      expect(lidas).toEqual(lista);
    });
  }
  it("na ordem pronta: a ordem é a dos ids, e o que saiu do banco no meio não aparece", async () => {
    const ids = base.map((x) => x.id).reverse();
    const lidas = await lerNaOrdem(ids, async () => [], async (lote) => base.filter((x) => lote.includes(x.id) && x.id !== "n7"), 10);
    expect(lidas.map((x) => x.id)).toEqual(ids.filter((x) => x !== "n7"));
  });
});

describe("o arquivo grande", () => {
  it("acima do limite da hospedagem vai em fluxo, inteiro e com os acentos; o pequeno vai na resposta comum", async () => {
    const grande = "\uFEFF" + "Manutenção;Ação;1.234,56\r\n".repeat(200_000);
    expect(corpoDoTexto(grande)).toBeInstanceOf(ReadableStream);
    const lido = Buffer.from(await new Response(corpoDoTexto(grande)).arrayBuffer());
    expect(lido.equals(Buffer.from(grande, "utf8"))).toBe(true);
    expect(corpoDoTexto("Ação")).toBeInstanceOf(Uint8Array);
  });

  it("o PDF com muitas folhas é desenhado uma vez só; o curto continua com o ajuste da última folha", async () => {
    const vezes = async (folhas: number) => {
      let n = 0;
      await comUltimaFolhaCheia(async () => { n++; return { d: { medidas: () => [{ folhas, ultima: 0.05, pontos: [] }] } as unknown as Desenho, salvar: async () => folhas }; });
      return n;
    };
    expect(await vezes(MAX_FOLHAS_AJUSTE + 1)).toBe(1);
    expect(await vezes(3)).toBeGreaterThan(1);
  });
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_arquivos_ano_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("movimentações de estoque acima de 20.000 (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "11222333000181", email: "e1@ficticio.test" } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Gás R410A", unidade: "kg", controlaEstoque: true } });
    await prisma.$executeRawUnsafe(`INSERT INTO "${SCHEMA}".movimentacoes_estoque (id, empresa_id, produto_id, tipo, origem, quantidade, saldo_apos, custo_unitario, data)
      SELECT 'm'||i, 'e1', 'p1', 'ENTRADA', 'COMPRA', 1, i, 2, timestamp '2026-01-01 12:00' + i * interval '20 minutes' FROM generate_series(1, 20500) i`);
  }, 300_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o arquivo do ano tem as 20.500 linhas, e a soma das linhas é a do resumo: R$ 41.000,00", async () => {
    const { movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const r = await movimentacoesDaEmpresa("e1", { periodo: "ano" }, { comCusto: true, exportar: true }, new Date("2026-12-24T12:00:00Z"));
    expect([r.total, r.linhas.length, new Set(r.linhas.map((l) => l.id)).size]).toEqual([20500, 20500, 20500]);
    expect(r.linhas.reduce((s, l) => s + (l.valor ?? 0), 0)).toBe(41000);
    expect(r.linhas[0].id).toBe("m20500");
  });
});
