/**
 * Frente F (item 4): atualizar o preço de venda em lote e desfazer — num PostgreSQL real (schema descartável), pelas
 * rotas reais:
 *  - prévia não grava; só produtos da empresa entram (o de outra empresa conta como não encontrado);
 *  - aplicar grava os preços e um registro com o antes e o depois; produto sem preço fica (só "definir" muda);
 *  - nada muda = 409 e nada gravado;
 *  - desfazer volta quem ainda está no preço do reajuste; quem mudou depois fica; desfazer de novo = 409;
 *  - outra empresa: o reajuste não existe (404) e a lista não mostra;
 *  - RBAC: sem Configurações › Gerenciar = 403 na prévia, no aplicar, no desfazer e na lista.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/produtos-lote-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_produtos_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", perms?: Record<string, string[]>) => {
  sessao.atual = { user: {
    id: `u-${empresaId}`, name: "Ana", email: "ana@x.com", empresaId, role: perms ? "OPERADOR" : "ADMIN",
    permissoes: perms ? montarPermissoes(perms as any) : permissoesTotais(), tecnicoId: null,
  } };
};
async function postar(corpo: unknown) {
  const mod = await import("@/app/api/produtos/reajustes-preco/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/produtos/reajustes-preco", { method: "POST", body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json() };
}
async function listar() {
  const mod = await import("@/app/api/produtos/reajustes-preco/route");
  const res: Response = await mod.GET();
  return { status: res.status, json: await res.json() };
}
async function desfazer(id: string) {
  const mod = await import("@/app/api/produtos/reajustes-preco/[id]/desfazer/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Preço de venda em lote, com desfazer (PostgreSQL real)", () => {
  let prisma: any;
  const precos = async () => Object.fromEntries((await prisma.produto.findMany({ select: { id: true, valorPadrao: true } }))
    .map((p: any) => [p.id, p.valorPadrao == null ? null : Number(p.valorPadrao)]));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-e1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "u-e2", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "p-gas", empresaId: "e1", codigo: 1, nome: "Gás R410A", valorPadrao: 100 },
      { id: "p-cap", empresaId: "e1", codigo: 2, nome: "Capacitor", valorPadrao: 38.9 },
      { id: "p-sem", empresaId: "e1", codigo: 3, nome: "Sem preço", valorPadrao: null },
      { id: "p-out", empresaId: "e2", codigo: 1, nome: "Da outra empresa", valorPadrao: 50 },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const IDS = ["p-gas", "p-cap", "p-sem", "p-out"];

  it("prévia: calcula sem gravar; o de outra empresa não entra; sem preço fica", async () => {
    const r = await postar({ ids: IDS, tipo: "PERCENTUAL", valor: 10, previa: true });
    expect(r.status).toBe(200);
    expect(r.json.mudam.map((l: any) => [l.produtoId, l.antes, l.depois])).toEqual([["p-cap", 38.9, 42.79], ["p-gas", 100, 110]]);
    expect(r.json.ficam.map((l: any) => l.produtoId)).toEqual(["p-sem"]);
    expect(r.json.naoEncontrados).toBe(1);
    expect(await precos()).toMatchObject({ "p-gas": 100, "p-cap": 38.9, "p-out": 50 });
    expect(await prisma.produtoReajustePreco.count()).toBe(0);
  });

  it("aplicar: grava os preços e o registro (antes e depois); a outra empresa não muda", async () => {
    const r = await postar({ ids: IDS, tipo: "PERCENTUAL", valor: 10, motivo: "Reajuste de janeiro" });
    expect(r.status).toBe(201);
    expect(r.json.reajusteId).toBeTruthy();
    expect(await precos()).toEqual({ "p-gas": 110, "p-cap": 42.79, "p-sem": null, "p-out": 50 });
    const reg = await prisma.produtoReajustePreco.findUnique({ where: { id: r.json.reajusteId } });
    expect(reg).toMatchObject({ empresaId: "e1", usuarioId: "u-e1", tipo: "PERCENTUAL", motivo: "Reajuste de janeiro" });
    expect(Number(reg.valor)).toBe(10);
    expect(reg.itens).toEqual([{ produtoId: "p-cap", antes: 38.9, depois: 42.79 }, { produtoId: "p-gas", antes: 100, depois: 110 }]);
  });

  it("nada muda (só o produto sem preço, por percentual) = 409 e nada gravado", async () => {
    const antes = await prisma.produtoReajustePreco.count();
    expect((await postar({ ids: ["p-sem", "p-out"], tipo: "VALOR", valor: 5 })).status).toBe(409);
    expect(await prisma.produtoReajustePreco.count()).toBe(antes);
  });

  it("validação: percentual zero e lote vazio = 400", async () => {
    expect((await postar({ ids: ["p-gas"], tipo: "PERCENTUAL", valor: 0 })).status).toBe(400);
    expect((await postar({ ids: [], tipo: "DEFINIR", valor: 10 })).status).toBe(400);
  });

  it("desfazer: volta quem ainda está no preço do reajuste; quem mudou depois fica; de novo = 409", async () => {
    const r = await postar({ ids: ["p-gas", "p-cap", "p-sem"], tipo: "DEFINIR", valor: 59.9 });
    expect(r.status).toBe(201);
    expect(await precos()).toMatchObject({ "p-gas": 59.9, "p-cap": 59.9, "p-sem": 59.9 });
    // o capacitor muda à mão depois do reajuste
    await prisma.produto.update({ where: { id: "p-cap" }, data: { valorPadrao: 45 } });
    const d = await desfazer(r.json.reajusteId);
    expect(d).toEqual({ status: 200, json: { voltaram: 2, mantidos: 1 } });
    expect(await precos()).toMatchObject({ "p-gas": 110, "p-cap": 45, "p-sem": null });
    const reg = await prisma.produtoReajustePreco.findUnique({ where: { id: r.json.reajusteId } });
    expect(reg.desfeitoEm).toBeTruthy();
    expect(reg.desfeitoPorId).toBe("u-e1");
    expect((await desfazer(r.json.reajusteId)).status).toBe(409);
  });

  it("lista: mais novo primeiro, com texto, quem fez e o desfeito; outra empresa não vê", async () => {
    const l = await listar();
    expect(l.status).toBe(200);
    expect(l.json.map((r: any) => [r.texto.replace(/\s/g, " "), r.produtos, r.usuario, !!r.desfeitoEm])).toEqual([
      ["R$ 59,90 para todos", 3, "Ana", true], ["10% acima", 2, "Ana", false],
    ]);
    logar("e2");
    try {
      expect((await listar()).json).toEqual([]);
      expect((await desfazer(l.json[1].id)).status).toBe(404);
      expect(await precos()).toMatchObject({ "p-gas": 110 });
    } finally { logar(); }
  });

  it("RBAC: sem Configurações › Gerenciar = 403 em tudo", async () => {
    logar("e1", { configuracoes: ["visualizar"], estoque: ["visualizar", "gerenciar"] });
    try {
      expect((await postar({ ids: ["p-gas"], tipo: "PERCENTUAL", valor: 5, previa: true })).status).toBe(403);
      expect((await postar({ ids: ["p-gas"], tipo: "PERCENTUAL", valor: 5 })).status).toBe(403);
      expect((await listar()).status).toBe(403);
      expect((await desfazer("qualquer")).status).toBe(403);
    } finally { logar(); }
    expect(await precos()).toMatchObject({ "p-gas": 110 });
  });
});
