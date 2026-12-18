/**
 * SEG-07 (docs/varredura/seguranca-18-12.md): a OS gravava sem conferir
 *  - o LOCAL (`unidadeId`) de outro cliente ou de outra empresa, na abertura (POST) e na edição (PUT);
 *  - o RESPONSÁVEL (`responsavelId`) de outra empresa ou inativo, na edição.
 * Agora: 400 no campo e nada muda. O que a OS já tem continua aceito (editar outro campo não trava).
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-os-local-responsavel-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg_os_vinculos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: string, metodo: "POST" | "PUT", params: Record<string, string>, corpo: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-07: local e responsável da OS conferidos (PostgreSQL real)", () => {
  let prisma: any;
  let osId = "";
  const os = async () => prisma.ordemServico.findUnique({ where: { id: osId } });
  const editar = (corpo: Record<string, unknown>) => chamar("ordens/[id]", "PUT", { id: osId }, corpo);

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
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e1", nome: "Bruno", email: "bruno@x.com", senha: "x" },
      { id: "uInativo", empresaId: "e1", nome: "Caio", email: "caio@x.com", senha: "x", ativo: false },
      { id: "uE2", empresaId: "e2", nome: "Davi", email: "davi@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "33.333.333/0001-33" },
      { id: "cE2", empresaId: "e2", nome: "Clínica de Outra Empresa", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" },
      { id: "un1b", empresaId: "e1", clienteId: "c1", nome: "Bloco B" },
      { id: "unC2", empresaId: "e1", clienteId: "c2", nome: "Sede da escola" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede da clínica" },
    ] });
    await prisma.tipoOs.create({ data: { id: "tpCor", empresaId: "e1", nome: "Corretiva" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Fictício", cpf: "11122233344", telefone: "11999990000", competencias: { connect: { id: "tpCor" } } } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const abrir = (unidadeId: string) => chamar("ordens", "POST", {}, {
    clienteId: "c1", unidadeId, descricao: "Ar não gela", prioridade: "NORMAL",
    execucao: { tipoOsId: "tpCor", tecnicoIds: ["t1"], responsavelId: "t1" },
  });

  describe("abertura (POST)", () => {
    it("local de outro cliente da empresa: 400 no campo, nenhuma OS criada", async () => {
      const r = await abrir("unC2");
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json)).toMatch(/Local inv/);
      expect(await prisma.ordemServico.count()).toBe(0);
    });
    it("local de outra empresa: 400", async () => {
      expect((await abrir("unE2")).status).toBe(400);
      expect(await prisma.ordemServico.count()).toBe(0);
    });
    it("local do cliente da OS: abre como sempre", async () => {
      const r = await abrir("un1");
      expect(r.status).toBe(201);
      osId = r.json.id;
      expect((await os()).unidadeId).toBe("un1");
    });
  });

  describe("edição (PUT)", () => {
    it("local de outra empresa ou de outro cliente: 400 e o local fica", async () => {
      expect((await editar({ unidadeId: "unE2" })).status).toBe(400);
      expect((await editar({ unidadeId: "unC2" })).status).toBe(400);
      expect((await os()).unidadeId).toBe("un1");
    });
    it("responsável de outra empresa ou inativo: 400 e o responsável fica", async () => {
      const antes = (await os()).responsavelId;
      const r = await editar({ responsavelId: "uE2" });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json)).toMatch(/Respons[áa]vel inv/);
      expect((await editar({ responsavelId: "uInativo" })).status).toBe(400);
      expect((await os()).responsavelId).toBe(antes);
    });
    it("outro local do cliente e outro usuário ativo da empresa: grava", async () => {
      expect((await editar({ unidadeId: "un1b", responsavelId: "uB" })).status).toBe(200);
      const o = await os();
      expect([o.unidadeId, o.responsavelId]).toEqual(["un1b", "uB"]);
    });
    it("o responsável que a OS já tem continua aceito mesmo inativado (editar outro campo não trava)", async () => {
      await prisma.usuario.update({ where: { id: "uB" }, data: { ativo: false } });
      const r = await editar({ responsavelId: "uB", unidadeId: "un1b", descricao: "Ar não gela no bloco B" });
      expect(r.status).toBe(200);
      expect((await os()).descricao).toBe("Ar não gela no bloco B");
    });
  });
});
