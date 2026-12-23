/**
 * SEG-19 (varredura de segurança 18/12) — conta a pagar com pedido de compra de outra empresa.
 *
 * Antes: `POST /api/contas-pagar` gravava qualquer `pedidoCompraId`, inclusive o de um pedido de outra empresa (a
 * conta ficava "do pedido" dele). Agora o pedido passa por `validarRefEmpresa`: de outra empresa ou inexistente,
 * 400 "Pedido de compra: opção inválida. Escolha de novo." e nada é gravado. O pedido da própria empresa continua aceito.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-conta-pagar-pedido-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg19_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-19 — o pedido de compra da conta a pagar é da empresa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/contas-pagar/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Fria" } });
    await prisma.pedidoCompraInterno.createMany({ data: [
      { id: "pcMeu", empresaId: "e1", numero: "PC-1", solicitanteId: "uA" },
      { id: "pcOutra", empresaId: "e2", numero: "PC-1", solicitanteId: "uB" },
    ] });
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  const nova = (pedidoCompraId: string) =>
    chamar("contas-pagar", "POST", { fornecedorId: "f1", descricao: "Compra de gás", valorTotal: 320, dataVencimento: "2099-12-10", pedidoCompraId });

  it("pedido de outra empresa (ou inexistente): 400 e nenhuma conta gravada", async () => {
    for (const id of ["pcOutra", "nao-existe"]) {
      const r = await nova(id);
      expect([r.status, r.json?.erro]).toEqual([400, "Pedido de compra: opção inválida. Escolha de novo."]);
    }
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(0);
    expect(await prisma.contaPagar.count({ where: { pedidoCompraId: "pcOutra" } })).toBe(0);
  });

  it("pedido da própria empresa continua aceito e ligado à conta", async () => {
    const r = await nova("pcMeu");
    expect(r.status).toBeLessThan(300);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1", pedidoCompraId: "pcMeu" } })).toBe(1);
  });
});
