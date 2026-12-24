/**
 * Cada tipo de serviço: a OS de VRF com 1 condensadora e 2 evaporadoras, PostgreSQL real, pelas rotas e pela fila do app:
 *  - cada unidade abre só com os itens dela (retrato do app, inclusive para vincular sem sinal), e a contagem do que falta
 *    segue a mesma lista;
 *  - "Tudo normal" não marca na evaporadora o item da condensadora;
 *  - o desempenho não cobra da evaporadora a medição do compressor;
 *  - o split sem ligação no cadastro segue com a lista inteira.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lado_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

async function chamar(mod: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const m = await import(/* @vite-ignore */ `@/app/api/${mod}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const r: Response = await m[metodo](req, { params: Promise.resolve(params) });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const ITENS: [string, string, string?][] = [
  ["fil", "Limpeza dos filtros de ar"], ["ser", "Limpeza da serpentina condensadora"], ["iso", "Estado do isolamento térmico das tubulações"],
  ["cor", "Corrente do compressor", "A"], ["ins", "Temperatura de insuflamento", "°C"],
];
async function sync(operacoes: unknown[]) {
  comoTecnico();
  const { POST } = await import("@/app/api/tecnico/sync/route");
  const res = await POST(new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) }));
  return (await res.json()).resultados as { ok: boolean; status?: number; erro?: string }[];
}
const op = (atividadeId: string, tipo: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });

describe.skipIf(!URL_PG)("checklist da interna e da externa (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teV", empresaId: "e1", nome: "VRF/VRV", chaveEnum: "VRF" } });
    await prisma.tipoOs.create({ data: { id: "toPrev", empresaId: "e1", nome: "Preventiva", etapasEquipamento: "ANTES_DEPOIS", checklistGeral: true } });
    await prisma.checklistTipoItem.createMany({ data: ITENS.map(([id, texto, unidade], ordem) => ({ id, empresaId: "e1", tipoEquipamentoId: "teV", texto, ordem, ...(unidade && { tipoResposta: "MEDICAO", unidade }) })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel (fictício)", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    const eq = (id: string, ligadaAId: string | null = null) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "VRF", tipoEquipamentoId: "teV", marca: "X", modelo: "Y", nome: id, ligadaAId });
    await prisma.equipamento.create({ data: eq("cond") });
    await prisma.equipamento.createMany({ data: [eq("ev1", "cond"), eq("ev2", "cond"), eq("solta")] });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "t1", tipoOsId: "toPrev", status: "EM_ANDAMENTO", iniciadaEm: new Date(), dataAgendada: new Date() } });
    await prisma.atividadeEquipamento.createMany({ data: ["cond", "ev1", "solta"].map((equipamentoId) => ({ atividadeId: "a1", equipamentoId })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const retrato = async () => { comoTecnico(); const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" }); expect(r.status).toBe(200); return r.json; };
  const ids = (r: any, id: string) => r.execucao.equipamentos.find((e: any) => e.equipamento.id === id).itens.map((i: any) => i.id).sort();

  it("cada unidade abre com os itens dela; a que não tem ligação, com todos", async () => {
    const r = await retrato();
    expect(ids(r, "ev1")).toEqual(["fil", "ins", "iso"]);
    expect(ids(r, "cond")).toEqual(["cor", "iso", "ser"]);
    expect(ids(r, "solta")).toEqual(["cor", "fil", "ins", "iso", "ser"]);
  });
  it("vincular sem sinal já abre a evaporadora com os itens dela", async () => {
    const r = await retrato();
    const { aplicar } = await import("@/lib/tecnico/offline/estado");
    const x = aplicar(r, r.execucao, { id: "o1", tipo: "vincular", atividadeId: "a1", em: new Date().toISOString(), equipamentoIds: ["ev2"] } as any);
    expect(x.equipamentos.find((e) => e.equipamento.id === "ev2")!.itens.map((i) => i.id).sort()).toEqual(["fil", "ins", "iso"]);
  });
  it("Tudo normal marca só os itens da unidade, e o desempenho não cobra o compressor da evaporadora", async () => {
    const res = await sync([op("a1", "tudoOk", { equipamentoId: "ev1" }), op("a1", "resposta", { equipamentoId: "ev1", itemId: "ins", dados: { valor: 12, unidade: "°C" } })]);
    expect(res.map((r) => r.ok)).toEqual([true, true]);
    const gravadas = await prisma.checklistResposta.findMany({ where: { atividadeId: "a1", equipamentoId: "ev1" }, select: { itemId: true } });
    expect(gravadas.map((g: any) => g.itemId).sort()).toEqual(["fil", "ins", "iso"]);
    const { relatoriosDasAtividades } = await import("@/lib/desempenho/medicao-server");
    const m = await relatoriosDasAtividades("e1", [{ id: "a1", tipoOsId: "toPrev", concluidaEm: new Date() }]);
    expect(m.get("a1")!.find((e) => e.equipamentoId === "ev1")!.completo).toBe(true);
  });
  it("a resposta já dada num item da outra unidade continua à vista", async () => {
    await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: "a1", equipamentoId: "ev1", itemId: "ser", textoItem: "x", status: "OK", respondidoPorId: "uT", respondidoEm: new Date() } });
    expect(ids(await retrato(), "ev1")).toEqual(["fil", "ins", "iso", "ser"]);
  });
});
