/** A versão do dia no mapa (lib/operacao/versao-do-dia-server), em PostgreSQL real: muda com o que muda no dia, e só na empresa. Pula sem PG_TESTE_URL. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../.."), SCHEMA = `teste_mapa_versao_${process.pid}`;

describe.skipIf(!URL_PG)("versão do dia", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: e, cnpj: e, email: `${e}@x.test` } });
      await prisma.usuario.create({ data: { id: `u${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.test`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c${e}`, empresaId: e, nome: "Padaria", cpfCnpj: e } });
      await prisma.ordemServico.create({ data: { id: `os${e}`, empresaId: e, numero: "OS-1", clienteId: `c${e}`, criadoPorId: `u${e}`, descricao: "x" } });
      await prisma.atividadeOs.create({ data: { id: `a${e}`, empresaId: e, ordemServicoId: `os${e}`, titulo: "A", status: "AGENDADA", dataAgendada: new Date("2026-12-24T13:00:00Z") } });
    }
  });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("igual sem mudança; muda com a atividade, a OS e o A caminho; a outra empresa não mexe", async () => {
    const { versaoDoDia } = await import("@/lib/operacao/versao-do-dia-server");
    const v = () => versaoDoDia("e1", "2026-12-24");
    const vistas = [await v()];
    expect(await v()).toBe(vistas[0]);
    await prisma.atividadeOs.update({ where: { id: "ae2" }, data: { titulo: "B" } });
    expect(await v()).toBe(vistas[0]);
    await prisma.atividadeOs.update({ where: { id: "ae1" }, data: { titulo: "B" } }); vistas.push(await v());
    await prisma.ordemServico.update({ where: { id: "ose1" }, data: { descricao: "y" } }); vistas.push(await v());
    await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: "ae1", evento: "A_CAMINHO", dia: new Date("2026-12-24T00:00:00Z"), registradoEm: new Date("2026-12-24T12:40:00Z"), usuarioId: "ue1" } }); vistas.push(await v());
    expect(new Set(vistas).size).toBe(4);
    expect(await versaoDoDia("e1", "2026-12-20")).not.toBe(vistas[3]);
  });
});
