/**
 * SEG-06 (docs/varredura/seguranca-18-12.md): o PUT da medição gravava um `clienteId` de OUTRA empresa (o POST já
 * conferia). O PDF e o link da medição passavam a mostrar o nome e o CNPJ desse cliente. Agora: 400, nada muda.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-medicao-cliente-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg_medicao_cli_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

async function editar(id: string, corpo: unknown) {
  const mod = await import("@/app/api/medicoes/[id]/route");
  const req = new NextRequest("http://localhost/api/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.PUT(req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const corpo = (clienteId: string) => ({ clienteId, tipo: "ADICIONAL", itens: [{ tipo: "SERVICO", descricao: "Manutenção", quantidade: 1, valorUnitario: 500 }] });

describe.skipIf(!URL_PG)("SEG-06: medição só aceita cliente da própria empresa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Refrigeração", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11.111.111/0001-11" },
      { id: "c1b", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "33.333.333/0001-33" },
      { id: "cE2", empresaId: "e2", nome: "Clínica de Outra Empresa", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-0001", tokenPublico: "tok-m1" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cliente de outra empresa: 400 e a medição continua do cliente dela", async () => {
    const r = await editar("m1", corpo("cE2"));
    expect(r.status).toBe(400);
    expect(r.json?.erro).toMatch(/Cliente: opção inválida/);
    expect((await prisma.medicao.findUnique({ where: { id: "m1" } })).clienteId).toBe("c1");
  });

  it("cliente que não existe: 400", async () => {
    expect((await editar("m1", corpo("nao-existe"))).status).toBe(400);
  });

  it("trocar por outro cliente da mesma empresa continua funcionando", async () => {
    const r = await editar("m1", corpo("c1b"));
    expect(r.status).toBe(200);
    expect((await prisma.medicao.findUnique({ where: { id: "m1" } })).clienteId).toBe("c1b");
  });
});
