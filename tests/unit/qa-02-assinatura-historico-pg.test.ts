/**
 * QA-02 — o histórico da assinatura do colaborador é gravado pelo CÓDIGO, no PostgreSQL real (dados fictícios):
 *  - banco criado só pelo `prisma db push` (CI, ambiente novo, demo; sem o gatilho do SQL avulso): salvar a
 *    assinatura grava `tecnico_assinaturas` com o instante de `assinatura_em`, e o primeiro acesso não pede de novo;
 *    a mesma assinatura gravada de novo não vira linha; remover vira a linha vazia (sem assinatura);
 *  - banco de produção (o SQL 2027-04-12_tecnico_assinatura.sql por cima, com o gatilho): uma linha por troca,
 *    nunca duas;
 *  - colaborador de outra empresa: nada muda e nenhuma linha.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/qa-02-assinatura-historico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-12_tecnico_assinatura.sql");
vi.setConfig({ testTimeout: 60_000 });

async function assinaturaPng(y = 80): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110"><path d="M10 ${y} C 60 10, 90 100, 140 40 S 220 90, 300 30" stroke="#1f2937" stroke-width="5" fill="none"/></svg>`;
  return `data:image/png;base64,${(await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64")}`;
}

describe.skipIf(!URL_PG)("QA-02: histórico da assinatura gravado pelo código (PostgreSQL real)", () => {
  const SCHEMA = `teste_qa02_assinatura_${process.pid}`;
  let prisma: any;
  let gravar: typeof import("@/lib/colaborador/assinatura-server").gravarAssinaturaTecnico;
  let situacao: typeof import("@/lib/tecnico/primeiro-acesso-server").situacaoPrimeiroAcesso;
  const historico = (tecnicoId: string) => prisma.tecnicoAssinatura.findMany({ where: { tecnicoId }, orderBy: { criadoEm: "asc" } });
  const temAssinatura = async (tecnicoId: string) =>
    (await situacao({ empresaId: "e1", usuarioId: `u-${tecnicoId}`, tecnicoId, config: CONFIG_APP_PADRAO })).assinatura;
  const gatilhos = () => execFileSync("psql", [URL_PG!, "-At", "-c", `SELECT count(*) FROM pg_trigger WHERE tgrelid = '${SCHEMA}.tecnicos'::regclass AND NOT tgisinternal`], { encoding: "utf8" }).trim();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ gravarAssinaturaTecnico: gravar } = await import("@/lib/colaborador/assinatura-server"));
    ({ situacaoPrimeiroAcesso: situacao } = await import("@/lib/tecnico/primeiro-acesso-server"));
    definirArmazenamento(null);
    for (const e of ["e1", "e2"]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@x.test` } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Rafael Moura", cpf: "1", telefone: "1", especialidades: [] },
      { id: "t2", empresaId: "e1", nome: "Joana Prado", cpf: "2", telefone: "1", especialidades: [] },
      { id: "tX", empresaId: "e2", nome: "Outro Técnico", cpf: "3", telefone: "1", especialidades: [] },
    ] });
  }, 180_000);
  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("só o db push (sem o gatilho): salvar grava o histórico com o instante, e o primeiro acesso não pede de novo", async () => {
    expect(gatilhos()).toBe("0");
    expect(await temAssinatura("t1")).toBe(false);
    const png = await assinaturaPng(80);
    expect(await gravar("e1", "t1", png)).toEqual({ ok: true, temAssinatura: true });
    const t = await prisma.tecnico.findUnique({ where: { id: "t1" } });
    const hs = await historico("t1");
    expect(hs).toHaveLength(1);
    expect([hs[0].empresaId, hs[0].url === png, hs[0].chave, hs[0].criadoEm.getTime()]).toEqual(["e1", true, null, t.assinaturaEm.getTime()]);
    expect(await temAssinatura("t1")).toBe(true);
  });

  it("a mesma assinatura de novo não vira linha; remover vira a linha vazia e o primeiro acesso volta a pedir", async () => {
    const png = (await prisma.tecnico.findUnique({ where: { id: "t1" } })).assinaturaUrl;
    await gravar("e1", "t1", png);
    expect(await historico("t1")).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 5));
    expect(await gravar("e1", "t1", null)).toEqual({ ok: true, temAssinatura: false });
    const hs = await historico("t1");
    expect(hs.map((h: any) => [h.url === png, h.chave])).toEqual([[true, null], [false, null]]);
    expect(hs[1].url).toBeNull();
    expect(await temAssinatura("t1")).toBe(false);
    // remover o que já está removido: nada
    await gravar("e1", "t1", null);
    expect(await historico("t1")).toHaveLength(2);
  });

  it("de outra empresa: não encontrado, nada muda e nenhuma linha", async () => {
    expect(await gravar("e1", "tX", await assinaturaPng(60))).toEqual({ ok: false, erro: "nao-encontrado" });
    expect((await prisma.tecnico.findUnique({ where: { id: "tX" } })).assinaturaUrl).toBeNull();
    expect(await historico("tX")).toHaveLength(0);
  });

  it("com o gatilho de produção por cima: uma linha por troca, nunca duas, com o instante do banco", async () => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", ARQUIVO], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA}` }, stdio: "pipe" });
    expect(gatilhos()).toBe("2");
    const um = await assinaturaPng(70);
    await gravar("e1", "t2", um);
    let hs = await historico("t2");
    const t = await prisma.tecnico.findUnique({ where: { id: "t2" } });
    expect(hs).toHaveLength(1);
    expect([hs[0].url === um, hs[0].criadoEm.getTime()]).toEqual([true, t.assinaturaEm.getTime()]);
    await new Promise((r) => setTimeout(r, 5));
    const dois = await assinaturaPng(40);
    await gravar("e1", "t2", dois);
    await gravar("e1", "t2", dois);
    await new Promise((r) => setTimeout(r, 5));
    await gravar("e1", "t2", null);
    hs = await historico("t2");
    expect(hs.map((h: any) => (h.url === um ? "um" : h.url === dois ? "dois" : "vazia"))).toEqual(["um", "dois", "vazia"]);
  });
});
