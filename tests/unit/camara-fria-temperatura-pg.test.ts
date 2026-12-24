/**
 * Câmara fria com a faixa no cadastro (24/12), rotas reais e PostgreSQL real (dados fictícios): o escritório grava a
 * faixa; a medição do app fora dela fica marcada (a do escritório também); a OS conclui do mesmo jeito.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_camara_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "j@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("câmara fria: a faixa do cadastro (PostgreSQL real)", () => {
  let prisma: any;
  const sync = async (tipo: string, dados: unknown, extra: Record<string, unknown> = {}) => {
    comoTecnico();
    return (await chamar("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo, atividadeId: "a1", em: new Date().toISOString(), dados, ...extra }] })).json.resultados[0];
  };
  const medir = (equipamentoId: string, itemId: string, valor: number) => sync("resposta", { valor }, { equipamentoId, itemId });
  const salvar = (corpo: Record<string, unknown>) => { comoEscritorio(); return chamar("equipamentos/[id]", "PUT", { id: "cam1" }, { unidadeId: "un1", tipo: "CAMARA_FRIA", marca: "Elgin", modelo: "C1", ...corpo }); };
  const resposta = async (equipamentoId: string, itemId: string) => {
    const r = await prisma.checklistResposta.findFirst({ where: { equipamentoId, itemId } });
    return [r.valor.toNumber(), r.faixaMin?.toNumber() ?? null, r.faixaMax?.toNumber() ?? null, r.foraDaFaixa];
  };

  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "equipamentos/[id]"].map((x) => import(/* @vite-ignore */ `@/app/api/${x}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [{ id: "uT", empresaId: "e1", nome: "João", email: "j@x.com", senha: "x", role: "TECNICO" }, { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "j@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado (fictício)", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tCam", empresaId: "e1", nome: "Câmara fria", chaveEnum: "CAMARA_FRIA" } });
    await prisma.checklistTipoItem.createMany({ data: ["Temperatura da câmara ao chegar", "Setpoint da câmara", "Temperatura da câmara ao sair"].map((texto, i) => ({ id: `i${i + 1}`, empresaId: "e1", tipoEquipamentoId: "tCam", texto, tipoResposta: "MEDICAO", unidade: "°C", ordem: i + 1 })) });
    await prisma.equipamento.createMany({ data: ["cam1", "cam2"].map((id) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "CAMARA_FRIA", tipoEquipamentoId: "tCam", marca: "Elgin", modelo: "C1", nome: id })) });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 600_000) } });
    await prisma.atividadeEquipamento.createMany({ data: ["cam1", "cam2"].map((equipamentoId) => ({ atividadeId: "a1", equipamentoId })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o cadastro grava a faixa, recusa a trocada e registra no histórico; quem não manda não apaga", async () => {
    expect((await salvar({ temperaturaMin: "-18", temperaturaMax: "-22" })).json.erro).toBe("A temperatura máxima deve ser maior que a mínima.");
    expect((await salvar({ temperaturaMin: "frio" })).status).toBe(400);
    expect((await salvar({ temperaturaMin: "-22", temperaturaMax: "-18" })).status).toBe(200);
    expect((await salvar({ fluido: "R404A" })).status).toBe(200);
    expect(await prisma.equipamento.findUnique({ where: { id: "cam1" }, select: { temperaturaMin: true, temperaturaMax: true } })).toEqual({ temperaturaMin: -22, temperaturaMax: -18 });
    const h = await prisma.equipamentoAlteracao.findMany({ where: { equipamentoId: "cam1" } });
    expect(JSON.stringify(h)).toContain("Temperatura máxima (°C)");
  });

  it("a medição do app fora da faixa DELA fica marcada; a outra câmara, sem faixa, não; o ajuste do controlador também não", async () => {
    const { carregarExecucao } = await import("@/lib/execucao/dados");
    const x = await carregarExecucao("e1", "os1", "a1");
    const itens = (id: string) => x!.equipamentos.find((e) => e.equipamento.id === id)!.itens.map((i) => [i.valorMin, i.valorMax]);
    expect(itens("cam1")).toEqual([[-22, -18], [null, null], [-22, -18]]);
    expect(itens("cam2")).toEqual([[null, null], [null, null], [null, null]]);
    for (const [e, i, v] of [["cam1", "i1", -8], ["cam1", "i2", 4], ["cam1", "i3", -20], ["cam2", "i1", -8]] as const) expect((await medir(e, i, v)).ok).toBe(true);
    expect(await resposta("cam1", "i1")).toEqual([-8, -22, -18, true]);
    expect(await resposta("cam1", "i2")).toEqual([4, null, null, false]);
    expect(await resposta("cam1", "i3")).toEqual([-20, -22, -18, false]);
    expect(await resposta("cam2", "i1")).toEqual([-8, null, null, false]);
  });

  it("com temperatura alta, a OS conclui do mesmo jeito", async () => {
    for (const [e, i, v] of [["cam1", "i3", -5], ["cam2", "i2", -20], ["cam2", "i3", -20]] as const) expect((await medir(e, i, v)).ok).toBe(true);
    const r = await sync("concluir", { resumo: "Resistência do degelo trocada." });
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    expect((await prisma.atividadeOs.findUnique({ where: { id: "a1" } })).status).toBe("CONCLUIDA");
  });
});
