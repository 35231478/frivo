/**
 * FOTO DA EQUIPE (anotação do Edione, Operacional 1: "foto do colaborador ou da equipe no lugar das iniciais") no
 * PostgreSQL real, rotas de verdade, duas empresas fictícias:
 *  - criar e editar a equipe com foto (o tipo é conferido pelos bytes; o que não é imagem é recusado);
 *  - editar sem mandar a foto não mexe nela; mandar vazio tira;
 *  - a rota da foto serve a imagem para a própria empresa e dá 404 para a outra; o JSON da equipe não traz o base64;
 *  - a lista de OS leva o endereço da foto (com a versão), ou nada quando a equipe não tem foto.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/equipe-foto-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_equipe_foto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string) => { sessao.atual = { user: { id: `u${empresaId}`, name: "Ana Demo", email: `ana@${empresaId}.test`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

// PNG de 1x1 de verdade (os bytes decidem o tipo) e um "PNG" que na verdade é HTML
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const FALSO = `data:image/png;base64,${Buffer.from("<html><script>alert(1)</script></html>").toString("base64")}`;

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null };
}

describe("Foto da equipe: o SQL", () => {
  it("é aditivo e idempotente: uma coluna opcional, a mesma do schema, nada copiado nem alterado", () => {
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-06-10_equipe_foto.sql"), "utf8").replace(/--.*$/gm, "");
    expect(sql).toContain(`ALTER TABLE "equipes" ADD COLUMN IF NOT EXISTS "foto" TEXT;`);
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP|TRUNCATE)\b/i);
    expect(readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8")).toMatch(/\n  foto\s+String\?\s+@db\.Text\n  liderId/);
  });
});

describe.skipIf(!URL_PG)("Foto da equipe (PostgreSQL real)", () => {
  let prisma: any;
  const fotoNoBanco = async (id: string) => (await prisma.equipe.findUnique({ where: { id }, select: { foto: true } })).foto as string | null;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["equipes", "equipes/[id]", "equipes/[id]/foto"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa Demo ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@demo.test` } });
      await prisma.usuario.create({ data: { id: `u${e}`, empresaId: e, nome: "Ana Demo", email: `ana@${e}.test`, senha: "x", role: "OPERADOR" } });
    }
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria com foto; a rota serve a imagem; a outra empresa não alcança; o JSON não traz o base64", async () => {
    como("e1");
    const criada = await chamar("equipes", "POST", {}, { nome: "Equipe Norte", cor: "#0EA5E9", foto: PNG });
    expect(criada.status).toBe(201);
    expect(criada.json.foto).toBeUndefined();
    const id = criada.json.id;
    expect(await fotoNoBanco(id)).toMatch(/^data:image\/png;base64,/);

    const servida = await chamar("equipes/[id]/foto", "GET", { id });
    expect([servida.status, servida.tipo]).toEqual([200, "image/png"]);
    expect((await chamar("equipes/[id]", "GET", { id })).json.foto).toBeUndefined();

    como("e2");
    expect((await chamar("equipes/[id]/foto", "GET", { id })).status).toBe(404);
  });

  it("o que não é imagem é recusado (os bytes decidem, não o rótulo)", async () => {
    como("e1");
    const r = await chamar("equipes", "POST", {}, { nome: "Equipe Falsa", foto: FALSO });
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/^Foto da equipe:/);
    expect(await prisma.equipe.count({ where: { nome: "Equipe Falsa" } })).toBe(0);
  });

  it("editar sem a foto não mexe nela; mandar vazio tira; mandar outra troca", async () => {
    como("e1");
    const { json } = await chamar("equipes", "POST", {}, { nome: "Equipe Sul", foto: PNG });
    const id = json.id;
    expect((await chamar("equipes/[id]", "PUT", { id }, { nome: "Equipe Sul 2", cor: "#123456" })).status).toBe(200);
    expect(await fotoNoBanco(id)).toMatch(/^data:image\/png/);
    expect((await chamar("equipes/[id]", "PUT", { id }, { nome: "Equipe Sul 2", foto: "" })).status).toBe(200);
    expect(await fotoNoBanco(id)).toBeNull();
    expect((await chamar("equipes/[id]/foto", "GET", { id })).status).toBe(404);
    expect((await chamar("equipes/[id]", "PUT", { id }, { nome: "Equipe Sul 2", foto: FALSO })).status).toBe(400);
    expect(await fotoNoBanco(id)).toBeNull();
  });

  it("a lista leva o endereço da foto com a versão, só para as equipes que têm foto", async () => {
    const { fotosDasEquipes } = await import("@/lib/equipes/foto");
    await prisma.equipe.createMany({ data: [
      { id: "eqF", empresaId: "e1", nome: "Com foto", foto: PNG },
      { id: "eqS", empresaId: "e1", nome: "Sem foto" },
      { id: "eqV", empresaId: "e1", nome: "Foto vazia", foto: "" },
    ] });
    const versao = (await prisma.equipe.findUnique({ where: { id: "eqF" } })).atualizadoEm.getTime();
    const fotos = await fotosDasEquipes(["eqF", "eqS", "eqV", "eqF"]);
    expect([...fotos]).toEqual([["eqF", `/api/equipes/eqF/foto?v=${versao}`]]);
    expect((await fotosDasEquipes([])).size).toBe(0);
  });
});
