/**
 * CALENDÁRIO — a gaveta da OS/visita (anotações de 01/12), no servidor de verdade (PostgreSQL real). Dados fictícios.
 *  - a visita "sem horário": o PATCH com `hora` desliga; sem `hora` (o arrastar) continua sem horário e no meio-dia;
 *    o painel de Atividades desliga só quando a HORA muda (mudar só o dia mantém);
 *  - o reagendar da visita leva junto a data prevista da OS (a última visita não cancelada);
 *  - o cronograma do PMOC gera a visita ao meio-dia de Brasília (15:00Z, como sempre) E marcada "sem horário";
 *  - GET /api/ordens/[id]/sugestao: o horário livre do técnico (com o deslocamento) e o prazo pela média do tipo
 *    (≥ 3 OS concluídas; senão o padrão do tipo); outra empresa = 404, sem "ordens › visualizar" = 403.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/calendario-e-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cal_e_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** 12/11/2026, 12:00 de Brasília: os dias usados abaixo (17/11, uma terça) estão no futuro */
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  os: "ordens/[id]", atividade: "ordens/[id]/atividades/[atividadeId]", sugestao: "ordens/[id]/sugestao",
  plano: "pmocs/[id]", cronograma: "pmocs/[id]/cronograma",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id: string; atividadeId?: string; corpo?: unknown; query?: string }) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id, atividadeId: op.atividadeId ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** 12:00 de Brasília do dia 17/11/2026 — o instante que o gerador grava */
const MEIO_DIA_17 = new Date("2026-11-17T15:00:00.000Z");

describe.skipIf(!URL_PG)("Calendário — sem horário, data prevista e sugestões (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.exemplo", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Exemplo (fictícia)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "45723174000110" },
    ] });
    // Dois locais a ~10 km (linha reta): 30 min de deslocamento a 30 km/h
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede", latitude: -22.9, longitude: -47.06 },
      { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Filial", latitude: -22.81, longitude: -47.06 },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Preventiva", prazoExecucaoDias: 4 },
      { id: "tX", empresaId: "e2", nome: "Preventiva da outra", prazoExecucaoDias: 9 },
    ] });
    await prisma.tecnico.create({ data: { id: "tRita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "tRita", telefone: "62900000000", competencias: { connect: [{ id: "t1" }] } } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.equipamento.create({ data: { id: "q1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome: "Split recepção" } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let osId: string, atividadeId: string;
  let seq = 0;
  const novaOs = async (data: Record<string, unknown>, atividade: Record<string, unknown> | null) => {
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-${++seq}`, clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", status: "AGENDADA", descricao: "Preventiva (fictícia)", ...data,
      ...(atividade ? { atividades: { create: { empresaId: "e1", tipoOsId: "t1", titulo: "Preventiva", tecnicoId: "tRita", ...atividade } } } : {}),
    }, include: { atividades: true } });
    return os;
  };
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    como();
    await prisma.pmoc.deleteMany({});
    await prisma.osHistorico.deleteMany({});
    await prisma.atividadeOs.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    // A visita do PMOC: só o dia (o meio-dia do gerador), marcada sem horário; a previsão no mesmo instante
    const os = await novaOs({ previsaoConclusao: MEIO_DIA_17 }, { dataAgendada: MEIO_DIA_17, semHorario: true });
    osId = os.id; atividadeId = os.atividades[0].id;
  });
  const visita = async (id = atividadeId) => prisma.atividadeOs.findUnique({ where: { id }, select: { dataAgendada: true, semHorario: true } });

  /* ───────── sem horário ───────── */
  it("o arrastar (PATCH sem hora): muda o dia, mantém o meio-dia e CONTINUA sem horário", async () => {
    const r = await chamar("os", "PATCH", { id: osId, corpo: { data: "2026-11-19", atividadeId } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const v = await visita();
    expect(v.dataAgendada.toISOString()).toBe("2026-11-19T15:00:00.000Z");
    expect(v.semHorario).toBe(true);
  });

  it("a gaveta com hora (PATCH com hora): a visita passa a ter hora marcada", async () => {
    expect((await chamar("os", "PATCH", { id: osId, corpo: { data: "2026-11-17", hora: "09:30", atividadeId } })).status).toBe(200);
    const v = await visita();
    expect(v.dataAgendada.toISOString()).toBe("2026-11-17T12:30:00.000Z");
    expect(v.semHorario).toBe(false);
  });

  it("o painel de Atividades: mudar só o DIA mantém sem horário; mudar a HORA desliga", async () => {
    let r = await chamar("atividade", "PUT", { id: osId, atividadeId, corpo: { dataAgendada: "2026-11-18T15:00:00.000Z" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await visita()).semHorario).toBe(true);
    r = await chamar("atividade", "PUT", { id: osId, atividadeId, corpo: { dataAgendada: "2026-11-18T11:00:00.000Z" } });
    expect(r.status).toBe(200);
    expect(await visita()).toEqual({ dataAgendada: new Date("2026-11-18T11:00:00.000Z"), semHorario: false });
  });

  /* ───────── a data prevista acompanha as visitas ───────── */
  it("reagendar a visita leva a data prevista junto (inclusive para antes): as duas não se separam mais", async () => {
    expect((await chamar("os", "PATCH", { id: osId, corpo: { data: "2026-11-24", hora: "10:00", atividadeId } })).status).toBe(200);
    let os = await prisma.ordemServico.findUnique({ where: { id: osId } });
    expect(os.previsaoConclusao.toISOString()).toBe("2026-11-24T13:00:00.000Z");
    expect((await chamar("os", "PATCH", { id: osId, corpo: { data: "2026-11-16", atividadeId } })).status).toBe(200);
    os = await prisma.ordemServico.findUnique({ where: { id: osId } });
    expect(os.previsaoConclusao.toISOString()).toBe("2026-11-16T13:00:00.000Z");
  });

  it("com duas visitas, a previsão é a ÚLTIMA (a cancelada não conta)", async () => {
    await prisma.atividadeOs.createMany({ data: [
      { empresaId: "e1", ordemServicoId: osId, titulo: "Volta", dataAgendada: new Date("2026-11-20T12:00:00.000Z") },
      { empresaId: "e1", ordemServicoId: osId, titulo: "Cancelada", status: "CANCELADA", dataAgendada: new Date("2026-12-20T12:00:00.000Z") },
    ] });
    expect((await chamar("os", "PATCH", { id: osId, corpo: { data: "2026-11-18", atividadeId } })).status).toBe(200);
    expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).previsaoConclusao.toISOString()).toBe("2026-11-20T12:00:00.000Z");
  });

  /* ───────── o gerador do PMOC ───────── */
  it("o cronograma do PMOC: a visita nasce na hora padrão da agenda (08:00 de Brasília, 11:00Z), COM horário (17/12)", async () => {
    const RT = { rtNome: "Eng. Teste (fictício)", rtCrea: "CREA-XX 000000", artNumero: "ART-FICT" };
    const pmoc = await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC fictício", status: "RASCUNHO", ...RT,
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
      equipamentos: { create: [{ equipamentoId: "q1" }] },
    } });
    const item = await chamar("cronograma", "POST", { id: pmoc.id, corpo: { tipoOsId: "t1", dataInicio: "2026-11-12", intervaloMeses: 6, diaExecucao: 25, fimSemana: "MANTER" } });
    expect(item.status, JSON.stringify(item.json)).toBe(201);
    const pub = await chamar("plano", "PUT", { id: pmoc.id, corpo: { nome: "PMOC fictício", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, status: "PUBLICADO" } });
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
    const geradas = await prisma.atividadeOs.findMany({ where: { ordemServico: { pmocExecucoes: { some: { pmocId: pmoc.id } } } }, orderBy: { dataAgendada: "asc" }, select: { dataAgendada: true, semHorario: true } });
    expect(geradas.length).toBeGreaterThan(0);
    for (const g of geradas) {
      expect(g.dataAgendada.toISOString().endsWith("T11:00:00.000Z")).toBe(true);
      expect(g.semHorario).toBe(false);
    }
  });

  /* ───────── as sugestões ───────── */
  const sugestao = (query: string, id = osId) => chamar("sugestao", "GET", { id, query });

  it("horário: dia livre = o começo do expediente (seg–sex 8h–18h, a jornada padrão)", async () => {
    const r = await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.hora.hora).toBe("08:00");
    expect(r.json.hora.motivo).toContain("primeiro horário livre do técnico no expediente (08:00–18:00)");
    // nada foi gravado: a visita continua sem horário
    expect((await visita()).semHorario).toBe(true);
  });

  it("horário: depois da outra visita da técnica (noutro local), contando o deslocamento", async () => {
    // A Rita tem uma visita às 08:00 (60 min) na Filial; esta é na Sede, ~10 km: 09:00 + 30 min
    await novaOs({ unidadeId: "u2" }, { dataAgendada: new Date("2026-11-17T11:00:00.000Z"), duracaoMin: 60 });
    const r = await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`);
    expect(r.json.hora.hora).toBe("09:30");
    expect(r.json.hora.motivo).toContain("+30 min de deslocamento");
  });

  it("horário: a outra visita SEM HORÁRIO não ocupa a manhã; domingo (sem expediente) não sugere", async () => {
    await novaOs({}, { dataAgendada: new Date("2026-11-17T11:00:00.000Z"), semHorario: true });
    expect((await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`)).json.hora.hora).toBe("08:00");
    expect((await sugestao(`atividadeId=${atividadeId}&data=2026-11-22`)).json.hora).toBeNull();
  });

  it("prazo: com menos de 3 OS concluídas do tipo, vale o padrão do tipo (4 dias)", async () => {
    for (let i = 0; i < 2; i++) await novaOs({ status: "CONCLUIDA", dataConclusao: new Date("2026-11-03T15:00:00.000Z") }, { status: "CONCLUIDA", dataAgendada: new Date("2026-11-02T12:00:00.000Z") });
    const r = await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`);
    expect(r.json.prazo).toMatchObject({ dias: 4, data: "2026-11-21" });
    expect(r.json.prazo.motivo).toContain("prazo padrão do tipo de OS: 4 dias");
  });

  it("prazo: com 3 ou mais, a média (arredondada para cima) a partir do primeiro dia de visita", async () => {
    const concluida = (de: string, ate: string) => novaOs({ status: "CONCLUIDA", dataConclusao: new Date(ate) }, { status: "CONCLUIDA", dataAgendada: new Date(de) });
    await concluida("2026-11-02T12:00:00.000Z", "2026-11-03T15:00:00.000Z"); // 1 dia
    await concluida("2026-11-02T12:00:00.000Z", "2026-11-04T15:00:00.000Z"); // 2 dias
    await concluida("2026-11-02T12:00:00.000Z", "2026-11-04T15:00:00.000Z"); // 2 dias → média 1,67 → 2
    const r = await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`);
    expect(r.json.prazo).toEqual({ dias: 2, data: "2026-11-19", motivo: "média de 2 dias em 3 OS deste tipo" });
  });

  it("prazo: OS da OUTRA empresa não entra na média", async () => {
    for (let i = 0; i < 3; i++) {
      await prisma.ordemServico.create({ data: {
        empresaId: "e2", numero: `X-${i}`, clienteId: "c2", criadoPorId: "uB", status: "CONCLUIDA", descricao: "x", dataConclusao: new Date("2026-11-10T15:00:00.000Z"),
        atividades: { create: { empresaId: "e2", tipoOsId: "t1", titulo: "x", status: "CONCLUIDA", dataAgendada: new Date("2026-11-02T12:00:00.000Z") } },
      } });
    }
    expect((await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`)).json.prazo.dias).toBe(4); // o padrão, não a média de 8 dias
  });

  it("a sugestão é da empresa: a OS da outra empresa é 404; sem 'ordens › visualizar' é 403; data inválida é 400", async () => {
    como(permissoesTotais(), "e2");
    expect((await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`)).status).toBe(404);
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await sugestao(`atividadeId=${atividadeId}&data=2026-11-17`)).status).toBe(403);
    como();
    expect((await sugestao(`atividadeId=${atividadeId}&data=2026-02-31`)).status).toBe(400);
  });

  it("a atividade de OUTRA OS não vaza: a sugestão de horário vem vazia", async () => {
    const outra = await novaOs({}, { dataAgendada: MEIO_DIA_17 });
    const r = await sugestao(`atividadeId=${outra.atividades[0].id}&data=2026-11-17`);
    expect(r.status).toBe(200);
    expect(r.json.hora).toBeNull();
  });
});
