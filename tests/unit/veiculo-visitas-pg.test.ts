/**
 * VEÍCULO QUEBROU NO MEIO DO DIA (app/api/veiculos/[id]/visitas): as visitas marcadas com ele passam para outro de uma vez.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/veiculo-visitas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { chaveDiaBR } from "@/lib/fuso";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_veic_visitas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

const pedir = async (metodo: "GET" | "POST", id: string, corpo?: unknown) => {
  const mod = await import("@/app/api/veiculos/[id]/visitas/route");
  const req = new NextRequest(`http://localhost/api/veiculos/${id}/visitas`, { method: metodo, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
};

describe.skipIf(!URL_PG)("Veículo quebrou — passar as visitas para outro (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uAnaCampo", empresaId: "e1", nome: "Ana Campo", email: "tana@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uAnaE2", empresaId: "e2", nome: "Ana de outra", email: "tAna@exemplo.test ", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "tPrev", empresaId: "e1", nome: "Preventiva" }, { id: "tOut", empresaId: "e2", nome: "Preventiva" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}, empresaId = "e1") =>
      prisma.tecnico.create({ data: { id, empresaId, nome, cpf: id, telefone: "1", email: `${id}@exemplo.test`, ...(empresaId === "e1" && { competencias: { connect: [{ id: "tPrev" }] } }), ...extra } });
    await tec("tAna", "Ana Campo");
    await tec("tBia", "Bia Campo");
    await tec("tCaio", "Caio Sem Competência", { competencias: { connect: [] } });
    await tec("tFora", "Fora", {}, "e2");
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Santa Clara", cpfCnpj: "1", email: "contato@santaclara.test" },
      { id: "c2", empresaId: "e1", nome: "Obra Sem E-mail", cpfCnpj: "2", emailReceberOs: false },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra", cpfCnpj: "3" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Obra" },
      { id: "unX", empresaId: "e2", clienteId: "cX", nome: "Sede" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });


  it("lista de hoje em diante sem as iniciadas; troca numa vez, com Histórico, e marca Em manutenção; empresa e permissão", async () => {
    como();
    const vei = (id: string, placa: string, extra: object = {}) => prisma.veiculo.create({ data: { id, empresaId: "e1", placa, modelo: "Fiorino", tipo: "CARRO", ...extra } });
    await vei("v1", "AAA1A11"); await vei("v2", "BBB2B22"); await vei("v3", "CCC3C33"); await vei("v4", "DDD4D44", { status: "MANUTENCAO" });
    await vei("vX", "XXX9X99", { empresaId: "e2" });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uB", status: "AGENDADA", descricao: "x" } });
    const hoje = chaveDiaBR(new Date()), amanha = chaveDiaBR(new Date(Date.now() + 86_400_000));
    const visita = async (dia: string, hora: string, extra: object = {}) => (await prisma.atividadeOs.create({ data: {
      empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", tipoOsId: "tPrev", tecnicoId: "tAna", veiculoId: "v1", dataAgendada: new Date(`${dia}T${hora}:00-03:00`), ...extra } })).id as string;
    const a = await visita(hoje, "09:00"), b = await visita(hoje, "14:00"), c = await visita(amanha, "09:00");
    const comecou = await visita(hoje, "08:00", { status: "EM_ANDAMENTO" });
    await visita(hoje, "10:00", { veiculoId: "v2" });

    const g = await pedir("GET", "v1");
    expect(g.json.visitas.map((v: any) => [v.id, v.hoje])).toEqual([[a, true], [b, true], [c, false]]);
    expect(g.json.veiculos.map((v: any) => [v.id, v.hoje])).toEqual([["v3", 0], ["v2", 1]]); // o livre antes; sem o em manutenção e sem o de outra empresa

    expect((await pedir("POST", "v1", { para: "v4", ids: [a] })).status).toBe(400);
    expect((await pedir("POST", "v1", { para: "vX", ids: [a] })).status).toBe(400);
    const p = await pedir("POST", "v1", { para: "v3", ids: [a, b, comecou], manutencao: true });
    expect(p.json).toEqual({ trocadas: 2, ficaram: 1 });
    const de = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id } })).veiculoId;
    expect([await de(a), await de(b), await de(c), await de(comecou)]).toEqual(["v3", "v3", "v1", "v1"]);
    expect((await prisma.veiculo.findUnique({ where: { id: "v1" } })).status).toBe("MANUTENCAO");
    const h = await prisma.osHistorico.findMany({ where: { ordemServicoId: os.id } });
    expect(h).toHaveLength(2);
    expect(h[0].alteracoes).toMatchObject({ mudancas: [{ campo: "Veículo", antes: "AAA1A11", depois: "CCC3C33" }] });

    // Quem edita OS sem gerenciar veículos troca, mas não muda o status; "Ver só os próprios" não alcança a OS dos outros
    como(montarPermissoes({ ordens: ["visualizar", "editar"] }));
    expect((await pedir("POST", "v1", { para: "v2", ids: [c], manutencao: true })).status).toBe(403);
    como(montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"] }));
    expect((await pedir("GET", "v1")).json.visitas).toEqual([]);
    expect((await pedir("POST", "v1", { para: "v2", ids: [c] })).json).toEqual({ trocadas: 0, ficaram: 1 });
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await pedir("GET", "v1")).status).toBe(403);
    como(permissoesTotais(), "e2", "uB");
    expect((await pedir("GET", "v1")).status).toBe(404);
  });
});
