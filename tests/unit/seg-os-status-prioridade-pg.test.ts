/**
 * SEG-21 (varredura de segurança 18/12) — o PUT da OS não validava status e prioridade.
 *
 * Antes: `PUT /api/ordens/<id>` com `status: "X"` (ou uma prioridade fora da lista, ou um corpo que não é objeto)
 * chegava ao Prisma e a rota respondia 500. Agora: 400 no campo ("Situação inválida. Escolha outra." / "Prioridade inválida. Escolha outra."),
 * nada muda na OS, e os valores da lista continuam funcionando.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-os-status-prioridade-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg21_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

async function editar(corpo: string) {
  const mod = await import("@/app/api/ordens/[id]/route");
  const req = new NextRequest("http://localhost/api/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: corpo });
  const res: Response = await mod.PUT(req, { params: Promise.resolve({ id: "o1" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-21: status e prioridade da OS conferidos (PostgreSQL real)", () => {
  let prisma: any;
  const os = () => prisma.ordemServico.findUnique({ where: { id: "o1" }, select: { status: true, prioridade: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("status fora da lista: 400 no campo, a OS não muda", async () => {
    for (const status of ["X", "concluida", 3, null]) {
      const r = await editar(JSON.stringify({ status }));
      expect([r.status, r.json?.campos?.status]).toEqual([400, "Situação inválida. Escolha outra."]);
    }
    expect(await os()).toEqual({ status: "ABERTA", prioridade: "NORMAL" });
  });

  it("prioridade fora da lista: 400 no campo, a OS não muda", async () => {
    for (const prioridade of ["MAXIMA", "", null]) {
      const r = await editar(JSON.stringify({ prioridade }));
      expect([r.status, r.json?.campos?.prioridade]).toEqual([400, "Prioridade inválida. Escolha outra."]);
    }
    expect(await os()).toEqual({ status: "ABERTA", prioridade: "NORMAL" });
  });

  it("corpo que não é objeto: 400", async () => {
    for (const corpo of ["não é json", "[1,2]", "null"]) expect((await editar(corpo)).status).toBe(400);
  });

  it("os valores da lista continuam valendo", async () => {
    expect((await editar(JSON.stringify({ prioridade: "URGENTE" }))).status).toBe(200);
    expect((await editar(JSON.stringify({ status: "AGENDADA" }))).status).toBe(200);
    expect(await os()).toEqual({ status: "AGENDADA", prioridade: "URGENTE" });
  });
});
