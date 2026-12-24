/**
 * O DIA DE QUEM DESPACHA, na Agenda, com PostgreSQL real:
 *  - dois despachantes: a tela velha é recusada (antes, o segundo arrasto desfazia o primeiro sem aviso) e, ao mesmo tempo,
 *    duas visitas no mesmo horário da mesma equipe não passam as duas (antes passavam em 2 de 8 tentativas);
 *  - visão Dia: hora, equipe (com o veículo dela) e duração; conflito pergunta; sem equipe apta recusa; permissão e empresa;
 *  - a versão muda quando a visita muda; o aviso de conflito da Nova OS.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/despacho-agenda-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_desp_agenda_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const DIA = "2027-01-12", OUTRO = "2027-01-13";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);
const pedido = (url: string, method = "GET", corpo?: unknown) => new NextRequest(`http://localhost${url}`, { method, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) });
const ler = async (r: Response) => ({ status: r.status, json: await r.json().catch(() => null) });
const mover = async (c: Record<string, unknown>) => ler(await (await import("@/app/api/calendario/mover/route")).POST(pedido("/api/calendario/mover", "POST", c)));
const arrastar = async (id: string, c: Record<string, unknown>) => ler(await (await import("@/app/api/ordens/[id]/route")).PATCH(pedido(`/api/ordens/${id}`, "PATCH", c), { params: Promise.resolve({ id }) }));
const versao = async (de = DIA, ate = DIA) => ler(await (await import("@/app/api/calendario/versao/route")).GET(pedido(`/api/calendario/versao?de=${de}&ate=${ate}`)));

describe.skipIf(!URL_PG)("Despacho na Agenda (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.tipoOs.create({ data: { id: "tp", empresaId: "e1", nome: "Preventiva" } });
    const tec = (id: string, apto = true) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome: `Técnico ${id}`, cpf: id, telefone: "1", ...(apto && { competencias: { connect: [{ id: "tp" }] } }) } });
    for (const id of ["a1", "a2", "b1", "b2"]) await tec(id);
    await tec("c1", false);
    const eq = (id: string, nome: string, membros: string[], liderId: string) => prisma.equipe.create({ data: { id, empresaId: "e1", nome, liderId, membros: { connect: membros.map((m) => ({ id: m })) } } });
    await eq("A", "Equipe A", ["a1", "a2"], "a1"); await eq("B", "Equipe B", ["b1", "b2"], "b2"); await eq("C", "Equipe C", ["c1"], "c1");
    await prisma.veiculo.createMany({ data: [{ id: "vA", empresaId: "e1", placa: "AAA0A00", modelo: "Furgão", equipeId: "A" }, { id: "vB", empresaId: "e1", placa: "BBB0B00", modelo: "Furgão", equipeId: "B" }] });
    await prisma.cliente.create({ data: { id: "c", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const visita = async (id: string, hora: string, dia = DIA) => {
    await prisma.ordemServico.create({ data: { id: `os${id}`, empresaId: "e1", numero: `OS-${id}`, clienteId: "c", criadoPorId: "uA", status: "AGENDADA", descricao: "x", previsaoConclusao: br(hora, dia) } });
    await prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId: `os${id}`, tipoOsId: "tp", titulo: "Visita", dataAgendada: br(hora, dia), duracaoMin: 60, tecnicoId: "a1", equipeId: "A", veiculoId: "vA", tecnicosEquipe: { create: [{ tecnicoId: "a2" }] }, equipes: { create: [{ equipeId: "A" }] } } });
  };
  const gravada = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, include: { tecnicosEquipe: true, equipes: true } });
  const historico = async (id: string) => (await prisma.osHistorico.findMany({ where: { ordemServicoId: `os${id}` }, orderBy: { criadoEm: "desc" } }))[0];
  beforeEach(async () => {
    await prisma.ordemServico.deleteMany({});
    como();
    await visita("1", "08:00"); await visita("2", "08:00", OUTRO);
  });

  it("a versão do dia enxerga a visita em andamento que veio de outro dia", async () => {
    await prisma.atividadeOs.update({ where: { id: "2" }, data: { status: "EM_ANDAMENTO", iniciadaEm: br("08:00", OUTRO) } });
    const antes = (await versao()).json.versao;
    await prisma.atividadeOs.update({ where: { id: "2" }, data: { status: "CONCLUIDA", concluidaEm: br("09:00", OUTRO) } });
    expect((await versao()).json.versao).not.toBe(antes);
  });

  it("quem está fora no dia vem com o motivo só quando a tela informa o dia", async () => {
    const { tecnicosDaOperacao } = await import("@/lib/operacao/atividades-do-dia-server");
    await prisma.tecnico.update({ where: { id: "b1" }, data: { statusColaborador: "FERIAS" } });
    try {
      const de = async (dia?: string) => (await tecnicosDaOperacao("e1", [], false, dia)).tecnicos.map((t: any) => [t.id, t.ausencia]);
      expect(await de(DIA)).toEqual([["a1", null], ["a2", null], ["b1", "férias"], ["b2", null], ["c1", null]]);
      expect((await de()).every(([, a]) => a === undefined)).toBe(true);
    } finally { await prisma.tecnico.update({ where: { id: "b1" }, data: { statusColaborador: "ATIVO" } }); }
  });

  it("Mês e Semana: quem arrasta com a tela velha recebe MUDOU e a mudança do outro fica", async () => {
    const naTela = { dia: DIA, hora: "08:00" };
    expect((await arrastar("os1", { data: "2027-01-20", atividadeId: "1", naTela })).status).toBe(200);
    expect(await arrastar("os1", { data: "2027-01-21", atividadeId: "1", naTela })).toMatchObject({ status: 409, json: { codigo: "MUDOU" } });
    expect((await gravada("1")).dataAgendada).toEqual(br("08:00", "2027-01-20"));
  });

  it("dois despachantes ao mesmo tempo no mesmo horário da equipe: só um passa sem confirmar", async () => {
    for (let i = 0; i < 6; i++) {
      await prisma.atividadeOs.update({ where: { id: "1" }, data: { dataAgendada: br("08:00", DIA) } });
      await prisma.atividadeOs.update({ where: { id: "2" }, data: { dataAgendada: br("08:00", OUTRO) } });
      const r = await Promise.all([arrastar("os1", { data: "2027-01-25", atividadeId: "1" }), arrastar("os2", { data: "2027-01-25", atividadeId: "2" })]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    }
  });

  it("Dia: a hora e a equipe mudam juntas, com quem é da equipe nova e o veículo dela", async () => {
    const r = await mover({ atividadeId: "1", dia: DIA, hora: "10:15", equipe: { de: "A", para: "B" }, naTela: { dia: DIA, hora: "08:00" } });
    expect(r).toEqual({ status: 200, json: { ok: true } });
    const v = await gravada("1");
    expect(v).toMatchObject({ dataAgendada: br("10:15"), tecnicoId: "b2", equipeId: "B", veiculoId: "vB", equipes: [{ equipeId: "B" }] });
    expect(v.tecnicosEquipe.map((t: any) => t.tecnicoId)).toEqual(["b1"]);
    expect((await historico("1")).detalhes).toBe("Movida para 12/01/2027 às 10:15 na Agenda (de Equipe A para Equipe B)");
    // O outro despachante ainda via a visita na Equipe A, às 08:00
    expect(await mover({ atividadeId: "1", dia: DIA, hora: "11:00", naTela: { dia: DIA, hora: "08:00" } })).toMatchObject({ status: 409, json: { codigo: "MUDOU" } });
    expect(await mover({ atividadeId: "1", dia: DIA, hora: "11:00", equipe: { de: "A", para: "C" }, naTela: { dia: DIA, hora: "10:15" } })).toMatchObject({ status: 409, json: { codigo: "MUDOU" } });
  });

  it("Dia: a equipe sem ninguém apto no tipo da OS é recusada e nada muda", async () => {
    const r = await mover({ atividadeId: "1", dia: DIA, hora: "08:00", equipe: { de: "A", para: "C" }, naTela: { dia: DIA, hora: "08:00" } });
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/não tem colaboradores aptos/);
    expect(await gravada("1")).toMatchObject({ tecnicoId: "a1", equipeId: "A" });
  });

  it("Dia: esticar a duração por cima da próxima visita pergunta; confirmando, grava e registra", async () => {
    await visita("3", "09:30");
    const base = { atividadeId: "1", dia: DIA, hora: "08:00", naTela: { dia: DIA, hora: "08:00" }, duracaoMin: 120 };
    expect(await mover(base)).toMatchObject({ status: 409, json: { conflitos: ["OS-3 às 09:30"] } });
    expect((await gravada("1")).duracaoMin).toBe(60);
    expect((await mover({ ...base, confirmarConflito: true })).status).toBe(200);
    expect((await gravada("1")).duracaoMin).toBe(120);
    expect(await historico("1")).toMatchObject({ acao: "Duração alterada", detalhes: expect.stringContaining("duração de 60 para 120 min, com conflito confirmado") });
  });

  it("a visita que o técnico começou não se move; sem permissão 403; outra empresa 404; corpo ruim 400", async () => {
    const ok = { atividadeId: "1", dia: DIA, hora: "10:00", naTela: { dia: DIA, hora: "08:00" } };
    await prisma.atividadeOs.update({ where: { id: "1" }, data: { status: "EM_ANDAMENTO" } });
    expect((await mover(ok)).status).toBe(422);
    como(montarPermissoes({ ordens: ["visualizar"], calendario: ["visualizar"] } as any)); expect((await mover(ok)).status).toBe(403);
    como(permissoesTotais(), "e2", "uB"); expect((await mover(ok)).status).toBe(404);
    como(); expect((await mover({ ...ok, hora: "25:00" })).status).toBe(400);
  });

  it("a versão fica igual sem mudança e muda ao mover, começar a caminho e tirar do dia", async () => {
    const v0 = (await versao()).json.versao;
    expect((await versao()).json.versao).toBe(v0);
    await mover({ atividadeId: "1", dia: DIA, hora: "13:00", naTela: { dia: DIA, hora: "08:00" } });
    const v1 = (await versao()).json.versao; expect(v1).not.toBe(v0);
    await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: "1", evento: "A_CAMINHO", dia: new Date(`${DIA}T00:00:00Z`), registradoEm: br("12:30"), usuarioId: "uA" } });
    const v2 = (await versao()).json.versao; expect(v2).not.toBe(v1);
    await arrastar("os1", { data: "2027-02-10", atividadeId: "1" });
    expect((await versao()).json.versao).not.toBe(v2);
    expect((await versao("2027-01-01", "2027-06-01")).status).toBe(400);
    como(montarPermissoes({ ordens: ["visualizar"] } as any)); expect((await versao()).status).toBe(403);
  });

  it("Nova OS: avisa quem já tem visita no horário; fora do horário e noutra empresa, nada", async () => {
    const { GET } = await import("@/app/api/calendario/conflitos/route");
    const pergunta = async (hora: string, tecnicos = "a1,b1") => (await ler(await GET(pedido(`/api/calendario/conflitos?${new URLSearchParams({ quando: br(hora).toISOString(), tecnicos, duracao: "" })}`)))).json;
    expect(await pergunta("08:30")).toEqual({ conflitos: ["OS-1 às 08:00 (Técnico a1)"] });
    expect(await pergunta("09:00")).toEqual({ conflitos: [] });
    expect(await pergunta("08:30", "b1")).toEqual({ conflitos: [] });
    como(permissoesTotais(), "e2", "uB"); expect(await pergunta("08:30")).toEqual({ conflitos: [] });
  });
});
