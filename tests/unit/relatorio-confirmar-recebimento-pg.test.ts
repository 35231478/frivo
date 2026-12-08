/**
 * R14 — "Confirmar recebimento" no link do relatório, num PostgreSQL real:
 *  - aparece só com a opção ligada (padrão), a OS concluída e o aceite dela pendente; a página não cria aceite;
 *  - confirmar pelo botão grava no MESMO aceite da OS (pela rota pública de sempre): "Pelo link", nome, data e IP,
 *    e o botão some;
 *  - a coluna nova nasce ligada (o SQL rodado de verdade, duas vezes).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/relatorio-confirmar-recebimento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r14_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SQL = path.join(RAIZ, "prisma/sql/2027-05-02_relatorio_confirmar_recebimento.sql");

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!URL_PG)("R14: confirmar recebimento no link do relatório (PostgreSQL real)", () => {
  let prisma: any;
  let confirmacaoNoRelatorio: typeof import("@/lib/relatorio-os/confirmar-recebimento-server").confirmacaoNoRelatorio;

  const novaOs = (id: string, status: string, empresaId = "e1") => prisma.ordemServico.create({ data: {
    id, empresaId, numero: `OS-${id}`, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "uA" : "uB",
    descricao: "Manutenção", status, dataConclusao: status === "CONCLUIDA" ? new Date("2026-12-05T15:00:00Z") : null,
  } });
  const aceite = (osId: string, extra: Record<string, unknown> = {}, empresaId = "e1") =>
    prisma.osAceite.create({ data: { empresaId, ordemServicoId: osId, token: `tok-${osId}-${"x".repeat(24)}`, ...extra } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ confirmacaoNoRelatorio } = await import("@/lib/relatorio-os/confirmar-recebimento-server"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Escola Aurora", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Clínica", cpfCnpj: "2" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("aparece com a OS concluída e o aceite pendente; sem configuração salva, vale o padrão (ligada)", async () => {
    await novaOs("a1", "CONCLUIDA");
    await aceite("a1");
    expect(await confirmacaoNoRelatorio("a1", "e1")).toEqual({ token: `tok-a1-${"x".repeat(24)}`, rotulo: "OS-a1, concluída em 05/12/2026", pedirAvaliacao: true });
  });

  it("não aparece: OS em andamento, aceite já confirmado, OS sem aceite (a página não cria), outra empresa", async () => {
    await novaOs("b1", "EM_ANDAMENTO");
    await aceite("b1");
    expect(await confirmacaoNoRelatorio("b1", "e1")).toBeNull();
    await novaOs("b2", "CONCLUIDA");
    await aceite("b2", { situacao: "CONFIRMADO", metodo: "LOCAL", nome: "Paula", confirmadoEm: new Date() });
    expect(await confirmacaoNoRelatorio("b2", "e1")).toBeNull();
    await novaOs("b3", "CONCLUIDA");
    expect(await confirmacaoNoRelatorio("b3", "e1")).toBeNull();
    expect(await prisma.osAceite.count({ where: { ordemServicoId: "b3" } })).toBe(0);
    await novaOs("b4", "CONCLUIDA", "e2");
    await aceite("b4", {}, "e2");
    expect(await confirmacaoNoRelatorio("b4", "e1")).toBeNull();
  });

  it("a opção desligada tira o botão; a avaliação segue a opção da empresa", async () => {
    await novaOs("c1os", "CONCLUIDA");
    await aceite("c1os");
    await prisma.configuracao.create({ data: { empresaId: "e1", relatorioConfirmarRecebimento: false } });
    expect(await confirmacaoNoRelatorio("c1os", "e1")).toBeNull();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { relatorioConfirmarRecebimento: true, aceitePedirAvaliacao: false } });
    expect((await confirmacaoNoRelatorio("c1os", "e1"))?.pedirAvaliacao).toBe(false);
  });

  it("confirmar grava no aceite da OS pela rota pública de sempre ('Pelo link'), e o botão some", async () => {
    await novaOs("d1", "CONCLUIDA");
    await aceite("d1");
    const c = (await confirmacaoNoRelatorio("d1", "e1"))!;
    const mod = await import("@/app/api/publico/aceites/[token]/confirmar/route");
    const req = new NextRequest("http://localhost/api/x", {
      method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "200.10.20.30" },
      body: JSON.stringify({ nome: "Paula Souza", ressalva: null }),
    });
    const res: Response = await mod.POST(req, { params: Promise.resolve({ token: c.token }) });
    expect(res.status).toBe(200);
    const a = await prisma.osAceite.findUnique({ where: { ordemServicoId: "d1" } });
    expect([a.situacao, a.metodo, a.nome, a.ip, !!a.confirmadoEm]).toEqual(["CONFIRMADO", "REMOTO", "Paula Souza", "200.10.20.30", true]);
    expect(await confirmacaoNoRelatorio("d1", "e1")).toBeNull();
  });

  it("SQL: a coluna nasce ligada para quem já existe (rodando duas vezes)", () => {
    const outro = `${SCHEMA}_sql`;
    const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
      env: { ...process.env, PGOPTIONS: `--search_path=${outro} --client_min_messages=warning` }, encoding: "utf8",
    }).trim();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${outro} CASCADE; CREATE SCHEMA ${outro};`]);
    try {
      psql(["-c", `CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY); INSERT INTO "configuracoes" VALUES ('k1'), ('k2');`]);
      psql(["-f", SQL]);
      psql(["-f", SQL]);
      expect(psql(["-c", `SELECT string_agg(id || '=' || relatorio_confirmar_recebimento::text, ',' ORDER BY id) FROM configuracoes`])).toBe("k1=true,k2=true");
      expect(psql(["-c", `SELECT is_nullable FROM information_schema.columns WHERE table_schema = '${outro}' AND table_name = 'configuracoes' AND column_name = 'relatorio_confirmar_recebimento'`])).toBe("NO");
    } finally {
      execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${outro} CASCADE;`]);
    }
  });
});
