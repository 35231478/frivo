/**
 * Trocar por outro: o novo no lugar do antigo, com os planos e as OS futuras; o histórico fica com o antigo.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/trocar-equipamento-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_eq_troca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-24T12:00:00Z");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao.atual }));
vi.mock("@/lib/auth-portal", async (o) => ({ ...(await o<typeof import("@/lib/auth-portal")>()), getPortalSession: async () => null }));

describe.skipIf(!URL_PG)("trocar por outro (PostgreSQL real)", () => {
  let prisma: any;
  const chamar = async (id: string, corpo?: object) => {
    const m = await import("@/app/api/equipamentos/[id]/trocar/route");
    const ctx = { params: Promise.resolve({ id }) };
    const r = corpo ? await m.POST(new NextRequest("http://x/api", { method: "POST", body: JSON.stringify(corpo) }), ctx) : await m.GET(new NextRequest("http://x/api"), ctx);
    return { status: r.status, json: await r.json() };
  };
  const futuras = async (equipamentoId: string) => (await prisma.pmocExecucao.findMany({ where: { equipamentoId }, orderBy: { periodo: "asc" }, select: { ordemServico: { select: { numero: true } } } })).map((x: any) => x.ordemServico.numero);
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

  const NOVO = { marca: "Daikin", modelo: "FTX", numeroSerie: "D-1", patrimonio: "TAG 7", dataTroca: "2026-12-24", garantiaAte: "2027-12-24", motivo: "Compressor queimado" };

  it("quem sai sem marca, modelo nem nome (esperam a visita) fica pelo tipo no histórico do novo", async () => {
    await prisma.equipamento.update({ where: { id: "b" }, data: { nome: null, marca: "", modelo: "", numeroSerie: "B-9" } });
    const r = await chamar("b", NOVO);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const { trocasDoEquipamento } = await import("@/lib/equipamento/trocar-server");
    expect((await trocasDoEquipamento("e1", r.json.id)).noLugarDe).toEqual({ id: "b", rotulo: "Split · S/N B-9" });
    expect((await trocasDoEquipamento("e1", "b")).trocadoPor).toEqual({ id: r.json.id, rotulo: "Daikin FTX · S/N D-1" });
  });

  it("o novo entra nas mesmas OS futuras, o antigo fica inativo com o histórico dele", async () => {
    const pmoc = await plano();
    await feita("ANT-1", "c1", "sul", "a", "2026-03-10T15:00:00Z");
    const antes = await futuras("a"), vizinho = await futuras("b");
    expect(antes.length).toBeGreaterThan(0);
    const previa = await chamar("a");
    expect(previa.json).toEqual({ local: "Sul", avisos: ["O atual fica inativo, com o histórico dele. O novo começa sem histórico.", `O novo assume ${antes.length} OS futuras do Plano da Rede.`, "1 evaporadora ligada passa para o novo."] });
    const r = await chamar("a", NOVO);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.aviso).toBe(`${antes.length} OS futuras do Plano da Rede com o novo.`);
    const novo = r.json.id;
    // As mesmas OS (nenhuma cancelada, nenhuma nova), com o novo no lugar do antigo
    expect(await futuras(novo)).toEqual(antes);
    expect(await futuras("a")).toEqual([]);
    expect(await futuras("b")).toEqual(vizinho);
    expect(await prisma.ordemServico.count({ where: { status: "CANCELADA" } })).toBe(0);
    const [a, n, evap] = await Promise.all(["a", novo, "evap"].map((id) => prisma.equipamento.findUnique({ where: { id } })));
    expect(a.ativo).toBe(false);
    expect([n.ativo, n.unidadeId, n.marca, n.patrimonio, n.dataInstalacao.toISOString().slice(0, 10), n.garantiaAte.toISOString().slice(0, 10)]).toEqual([true, "sul", "Daikin", "TAG 7", "2026-12-24", "2027-12-24"]);
    expect(evap.ligadaAId).toBe(novo);
    expect(await prisma.pmocEquipamento.count({ where: { pmocId: pmoc, equipamentoId: novo } })).toBe(1);
    // O histórico não muda de dono
    const { carregarHistoricoEquipamento } = await import("@/lib/equipamento-historico");
    expect((await carregarHistoricoEquipamento("e1", "a")).map((e) => e.os.numero)).toEqual(["ANT-1"]);
    expect((await carregarHistoricoEquipamento("e1", novo)).filter((e) => e.status === "CONCLUIDA")).toEqual([]);
    const { trocasDoEquipamento } = await import("@/lib/equipamento/trocar-server");
    expect(await trocasDoEquipamento("e1", "a")).toEqual({ trocadoPor: { id: novo, rotulo: "a · Daikin FTX · S/N D-1" }, noLugarDe: null });
    expect(await trocasDoEquipamento("e1", novo)).toEqual({ trocadoPor: null, noLugarDe: { id: "a", rotulo: "a · LG S4" } });
    expect(await trocasDoEquipamento("e2", "a")).toEqual({ trocadoPor: null, noLugarDe: null });
  });

  it("o item do cronograma feito só para o antigo passa para o novo", async () => {
    const pmoc = await plano();
    await prisma.pmocCronograma.updateMany({ where: { pmocId: pmoc }, data: { equipamentoId: "a" } });
    const n = (await futuras("a")).length;
    const r = await chamar("a", NOVO);
    expect(r.status).toBe(201);
    expect((await prisma.pmocCronograma.findFirst({ where: { pmocId: pmoc } })).equipamentoId).toBe(r.json.id);
    expect((await futuras(r.json.id)).length).toBe(n);
    expect(await futuras("a")).toEqual([]);
  });

  it("dois cliques trocam uma vez; inativo, sem marca e sem permissão são recusados", async () => {
    const [x, y] = await Promise.all([chamar("a", NOVO), chamar("a", NOVO)]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(await prisma.equipamento.count({ where: { marca: "Daikin" } })).toBe(1);
    expect((await chamar("a", NOVO)).json.erro).toBe("Equipamento inativo. Reative para trocar.");
    expect((await chamar("b", { ...NOVO, marca: " " })).json.campos.marca).toBe("Informe a marca.");
    expect((await chamar("b", { ...NOVO, garantiaAte: "2026-01-01" })).status).toBe(400);
    expect((await chamar("nada", NOVO)).status).toBe(404);
    const dono = sessao.atual;
    sessao.atual = { user: { ...dono.user, role: "OPERADOR", permissoes: { equipamentos: { visualizar: true, criar: true } } } };
    expect((await chamar("b", NOVO)).status).toBe(403);
    sessao.atual = dono;
  });

  const etiqueta = async (equipamentoId: string | null, codigo = "QR-7") => prisma.qrcode.create({ data: { empresaId: "e1", codigo, tokenPublico: `tok-${codigo}`, equipamentoId } });
  const campos = async (id: string) => (await prisma.equipamentoAlteracao.findMany({ where: { equipamentoId: id } })).flatMap((l: any) => l.alteracoes).filter((x: any) => x.campo === "etiquetaQr").map((x: any) => x.para);

  it("a etiqueta QR passa para o novo só quando marcada, e fica escrita nas duas fichas", async () => {
    await prisma.qrcode.deleteMany({}); await etiqueta("a"); await etiqueta("b", "QR-8");
    expect((await chamar("a")).json.etiqueta).toBe("QR-7");
    const r = await chamar("a", { ...NOVO, levarEtiqueta: "QR-7" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect((await prisma.qrcode.findFirst({ where: { codigo: "QR-7" } })).equipamentoId).toBe(r.json.id);
    expect(await campos("a")).toEqual(["Passou para a"]);
    expect(await campos(r.json.id)).toEqual(["QR-7 (era de a, inativo)"]);
    // Desmarcada: continua no que saiu
    const s = await chamar("b", NOVO);
    expect(s.status).toBe(201);
    expect((await prisma.qrcode.findFirst({ where: { codigo: "QR-8" } })).equipamentoId).toBe("b");
  });

  it("trocado com visita marcada: quem lê a etiqueta vê o novo, o antigo não anuncia a visita e a OS avisa", async () => {
    await prisma.qrcode.deleteMany({}); await etiqueta("a");
    const quando = new Date("2027-01-20T12:00:00Z");
    await prisma.ordemServico.create({ data: { id: "M-1", empresaId: "e1", clienteId: "c1", unidadeId: "sul", equipamentoId: "a", numero: "M-1", descricao: "Corretiva", tipoOsId: "to", criadoPorId: "u1", status: "EM_ANDAMENTO",
      atividades: { create: { empresaId: "e1", titulo: "Corretiva", tipoOsId: "to", status: "AGENDADA", dataAgendada: quando, equipamentos: { create: { equipamentoId: "a" } } } } } });
    const qr = async () => { const { default: P } = await import("@/app/(publico)/qr/[token]/page"); return ((await P({ params: Promise.resolve({ token: "tok-QR-7" }) })) as any).props.dados; };
    expect((await qr()).proxima).toMatchObject({ tipo: "Preventiva" });
    const r = await chamar("a", { ...NOVO, levarEtiqueta: "QR-7" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    // A etiqueta abre o novo, ativo, sem a visita que ficou com o antigo
    const lido = await qr();
    expect([!!lido.inativo, lido.proxima, JSON.stringify(lido).includes("Daikin")]).toEqual([false, null, true]);
    const { carregarHistoricoEquipamento } = await import("@/lib/equipamento-historico"), { proximaVisita } = await import("@/lib/equipamentos/atendimentos"), { GET } = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/atendimento/route");
    const antigo = await prisma.equipamento.findUnique({ where: { id: "a" } }), doAntigo = await carregarHistoricoEquipamento("e1", "a");
    expect(doAntigo.map((e) => e.status)).toContain("AGENDADA");
    expect(proximaVisita(doAntigo, antigo.ativo, AGORA.getTime())).toBeUndefined();
    const visita = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: "M-1" } });
    const naOs = await (await GET(new NextRequest("http://x/api"), { params: Promise.resolve({ id: "M-1", atividadeId: visita.id }) })).json();
    expect(naOs.equipamentos.map((e: any) => [e.equipamentoId, e.inativo])).toEqual([["a", true]]);
  });

  it("etiqueta cancelada não aparece na prévia, e cancelada no meio desfaz a troca inteira", async () => {
    await prisma.qrcode.deleteMany({}); const q = await etiqueta("a");
    await prisma.qrcode.update({ where: { id: q.id }, data: { ativo: false, canceladoEm: new Date() } });
    expect((await chamar("a")).json).not.toHaveProperty("etiqueta");
    const r = await chamar("a", { ...NOVO, levarEtiqueta: "QR-7" });
    expect([r.status, r.json.erro]).toEqual([409, "A etiqueta QR-7 mudou. Abrir a troca de novo."]);
    expect((await prisma.equipamento.findUnique({ where: { id: "a" } })).ativo).toBe(true);
    expect(await prisma.equipamento.count({ where: { marca: "Daikin" } })).toBe(0);
  });

  it("a evaporadora nova herda o fluido do circuito; a máquina sozinha não", async () => {
    await prisma.equipamento.updateMany({ where: { id: { in: ["evap", "b"] } }, data: { fluido: "R-410A" } });
    const [evap, sozinha] = [await chamar("evap", NOVO), await chamar("b", { ...NOVO, numeroSerie: "D-2" })];
    expect((await prisma.equipamento.findUnique({ where: { id: evap.json.id } })).fluido).toBe("R-410A");
    expect((await prisma.equipamento.findUnique({ where: { id: sozinha.json.id } })).fluido).toBeNull();
  });
});
