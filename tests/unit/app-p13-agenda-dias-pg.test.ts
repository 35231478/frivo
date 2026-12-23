/**
 * P-13 (varredura g1-15): a rota da Agenda do app com o período (`desde`, `dias`) — Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`). Prova:
 *  - sem parâmetros, a resposta de sempre (hoje e 13 dias, com as "Começadas antes");
 *  - "Ver mais 14 dias" (desde=14) e "Dias anteriores" (desde=-7) trazem só o seu trecho, sem repetir as começadas;
 *  - os limites: nunca antes de 7 dias atrás, nunca depois de 12 semanas, nunca mais de 31 dias num pedido;
 *  - o escopo não muda: só as atividades do técnico (responsável ou na equipe), da empresa dele, sem as canceladas.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-p13-agenda-dias-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";

// Meio-dia de Brasília do dia de hoje, andando: o dia não vira no meio da rodada
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_p13_agenda_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoTecnico = (tecnicoId = "t1", id = "uT", email = "joao@clima.com") => {
  sessao.atual = { user: { id, name: "Técnico", email, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@clima.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function agenda(query = "") {
  const mod = await import("@/app/api/tecnico/agenda/route");
  const res = await mod.GET(new NextRequest(`http://localhost/api/tecnico/agenda${query}`));
  return { status: res.status, json: await res.json() };
}
const ids = (j: any) => j.dias.map((g: any) => [g.dia, g.atividades.map((a: any) => a.atividadeId)]);
const dia = (k: number) => chaveDiaBR(inicioHojeBR(new Date(), k));
const H = 3_600_000;
/** Às 10h (Brasília) do dia `k` a partir de hoje */
const em = (k: number) => new Date(inicioHojeBR(new Date(), k).getTime() + 10 * H);

describe.skipIf(!URL_PG)("P-13: Agenda com período (Ver mais 14 dias e Dias anteriores) — PostgreSQL real", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/agenda/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Maria", email: "maria@clima.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x" },
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@clima.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "3" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osCancelada", empresaId: "e1", numero: "OS-0002", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Cancelada", status: "CANCELADA" },
      { id: "osE2", empresaId: "e2", numero: "OS-9", clienteId: "cE2", unidadeId: "unE2", criadoPorId: "uE2", descricao: "x" },
    ] });
    const at = (id: string, k: number | null, tecnicoId = "t1", extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", ordemServicoId: "os1", titulo: id, tecnicoId, dataAgendada: k === null ? null : em(k), status: "AGENDADA", ...extra });
    await prisma.atividadeOs.createMany({ data: [
      at("aHoje", 0), at("a13", 13), at("a14", 14), at("a27", 27), at("a28", 28), at("a83", 83), at("a84", 84), at("a100", 100),
      at("aOntem", -1, "t1", { status: "CONCLUIDA" }), at("aMenos7", -7, "t1", { status: "CONCLUIDA" }), at("aMenos8", -8),
      // começada há 3 dias e não concluída: "Começadas antes" (só na lista de hoje) e também no seu dia entre os anteriores
      at("aComecada", -3, "t1", { status: "EM_ANDAMENTO" }),
      // t1 na equipe de uma atividade da Maria (vale como dele)
      at("aEquipe", -2, "t2"),
      // da Maria (não é dele), cancelada, de OS cancelada e de outra empresa: nunca aparecem para ele
      at("aMaria", -2, "t2", { dataAgendada: new Date(em(-2).getTime() + H) }),at("aCancelada", -2, "t1", { status: "CANCELADA" }), at("aOsCancelada", -2, "t1", { ordemServicoId: "osCancelada" }),
      at("aMaria15", 15, "t2"),
      { id: "aE2", empresaId: "e2", ordemServicoId: "osE2", titulo: "Da outra", tecnicoId: "t1", dataAgendada: em(-2), status: "AGENDADA" },
    ] });
    await prisma.atividadeTecnico.create({ data: { atividadeId: "aEquipe", tecnicoId: "t1" } });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem parâmetros: a lista de sempre — hoje e os próximos 13 dias, com as 'Começadas antes'", async () => {
    comoTecnico();
    const r = await agenda();
    expect(r.status).toBe(200);
    expect(ids(r.json)).toEqual([[dia(0), ["aHoje"]], [dia(13), ["a13"]]]);
    expect(r.json.anteriores.map((a: any) => a.atividadeId)).toEqual(["aComecada"]);
    expect(r.json.periodo).toEqual({ desde: 0, dias: 14, de: dia(0), ate: dia(13) });
    // o pedido de antes (dias=14) é o mesmo
    expect(ids((await agenda("?dias=14")).json)).toEqual(ids(r.json));
  });

  it("'Ver mais 14 dias' (desde=14): só o trecho seguinte, sem repetir as começadas", async () => {
    comoTecnico();
    const r = (await agenda("?desde=14&dias=14")).json;
    expect(ids(r)).toEqual([[dia(14), ["a14"]], [dia(27), ["a27"]]]);
    expect(r.anteriores).toEqual([]);
    expect(r.periodo).toEqual({ desde: 14, dias: 14, de: dia(14), ate: dia(27) });
    expect(ids((await agenda("?desde=28&dias=14")).json)).toEqual([[dia(28), ["a28"]]]);
  });

  it("'Dias anteriores' (desde=-7): os 7 dias de antes, com as que ele teve (concluídas também) e a da equipe", async () => {
    comoTecnico();
    const r = (await agenda("?desde=-7&dias=7")).json;
    expect(ids(r)).toEqual([[dia(-7), ["aMenos7"]], [dia(-3), ["aComecada"]], [dia(-2), ["aEquipe"]], [dia(-1), ["aOntem"]]]);
    expect(r.periodo).toEqual({ desde: -7, dias: 7, de: dia(-7), ate: dia(-1) });
    expect(r.anteriores).toEqual([]);
    expect(r.dias[3].atividades[0]).toMatchObject({ status: "CONCLUIDA", osNumero: "OS-0001" });
  });

  it("limites: nada antes de 7 dias atrás, nada depois de 12 semanas, no máximo 31 dias por pedido", async () => {
    comoTecnico();
    // pedir 30 dias atrás vira 7 dias atrás (a de 8 dias atrás não sai)
    const antes = (await agenda("?desde=-30&dias=7")).json;
    expect(antes.periodo).toMatchObject({ desde: -7, dias: 7 });
    expect(ids(antes).flatMap((x: any) => x[1])).not.toContain("aMenos8");
    // pedir 1 ano: 31 dias
    expect((await agenda("?dias=365")).json.periodo).toMatchObject({ desde: 0, dias: 31 });
    // pedir longe: o último dia do horizonte (83), um dia só; a de 84 e a de 100 nunca saem
    const longe = (await agenda("?desde=500&dias=31")).json;
    expect(longe.periodo).toEqual({ desde: 83, dias: 1, de: dia(83), ate: dia(83) });
    expect(ids(longe)).toEqual([[dia(83), ["a83"]]]);
    const fim = (await agenda("?desde=70&dias=31")).json;
    expect(fim.periodo).toMatchObject({ desde: 70, dias: 14 });
    expect(ids(fim).flatMap((x: any) => x[1])).toEqual(["a83"]);
  });

  it("o escopo é o mesmo: a Maria vê as dela nos dias anteriores e no 'Ver mais', nunca as do João", async () => {
    comoTecnico("t2", "uT2", "maria@clima.com");
    expect(ids((await agenda("?desde=-7&dias=7")).json)).toEqual([[dia(-2), ["aEquipe", "aMaria"]]]);
    expect(ids((await agenda("?desde=14&dias=14")).json)).toEqual([[dia(15), ["aMaria15"]]]);
  });

  it("sem técnico ligado: o aviso de sempre, sem lista (também com período)", async () => {
    comoEscritorio();
    const r = (await agenda("?desde=-7&dias=7")).json;
    expect(r).toEqual({ tecnico: null, aviso: "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório.", dias: [] });
  });
});
