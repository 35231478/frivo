/**
 * OS igual ao Field (parte 12): Configurações › Marcadores e Classificações da atividade, pelas rotas de verdade do
 * cadastro padrão, em PostgreSQL real (com outra empresa de propósito): criar, nome repetido (sem caixa), editar,
 * inativar e reativar, o impacto (quantas OS / atividades usam) e EXCLUIR só sem uso. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_marcadores_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Clima Total", role, permissoes, tecnicoId: null } };
};

async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const COL = "api/cadastros/[entidade]";
const ITEM = "api/cadastros/[entidade]/[id]";

describe.skipIf(!URL_PG)("marcadores e classificações em Configurações (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel Mirante", cpfCnpj: "22.333.444/0001-55" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz", principal: true } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: "ABERTA" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", status: "AGENDADA" } });
    await prisma.osMarcador.create({ data: { id: "mE2", empresaId: "e2", nome: "Garantia", cor: "#16a34a" } });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("marcador: cria (a mesma cor do formulário), nome repetido sem caixa = 409 no campo nome, edita e lista só os da empresa", async () => {
    como();
    const r = await rota(COL, "POST", { nome: "Garantia", cor: "#16a34a" }, { entidade: "os-marcadores" });
    expect(r.status).toBe(201);
    const id = r.json.id ?? r.json.item?.id;
    expect(id).toBeTruthy();
    const rep = await rota(COL, "POST", { nome: "  garantia ", cor: "#dc2626" }, { entidade: "os-marcadores" });
    expect(rep.status).toBe(409);
    expect(rep.json.campos?.nome).toBe("Já existe um marcador com esse nome.");
    expect((await rota(ITEM, "PATCH", { cor: "#2563eb" }, { entidade: "os-marcadores", id })).status).toBe(200);
    expect((await prisma.osMarcador.findUnique({ where: { id } })).cor).toBe("#2563eb");
    expect((await rota(COL, "POST", { nome: "VIP", cor: "#7c3aed" }, { entidade: "os-marcadores" })).status).toBe(201);
    const vip = await prisma.osMarcador.findFirst({ where: { empresaId: "e1", nome: "VIP" } });
    expect((await rota(ITEM, "PATCH", { nome: "GARANTIA" }, { entidade: "os-marcadores", id: vip.id })).status).toBe(409);
    const lista = await rota(COL, "GET", undefined, { entidade: "os-marcadores" });
    const nomes = (lista.json.itens ?? lista.json).map((m: { nome: string }) => m.nome);
    expect(nomes).toEqual(["Garantia", "VIP"]); // o "Garantia" da outra empresa não aparece
    // cor fora do padrão: 400
    expect((await rota(COL, "POST", { nome: "Ruim", cor: "azul" }, { entidade: "os-marcadores" })).status).toBe(400);
  });

  it("em uso numa OS: o impacto conta, excluir recusa (409, inative) e inativar tira da lista; reativar devolve", async () => {
    como();
    const g = await prisma.osMarcador.findFirst({ where: { empresaId: "e1", nome: "Garantia" } });
    await prisma.osMarcadorVinculo.create({ data: { ordemServicoId: "os1", marcadorId: g.id, empresaId: "e1" } });
    const imp = await rota(`${ITEM}/impacto`, "GET", undefined, { entidade: "os-marcadores", id: g.id });
    expect(imp.json.usos).toEqual([{ rotulo: "1 OS", total: 1 }]);
    const exc = await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "os-marcadores", id: g.id });
    expect(exc.status).toBe(409);
    expect(exc.json.erro).toBe("Em uso: 1 OS. Para tirar o marcador das novas escolhas, inative.");
    expect(await prisma.osMarcador.count({ where: { id: g.id } })).toBe(1);
    expect((await rota(ITEM, "DELETE", undefined, { entidade: "os-marcadores", id: g.id })).status).toBe(200);
    expect((await prisma.osMarcador.findUnique({ where: { id: g.id } })).ativo).toBe(false);
    // a OS segue marcada
    expect(await prisma.osMarcadorVinculo.count({ where: { marcadorId: g.id } })).toBe(1);
    expect((await rota(ITEM, "PATCH", { ativo: true }, { entidade: "os-marcadores", id: g.id })).status).toBe(200);
    expect((await prisma.osMarcador.findUnique({ where: { id: g.id } })).ativo).toBe(true);
  });

  it("sem uso: excluir apaga de vez; de outra empresa = 404; sem a permissão de Configurações = 403", async () => {
    como();
    const vip = await prisma.osMarcador.findFirst({ where: { empresaId: "e1", nome: "VIP" } });
    expect((await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "os-marcadores", id: "mE2" })).status).toBe(404);
    expect(await prisma.osMarcador.count({ where: { id: "mE2" } })).toBe(1);
    como(permissoesVazias(), "e1", "OPERADOR");
    expect((await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "os-marcadores", id: vip.id })).status).toBe(403);
    como();
    const r = await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "os-marcadores", id: vip.id });
    expect(r).toEqual({ status: 200, json: { ok: true } });
    expect(await prisma.osMarcador.count({ where: { id: vip.id } })).toBe(0);
  });

  it("um marcador inativo com o mesmo nome volta ao criar de novo (com a cor nova)", async () => {
    como();
    const g = await prisma.osMarcador.findFirst({ where: { empresaId: "e1", nome: "Garantia" } });
    await rota(ITEM, "DELETE", undefined, { entidade: "os-marcadores", id: g.id });
    const r = await rota(COL, "POST", { nome: "garantia", cor: "#0f766e" }, { entidade: "os-marcadores" });
    expect(r.status).toBe(201);
    const depois = await prisma.osMarcador.findUnique({ where: { id: g.id } });
    expect([depois.ativo, depois.cor, depois.nome]).toEqual([true, "#0f766e", "garantia"]);
    expect(await prisma.osMarcador.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("classificação: cria, repetida = 409, em uso numa atividade não exclui; sem uso, exclui; outro cadastro não se exclui (405)", async () => {
    como();
    const r = await rota(COL, "POST", { nome: "Preventiva mensal" }, { entidade: "classificacoes-atividade" });
    expect(r.status).toBe(201);
    const c = await prisma.classificacaoAtividade.findFirst({ where: { empresaId: "e1", nome: "Preventiva mensal" } });
    expect((await rota(COL, "POST", { nome: "PREVENTIVA MENSAL" }, { entidade: "classificacoes-atividade" })).json.campos?.nome).toBe("Já existe uma classificação com esse nome.");
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { classificacaoId: c.id } });
    const exc = await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "classificacoes-atividade", id: c.id });
    expect([exc.status, exc.json.erro]).toEqual([409, "Em uso: 1 atividade de OS. Para tirar a classificação das novas escolhas, inative."]);
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { classificacaoId: null } });
    expect((await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "classificacoes-atividade", id: c.id })).status).toBe(200);
    expect(await prisma.classificacaoAtividade.count({ where: { id: c.id } })).toBe(0);
    const cargo = await prisma.cargo.create({ data: { empresaId: "e1", nome: "Técnico" } });
    expect((await rota(`${ITEM}/excluir`, "POST", undefined, { entidade: "cargos", id: cargo.id })).status).toBe(405);
  });
});
