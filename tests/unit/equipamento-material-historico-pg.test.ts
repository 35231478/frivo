/**
 * Peça, fluido e material na linha do tempo do equipamento (aba Atendimento) e nas Peças trocadas da Visão geral:
 * o marcado no equipamento e o sem marca quando a visita atendeu só ele; o tirado e o do vizinho ficam de fora.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/equipamento-material-historico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_eq_material_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao.atual }));

describe.skipIf(!URL_PG)("material no histórico do equipamento (PostgreSQL real)", () => {
  let prisma: any;
  const feita = (id: string, clienteId: string, unidadeId: string | null, equipamentoId: string, dia: string) => prisma.ordemServico.create({ data: {
    id, empresaId: "e1", clienteId, unidadeId, numero: id, descricao: "Limpeza", status: "CONCLUIDA", criadoPorId: "u1", criadoEm: new Date(dia), dataConclusao: new Date(dia),
    atividades: { create: { empresaId: "e1", titulo: "Limpeza", status: "CONCLUIDA", concluidaEm: new Date(dia), equipamentos: { create: { equipamentoId, feito: true, feitoEm: new Date(dia) } } } },
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Gabi", email: "g@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Rede Fictícia" }, { id: "c2", empresaId: "e1", nome: "Outro Fictício" }] });
    await prisma.unidade.createMany({ data: [["sul", "c1", "Sul"], ["norte", "c1", "Norte"], ["sede", "c2", "Sede"]].map(([id, clienteId, nome]) => ({ id, empresaId: "e1", clienteId, nome })) });
    await prisma.tipoOs.create({ data: { id: "to", empresaId: "e1", nome: "Preventiva" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    sessao.atual = { user: { id: "u1", name: "Gabi", empresaId: "e1", role: "ADMIN", permissoes: {} } };
  }, 240_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });


  it("mostra o fluido e a peça em cada visita, só os deste equipamento", async () => {
    const eq = (id: string) => ({ id, empresaId: "e1", unidadeId: "sul", tipo: "AR_CONDICIONADO_SPLIT" as const, marca: "Gélida", modelo: "G1", nome: id });
    await prisma.equipamento.createMany({ data: [eq("a"), eq("b")] });
    const recarga = await feita("R-1", "c1", "sul", "a", "2026-08-10T15:00:00Z"), dupla = await feita("D-1", "c1", "sul", "a", "2026-10-05T15:00:00Z");
    const [vRecarga, vDupla] = await Promise.all([recarga, dupla].map((o: any) => prisma.atividadeOs.findFirst({ where: { ordemServicoId: o.id } })));
    await prisma.atividadeEquipamento.create({ data: { atividadeId: vDupla.id, equipamentoId: "b", feito: true } });
    let n = 0;
    const material = (v: any, descricao: string, quantidade: number, unidade: string, extra: object = {}) => prisma.atividadeMaterial.create({ data: {
      empresaId: "e1", ordemServicoId: v.ordemServicoId, atividadeId: v.id, descricao, quantidade, unidade, clientId: `m${++n}`, criadoEm: new Date(Date.UTC(2026, 9, 5, 12, n)), ...extra,
    } });
    // Visita só do "a": o fluido sem marca é dele, e os dois lançamentos somam; o tirado não aparece
    await material(vRecarga, "Fluido R32", 0.4, "kg"); await material(vRecarga, "Fluido R32", 0.25, "kg", { equipamentoId: "a" }); await material(vRecarga, "Filtro", 1, "un", { equipamentoId: "a", removidoEm: new Date() });
    // Visita dos dois: o compressor é do "a", o motor é do "b" e a fita sem marca não é de nenhum
    await material(vDupla, "Compressor", 1, "un", { equipamentoId: "a" }); await material(vDupla, "Motor", 1, "un", { equipamentoId: "b" }); await material(vDupla, "Fita", 1, "un");
    const { carregarHistoricoEquipamento } = await import("@/lib/equipamento-historico");
    const doHistorico = async (id: string) => (await carregarHistoricoEquipamento("e1", id)).map((e) => [e.os.numero, (e.materiais ?? []).map((m) => `${m.quantidade} ${m.unidade} ${m.descricao}`)]);
    expect(await doHistorico("a")).toEqual([["D-1", ["1 un Compressor"]], ["R-1", ["0.65 kg Fluido R32"]]]);
    expect(await doHistorico("b")).toEqual([["D-1", ["1 un Motor"]]]);
    const { fichasDeEquipamentos } = await import("@/lib/execucao/ficha-equipamento");
    const pecas = (await fichasDeEquipamentos("e1", ["a"], { foraDaAtividade: null, esconderValores: true, quem: { role: "ADMIN", permissoes: {} } as any })).a.pecas.map((p: any) => p.descricao);
    expect(pecas.sort()).toEqual(["Compressor", "Fluido R32", "Fluido R32"]);
  });
});
