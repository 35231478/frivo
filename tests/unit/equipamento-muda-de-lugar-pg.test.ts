/**
 * Equipamento que muda de local ou de cliente: o histórico, as preventivas futuras, a garantia e as unidades ligadas.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/equipamento-muda-de-lugar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { localDoTexto, localEm } from "@/lib/equipamento/mudanca";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_eq_muda_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-24T12:00:00Z");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao.atual }));

describe("onde estava em cada data (puro)", () => {
  const d = (s: string) => new Date(s);
  const m = [{ em: d("2026-06-01"), de: "Rede · Norte" }, { em: d("2026-03-01"), de: "Rede · Sul · Anexo" }];
  it("vale o local de antes da primeira mudança depois da data", () => {
    expect(localEm(m, d("2026-01-10"))).toBe("Rede · Sul · Anexo");
    expect(localEm(m, d("2026-04-10"))).toBe("Rede · Norte");
    expect(localEm(m, d("2026-07-10"))).toBeNull();
    expect(localDoTexto("Rede · Sul · Anexo")).toBe("Sul · Anexo");
    expect(localDoTexto("Sul")).toBe("Sul");
  });
});

describe.skipIf(!URL_PG)("equipamento muda de lugar (PostgreSQL real)", () => {
  let prisma: any;
  const mudar = async (id: string, unidadeId: string) => {
    const { PUT } = await import("@/app/api/equipamentos/[id]/route");
    const r = await PUT(new NextRequest("http://x/api", { method: "PUT", body: JSON.stringify({ unidadeId, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit", marca: "LG", modelo: "S4", nome: id, fotos: [] }) }), { params: Promise.resolve({ id }) });
    const j = await r.json();
    expect(r.status, JSON.stringify(j)).toBe(200);
    return j.pmoc as string | null;
  };
  const avisos = async (id: string, unidadeId: string) => {
    const { GET } = await import("@/app/api/equipamentos/[id]/mudanca/route");
    const r = await GET(new NextRequest(`http://x/api?unidadeId=${unidadeId}`), { params: Promise.resolve({ id }) });
    return { status: r.status, avisos: (await r.json()).avisos };
  };
  const futuras = async (equipamentoId: string) => (await prisma.pmocExecucao.findMany({ where: { equipamentoId }, select: { ordemServico: { select: { unidadeId: true, status: true } } } })).map((x: any) => `${x.ordemServico.unidadeId} ${x.ordemServico.status}`);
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
  afterAll(async () => { vi.useRealTimers(); await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({}); await prisma.equipamento.deleteMany({});
    const eq = (id: string, unidadeId: string, ligadaAId?: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit", marca: "LG", modelo: "S4", nome: id, ligadaAId });
    await prisma.equipamento.create({ data: eq("a", "sul") });
    await prisma.equipamento.createMany({ data: [eq("b", "sul"), eq("evap", "sul", "a")] });
  });
  const plano = async () => {
    const p = await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: "c1", unidadeId: "sul", nome: "Plano da Rede", status: "PUBLICADO", rtNome: "RT Fictício", rtCrea: "CREA 0", artNumero: "ART 0",
      dataInicio: new Date("2026-12-01"), dataExpiracao: new Date("2027-03-31"), equipamentos: { create: [{ equipamentoId: "a" }, { equipamentoId: "b" }] },
    }, select: { id: true } });
    await prisma.pmocCronograma.create({ data: { pmocId: p.id, tipoOsId: "to", dataInicio: new Date("2027-01-10"), intervaloMeses: 1, diaExecucao: 10, fimSemana: "MANTER" } });
    const { executarCronograma } = await import("@/lib/pmoc-cronograma-server");
    await executarCronograma(p.id, { empresaId: "e1", usuarioId: "u1", podeCancelarOs: true } as any, "criar");
    return p.id;
  };

  it("outro local do mesmo cliente: as preventivas futuras passam para o local novo, e as do vizinho ficam", async () => {
    await plano();
    const n = (await futuras("a")).length;
    expect(n).toBeGreaterThan(0);
    expect((await avisos("a", "norte")).avisos).toEqual([`Leva ${n} OS futuras do Plano da Rede para o novo local.`, "1 evaporadora ligada continua em outro local. Conferir a ligação."]);
    expect((await avisos("a", "sul")).avisos).toEqual([]);
    expect(await mudar("a", "norte")).toBe(`${n} OS futuras do Plano da Rede no novo local.`);
    expect(await futuras("a")).toEqual(Array(n).fill("norte AGENDADA"));
    expect(await futuras("b")).toEqual(Array(n).fill("sul AGENDADA"));
    // Salvar de novo sem mudar o local não mexe em nada
    expect(await mudar("a", "norte")).toBeNull();
    expect((await futuras("a")).length).toBe(n);
  });

  it("a evaporadora que muda de local sozinha avisa em que local ficou a unidade externa, e a ligação não se desfaz", async () => {
    expect((await avisos("evap", "norte")).avisos).toEqual(["Continua ligada à unidade externa a, em Sul. Conferir a ligação."]);
    await mudar("a", "norte");
    // Indo para o local da externa, nada a conferir
    expect((await avisos("evap", "norte")).avisos).toEqual([]);
    expect((await prisma.equipamento.findUnique({ where: { id: "evap" } })).ligadaAId).toBe("a");
  });

  it("outro cliente: sai das futuras, solta as evaporadoras que ficaram e o histórico guarda os dois lados", async () => {
    await plano();
    const n = (await futuras("a")).length;
    expect((await avisos("a", "sede")).avisos).toEqual([`Sai de ${n} OS futuras do Plano da Rede.`, "1 evaporadora deixa de estar ligada a esta unidade externa."]);
    expect(await mudar("a", "sede")).toBe(`Saiu de ${n} OS futuras do Plano da Rede. 1 evaporadora deixou de estar ligada.`);
    expect(await futuras("a")).toEqual([]);
    expect((await prisma.equipamento.findUnique({ where: { id: "evap" } })).ligadaAId).toBeNull();
    const h = await prisma.equipamentoAlteracao.findMany({ where: { equipamentoId: { in: ["a", "evap"] } }, orderBy: { criadoEm: "asc" } });
    expect(h.map((x: any) => x.alteracoes.map((y: any) => `${y.rotulo}: ${y.de} > ${y.para}`))).toEqual([["Local: Rede Fictícia · Sul > Outro Fictício · Sede"], ["Ligada a: a > null"]]);
    // A ficha dele no app não mostra o plano do cliente antigo como vigente
    const { avisosDaMudanca } = await import("@/lib/equipamento/mudanca-server");
    expect(await avisosDaMudanca("e2", "a", "sul")).toBeNull();
  });

  it("a linha do tempo diz onde foi cada OS, e o relatório antigo não mostra o endereço novo", async () => {
    await feita("OS-1", "c1", "sul", "a", "2026-03-10T15:00:00Z");
    await feita("OS-2", "c1", null, "a", "2026-12-20T15:00:00Z");
    expect((await avisos("a", "sede")).avisos[0]).toBe("2 OS concluídas continuam em Sul, e o histórico segue nesta ficha.");
    await mudar("a", "sede");
    // A data da mudança nasce no relógio do banco: sem fixar, depois de 27/12 a OS-3 ficava antes da mudança
    await prisma.equipamentoAlteracao.updateMany({ where: { equipamentoId: "a" }, data: { criadoEm: AGORA } });
    vi.setSystemTime(new Date("2026-12-28T12:00:00Z"));
    await feita("OS-3", "c2", "sede", "a", "2026-12-27T15:00:00Z");
    const { carregarHistoricoEquipamento } = await import("@/lib/equipamento-historico");
    expect((await carregarHistoricoEquipamento("e1", "a")).map((e) => [e.os.numero, e.onde])).toEqual([["OS-3", null], ["OS-2", "Rede Fictícia · Sul"], ["OS-1", "Rede Fictícia · Sul"]]);
    const { carregarOsParaRelatorio } = await import("@/lib/relatorio-os/dados");
    const local = async (id: string) => ((await carregarOsParaRelatorio(id, "e1", { fotos: "referencia" })) as any).atividades[0].equipamentos[0].equipamento.unidade?.nome;
    expect([await local("OS-1"), await local("OS-2"), await local("OS-3")]).toEqual(["Sul", "Sul", "Sede"]);
    // Sem o registro da mudança (cadastro antigo): o relatório do cliente antigo usa o local da própria OS, ou nenhum
    await prisma.equipamentoAlteracao.deleteMany({});
    expect([await local("OS-1"), await local("OS-2")]).toEqual(["Sul", undefined]);
  });

  it("o serviço feito para o cliente antigo não dá garantia ao novo", async () => {
    await feita("OS-1", "c1", "sul", "a", "2026-12-10T15:00:00Z");
    const { servicoAnterior } = await import("@/lib/garantia/servidor");
    expect((await servicoAnterior("e1", { equipamentoIds: ["a"] }))?.osId).toBe("OS-1");
    await mudar("a", "norte");
    expect((await servicoAnterior("e1", { equipamentoIds: ["a"], unidadeId: "norte" }))?.osId).toBe("OS-1");
    await mudar("a", "sede");
    expect(await servicoAnterior("e1", { equipamentoIds: ["a"] })).toBeNull();
    expect(await servicoAnterior("e1", { equipamentoIds: ["a"], clienteId: "c2" })).toBeNull();
  });
});
