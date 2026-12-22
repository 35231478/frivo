/**
 * Caçada PC-1 — a lista de Chamados do portal traz TODOS os chamados em aberto (o antigo também) e só os encerrados
 * mais recentes até o limite; só do cliente e da empresa da sessão; quem só abre chamados vê os que abriu.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/portal-chamados-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_chamados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Portal › Chamados: os em aberto vêm todos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const os = (status: string, criadoEm: string, dados: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
    empresaId: "e1", clienteId: "c1", numero: `OS-${++n}`, criadoPorId: "uA", descricao: `OS ${n}`, status, criadoEm: new Date(criadoEm), ...dados,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Clínica (fictícia)", cpfCnpj: "2" },
      { id: "cX", empresaId: "e2", nome: "Da outra (fictícia)", cpfCnpj: "3" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o chamado aberto antigo vem, mesmo com mais encerrados recentes que o limite; os encerrados param no limite", async () => {
    const { osDaListaDeChamados } = await import("@/lib/portal/chamados-server");
    const antigaAberta = await os("ABERTA", "2026-01-10T12:00:00Z");
    const concluida1 = await os("CONCLUIDA", "2026-11-10T12:00:00Z");
    await os("CONCLUIDA", "2026-11-01T12:00:00Z");
    await os("CANCELADA", "2026-10-01T12:00:00Z");
    const agendada = await os("AGENDADA", "2026-12-01T12:00:00Z");
    await prisma.ordemServico.create({ data: { empresaId: "e1", clienteId: "c2", numero: "OS-C2", criadoPorId: "uA", descricao: "de outro cliente", status: "ABERTA" } });
    await prisma.ordemServico.create({ data: { empresaId: "e2", clienteId: "cX", numero: "OS-X", criadoPorId: "uB", descricao: "de outra empresa", status: "ABERTA" } });

    const user = { id: "ct1", empresaId: "e1", clienteId: "c1", permissoes: { verOS: true }, papel: "ADMINISTRADOR", locais: [] } as any;
    const r = await osDaListaDeChamados(user, 1);
    // as duas abertas (a antiga também) + só a encerrada mais recente; na ordem de abertura, da mais nova
    expect(r.ordens.map((o: any) => o.id)).toEqual([agendada.id, concluida1.id, antigaAberta.id]);
    expect(r.encerradasCortadas).toBe(true);
    expect((await osDaListaDeChamados(user, 10)).encerradasCortadas).toBe(false);
  });
});
