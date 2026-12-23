/**
 * P-25 (g4-35) — "Minha assinatura" pela fila do app, com a rota real do sync e o Prisma real num PostgreSQL real:
 *  - a op `minhaAssinatura` (sem OS) grava a assinatura do PRÓPRIO colaborador pela mesma gravação do PUT (o histórico
 *    ganha uma linha; o GET passa a devolvê-la);
 *  - reenviar a mesma op não grava de novo; a mesma assinatura em op nova não vira linha nova;
 *  - as recusas (com o motivo): usuário sem colaborador ligado, assinatura inválida, com OS; recusada, não segura a
 *    despesa sem OS que vem depois no mesmo envio;
 *  - o colaborador ligado depois do login (a sessão sem tecnicoId) é achado pelo e-mail, como no PUT.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-p25-assinatura-sem-sinal-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, PRESETS, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_p25_assinatura_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const TECNICO = (o: { tecnicoId?: string | null; id?: string; email?: string } = {}) => {
  sessao.atual = { user: { id: o.id ?? "uT", name: "João", email: o.email ?? "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO as Permissoes, tecnicoId: o.tecnicoId === undefined ? "t1" : o.tecnicoId } };
};
const ESCRITORIO = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function sync(operacoes: unknown[]) {
  const { POST } = await import("@/app/api/tecnico/sync/route");
  const res = await POST(new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) }));
  expect(res.status).toBe(200);
  return (await res.json()).resultados as { id: string; ok: boolean; status: number; erro?: string; repetida?: boolean; dados?: unknown }[];
}
async function lerGet() {
  const { GET } = await import("@/app/api/tecnico/assinatura/route");
  const res = await GET();
  return (await res!.json()) as { assinatura: string | null };
}
const op = (assinatura: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo: "minhaAssinatura", atividadeId: "sem-os", em: new Date().toISOString(), dados: { assinatura }, ...extra });

describe.skipIf(!URL_PG)("P-25: Minha assinatura pela fila (PostgreSQL real)", () => {
  let prisma: any;
  let A = ""; let B = "";
  const historico = (tecnicoId = "t1") => prisma.tecnicoAssinatura.findMany({ where: { tecnicoId }, orderBy: { criadoEm: "asc" }, select: { empresaId: true, url: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // Como em produção: o SQL do R1 (gatilhos do histórico) por cima do que o schema criou
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-04-12_tecnico_assinatura.sql")],
      { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA}` }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
    definirArmazenamento(null); // armazenamento desligado: o data URL na linha (o mesmo caminho do PUT)
    await Promise.all(["tecnico/sync", "tecnico/assinatura"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    const { default: sharp } = await import("sharp");
    const png = async (r: number) => `data:image/png;base64,${(await sharp({ create: { width: 60, height: 24, channels: 4, background: { r, g: 30, b: 40, alpha: 1 } } }).png().toBuffer()).toString("base64")}`;
    [A, B] = [await png(10), await png(200)];

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uM", empresaId: "e1", nome: "Maria", email: "maria@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" },
      { id: "t2", empresaId: "e1", nome: "Maria", cpf: "2", telefone: "2", email: "maria@x.com" },
      { id: "tX", empresaId: "e2", nome: "Outro", cpf: "3", telefone: "3", email: "joao@x.com" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.syncOperacao.deleteMany({});
    TECNICO();
  });

  it("a op sem OS grava a do próprio colaborador (linha nova no histórico; o GET devolve); reenvio não grava de novo", async () => {
    const o = op(A);
    const [r] = await sync([o]);
    expect(r).toMatchObject({ id: o.id, ok: true, status: 200, dados: { assinatura: true } });
    expect(await historico()).toEqual([{ empresaId: "e1", url: A }]);
    expect(await lerGet()).toEqual({ assinatura: A });
    // O resultado guardado (sync_operacoes) não leva o desenho
    const guardada = await prisma.syncOperacao.findUnique({ where: { id: o.id } });
    expect(guardada).toMatchObject({ tipo: "minhaAssinatura", atividadeId: "sem-os", usuarioId: "uT", empresaId: "e1", resultado: { assinatura: true } });

    // O aparelho perdeu a resposta e manda de novo: repetida, nada novo
    const [r2] = await sync([o]);
    expect(r2).toMatchObject({ ok: true, repetida: true });
    // A mesma assinatura em outra op também não vira linha (a troca não muda nada)
    expect((await sync([op(A)]))[0].ok).toBe(true);
    expect(await historico()).toHaveLength(1);

    // Refazer pela fila: linha nova; a antiga fica
    expect((await sync([op(B)]))[0].ok).toBe(true);
    expect(await historico()).toEqual([{ empresaId: "e1", url: A }, { empresaId: "e1", url: B }]);
    expect(await lerGet()).toEqual({ assinatura: B });
    // O colaborador de outra empresa com o mesmo e-mail não é tocado
    expect(await historico("tX")).toEqual([]);
  });

  it("as recusas, com o motivo: sem colaborador ligado, inválida, com OS; recusada não segura a despesa sem OS seguinte", async () => {
    ESCRITORIO(); // usuário do escritório sem colaborador: não há "minha assinatura"
    const [semTec, despesa] = await sync([op(A), { id: randomUUID(), tipo: "despesa", atividadeId: "sem-os", dados: {} }]);
    expect(semTec).toMatchObject({ ok: false, status: 404, erro: "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório." });
    // a despesa seguinte foi tentada (e recusada pelo esquema dela), não adiada pela assinatura recusada
    expect(despesa.ok).toBe(false);
    expect(despesa).not.toMatchObject({ adiada: true });

    TECNICO();
    const [invalida] = await sync([op("data:image/jpeg;base64,xxx")]);
    expect(invalida).toMatchObject({ ok: false, status: 400, erro: "Assine dentro do quadro." });
    const [comOs] = await sync([op(A, { atividadeId: "atv1" })]);
    expect(comOs).toMatchObject({ ok: false, status: 400, erro: "A assinatura do colaborador não é de uma OS." });
    expect(await historico("t2")).toEqual([]);
  });

  it("o colaborador ligado depois do login (sessão sem tecnicoId) é achado pelo e-mail, como no PUT", async () => {
    TECNICO({ id: "uM", email: "maria@x.com", tecnicoId: null });
    const [r] = await sync([op(B)]);
    expect(r.ok).toBe(true);
    expect(await historico("t2")).toEqual([{ empresaId: "e1", url: B }]);
    // colaborador desligado: recusa (como o GET/PUT, que só acham o ativo)
    await prisma.tecnico.update({ where: { id: "t2" }, data: { ativo: false } });
    try {
      const [r2] = await sync([op(A)]);
      expect(r2).toMatchObject({ ok: false, status: 404 });
    } finally { await prisma.tecnico.update({ where: { id: "t2" }, data: { ativo: true } }); }
  });
});
