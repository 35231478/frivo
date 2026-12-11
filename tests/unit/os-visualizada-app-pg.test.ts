/**
 * OS igual ao Field (parte 14): o "Visualizado em" da atividade gravado pelo app, pela fila (processarLote), com o
 * Prisma real num PostgreSQL real:
 *  - a op `visualizada` grava a hora do toque (a fila pode chegar depois, sem sinal); só a 1ª vale (reabrir não muda);
 *  - reenviar a mesma op é idempotente;
 *  - só o técnico da atividade conta: o gestor que espia pelo app não marca; a atividade de outro técnico é recusada
 *    pelo escopo, sem gravar;
 *  - vale também com a atividade concluída ou a OS cancelada (abrir não é executar) e não mexe no status nem no histórico;
 *  - na fila do aparelho, a `visualizada` não trava as gravações seguintes (NAO_TRAVAM) nem muda a tela do técnico.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/os-visualizada-app-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_visualizada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Visualizado em pelo app (PostgreSQL real)", () => {
  let prisma: any;
  let processarLote: typeof import("@/lib/tecnico/sync").processarLote;
  const tecnico = (tecnicoId = "t1", usuarioId = tecnicoId === "t1" ? "uT" : "uT2") => ({ empresaId: "e1", usuarioId, escopo: { restrito: true, tecnicoId } });
  const gestor = { empresaId: "e1", usuarioId: "uA", escopo: { restrito: false, tecnicoId: null } };
  const op = (atividadeId: string, em?: string, id: string = randomUUID()) => ({ id, tipo: "visualizada", atividadeId, ...(em && { em }) });
  const vista = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { visualizadaEm: true } })).visualizadaEm as Date | null;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ processarLote } = await import("@/lib/tecnico/sync"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Maria Souza", email: "maria@clima.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@clima.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const os = (id: string, numero: string, status = "ABERTA") => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status });
    await prisma.ordemServico.createMany({ data: [os("osA", "OS-1"), os("osB", "OS-2"), os("osX", "OS-3", "CANCELADA")] });
    const at = (id: string, osId: string, tecnicoId: string, status: string) => ({ id, empresaId: "e1", ordemServicoId: osId, titulo: "Preventiva", tecnicoId, dataAgendada: new Date(), status });
    await prisma.atividadeOs.createMany({ data: [
      at("aA", "osA", "t1", "AGENDADA"), at("aG", "osA", "t1", "AGENDADA"), at("aB", "osB", "t2", "AGENDADA"),
      at("aC", "osA", "t1", "CONCLUIDA"), at("aX", "osX", "t1", "CANCELADA"),
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("grava a hora do toque (a fila chegou depois); só a 1ª vale; reenviar é idempotente; status e histórico não mudam", async () => {
    const toque = new Date(Date.now() - 40 * 60_000); // aberta há 40 min, sem sinal
    const primeira = op("aA", toque.toISOString());
    const [r] = await processarLote(tecnico(), [primeira], { agoraAparelho: new Date().toISOString() });
    expect(r).toMatchObject({ ok: true });
    // a hora do toque (o servidor acerta o relógio do aparelho pelo `agora` do lote: diferença de milissegundos)
    const gravada = (await vista("aA"))!;
    expect(Math.abs(gravada.getTime() - toque.getTime())).toBeLessThan(2_000);
    // reabrir (outra op) e reenviar a mesma: nada muda
    const [r2, r3] = await processarLote(tecnico(), [op("aA"), primeira], { agoraAparelho: new Date().toISOString() });
    expect(r2).toMatchObject({ ok: true });
    expect(r3).toMatchObject({ ok: true });
    expect((await vista("aA"))?.getTime()).toBe(gravada.getTime());
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aA" }, select: { status: true, iniciadaEm: true } });
    expect(a).toEqual({ status: "AGENDADA", iniciadaEm: null });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA" } })).toBe(0);
  });

  it("só o técnico da atividade: o gestor que espia pelo app não marca; a de outro técnico é recusada pelo escopo", async () => {
    const [g] = await processarLote(gestor, [op("aG")], {});
    expect(g).toMatchObject({ ok: true });
    expect(await vista("aG")).toBeNull();
    const [outro] = await processarLote(tecnico(), [op("aB")], {});
    expect(outro.ok).toBe(false);
    expect(await vista("aB")).toBeNull();
    // a própria técnica da aB marca
    await processarLote(tecnico("t2"), [op("aB")], {});
    expect(await vista("aB")).not.toBeNull();
  });

  it("vale com a atividade concluída e com a OS cancelada (abrir não é executar)", async () => {
    const [c, x] = await processarLote(tecnico(), [op("aC"), op("aX")], {});
    expect(c).toMatchObject({ ok: true });
    expect(x).toMatchObject({ ok: true });
    expect(await vista("aC")).not.toBeNull();
    expect(await vista("aX")).not.toBeNull();
  });

  it("na fila do aparelho, a visualizada não trava as gravações seguintes", () => {
    expect(NAO_TRAVAM.has("visualizada")).toBe(true);
  });
});
