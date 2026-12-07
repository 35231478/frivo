/**
 * A9 (DUPLA E EQUIPES): os presentes da atividade no SERVIDOR (rotas reais, Prisma real, PostgreSQL real; o schema é
 * descartável). Dados fictícios.
 *  - o app lê o retrato ("Quem está com você hoje?") e grava pela rota e pela fila sem sinal;
 *  - quem informa sempre entra; quem não é da atividade é recusado; desligado na empresa, o app não grava;
 *  - atividade concluída: o app não muda mais, o escritório corrige; cancelada não; outra empresa não vê;
 *  - a comissão "Pelas horas de cada um" é refeita na hora e quem não estava sai dela;
 *  - as horas de cada presente no retrato; tirar alguém da atividade apaga a presença dele.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/a9-presentes-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_PRESENTES_CANCELADA, MSG_PRESENTES_DESLIGADO, MSG_PRESENTES_FORA } from "@/lib/equipes/presentes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a9_presentes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const tecnico = (id: string, nome: string, tecnicoId: string) =>
  () => { sessao.atual = { user: { id, name: nome, email: `${id}@ficticio.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } }; };
const comoCarlos = tecnico("uC", "Carlos", "tC");
const comoJoao = tecnico("uJ", "João", "tJ");
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
const comoOutraEmpresa = () => { sessao.atual = { user: { id: "uB", name: "Beto", email: "uB@ficticio.test", empresaId: "e2", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const APP = "tecnico/atividades/[atividadeId]/presentes";
const ESC = "ordens/[id]/atividades/[atividadeId]/presentes";
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const opPresentes = (atividadeId: string, tecnicoIds: string[]) => ({ id: randomUUID(), tipo: "presentes", atividadeId, em: new Date().toISOString(), dados: { tecnicoIds } });

describe.skipIf(!URL_PG)("A9: quem está junto na atividade (PostgreSQL real)", () => {
  let prisma: any;
  const presentes = async (atividadeId: string) => (await prisma.atividadePresente.findMany({ where: { atividadeId }, orderBy: { tecnicoId: "asc" } })).map((p: any) => p.tecnicoId);
  const comissoes = async (osId: string) => (await prisma.comissao.findMany({ where: { ordemServicoId: osId }, orderBy: { usuarioId: "asc" } }))
    .map((c: any) => [c.usuarioId, Math.round(Number(c.valor) * 100) / 100]);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const sql of ["2027-02-11_comissoes.sql", "2027-02-14_comissao_executor.sql", "2027-04-22_equipes_a9.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([APP, ESC, "tecnico/sync"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@ficticio.test", senha: "x" },
      { id: "uC", empresaId: "e1", nome: "Carlos Fictício", email: "uC@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uJ", empresaId: "e1", nome: "João Fictício", email: "uJ@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uM", empresaId: "e1", nome: "Marta Fictícia", email: "uM@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto Outra", email: "uB@ficticio.test", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1", email: "uC@ficticio.test" },
      { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "2", telefone: "1", email: "uJ@ficticio.test" },
      { id: "tM", empresaId: "e1", nome: "Marta Fictícia", cpf: "3", telefone: "1", email: "uM@ficticio.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.servico.create({ data: { id: "sLimp", empresaId: "e1", nome: "Limpeza", codigo: "LIMP01", categoria: "Manutenção" } });
    // Comissão do executor: 10% da venda, "Pelas horas de cada um"
    await prisma.comissaoRegra.create({ data: { id: "rHoras", empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "POR_HORAS" } });
    const os = (id: string, numero: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva fictícia", ...extra,
      itensOrcamento: { create: [{ descricao: "Limpeza de split", quantidade: 1, valorTotal: 300, valorUnitario: 300, servicoId: "sLimp", tipo: "SERVICO" }] },
    } });
    await os("osA", "OS-0001");
    await os("osH", "OS-0002", { status: "CONCLUIDA", dataConclusao: new Date("2026-12-01T16:00:00Z") });
    const equipe = { create: [{ tecnicoId: "tJ" }, { tecnicoId: "tM" }] };
    // a1: em andamento (o app pergunta). aH: concluída, 3 h (a comissão por horas). aX: cancelada
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "tC", status: "EM_ANDAMENTO", iniciadaEm: new Date(), tecnicosEquipe: equipe } });
    await prisma.atividadeOs.create({ data: {
      id: "aH", empresaId: "e1", ordemServicoId: "osH", titulo: "Limpeza", tecnicoId: "tC", status: "CONCLUIDA",
      iniciadaEm: new Date("2026-12-01T12:00:00Z"), concluidaEm: new Date("2026-12-01T15:00:00Z"), tecnicosEquipe: equipe,
    } });
    await prisma.atividadeOs.create({ data: { id: "aX", empresaId: "e1", ordemServicoId: "osA", titulo: "Retorno", tecnicoId: "tC", status: "CANCELADA", tecnicosEquipe: equipe } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o retrato do app: pergunta (3 pessoas), ainda não informado, todos contam, o responsável primeiro", async () => {
    comoJoao();
    const r = await chamar(APP, "GET", { atividadeId: "a1" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ perguntar: true, informado: false, informadoEm: null, informadoPor: null });
    expect(r.json.pessoas.map((p: any) => [p.id, p.responsavel, p.presente])).toEqual([["tC", true, true], ["tJ", false, true], ["tM", false, true]]);
  });

  it("o app grava: quem informa sempre entra; quem não é da atividade é recusado; a lista é trocada inteira", async () => {
    comoJoao();
    const fora = await chamar(APP, "PUT", { atividadeId: "a1" }, { tecnicoIds: ["tZ"] });
    expect(fora).toMatchObject({ status: 422, json: { erro: MSG_PRESENTES_FORA } });
    const ok = await chamar(APP, "PUT", { atividadeId: "a1" }, { tecnicoIds: ["tC"] });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ informado: true, informadoPor: "João Fictício" });
    expect(ok.json.pessoas.map((p: any) => [p.id, p.presente])).toEqual([["tC", true], ["tJ", true], ["tM", false]]);
    expect(await presentes("a1")).toEqual(["tC", "tJ"]);
    // sem sinal: a mesma regra pela fila
    comoCarlos();
    const [res] = await sync([opPresentes("a1", ["tM"])]);
    expect(res).toMatchObject({ ok: true });
    expect(await presentes("a1")).toEqual(["tC", "tM"]);
    const a = await prisma.atividadeOs.findUnique({ where: { id: "a1" }, select: { presentesEm: true, presentesPorId: true } });
    expect(a.presentesEm).toBeInstanceOf(Date);
    expect(a.presentesPorId).toBe("uC");
  });

  it("desligado na empresa: o app não pergunta nem grava; o que já foi informado continua valendo", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appPerguntarPresentes: false } });
    try {
      comoJoao();
      expect((await chamar(APP, "GET", { atividadeId: "a1" })).json).toMatchObject({ perguntar: false, informado: true });
      expect(await chamar(APP, "PUT", { atividadeId: "a1" }, { tecnicoIds: ["tJ"] })).toMatchObject({ status: 403, json: { erro: MSG_PRESENTES_DESLIGADO } });
      expect(await presentes("a1")).toEqual(["tC", "tM"]);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appPerguntarPresentes: true } });
    }
  });

  it("concluída: o app não muda mais; o escritório corrige e a comissão por horas (ainda prevista) é refeita só com os presentes", async () => {
    // devida no aceite do cliente (ainda sem aceite): a comissão fica prevista e é refeita com a conta de hoje
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { comissaoExecutorQuando: "ACEITE" } });
    const { sincronizarExecutor } = await import("@/lib/comissoes/executor-server");
    await sincronizarExecutor("e1", { osIds: ["osH"] });
    // sem a informação: os três, 3 h cada, R$ 30 ÷ 3
    expect(await comissoes("osH")).toEqual([["uC", 10], ["uJ", 10], ["uM", 10]]);

    comoJoao();
    const app = await chamar(APP, "PUT", { atividadeId: "aH" }, { tecnicoIds: ["tC"] });
    expect(app.status).toBeGreaterThanOrEqual(400);
    expect(await presentes("aH")).toEqual([]);

    comoEscritorio();
    const r = await chamar(ESC, "PUT", { id: "osH", atividadeId: "aH" }, { tecnicoIds: ["tC", "tJ"] });
    expect(r.status).toBe(200);
    expect(r.json.pessoas.map((p: any) => [p.id, p.presente, p.horas])).toEqual([["tC", true, 3], ["tJ", true, 3], ["tM", false, null]]);
    expect(r.json.informadoPor).toBe("Ana Escritório");
    // refeita na hora: a Marta sai, os dois dividem pelas horas (iguais)
    expect(await comissoes("osH")).toEqual([["uC", 15], ["uJ", 15]]);
  });

  it("escritório: a atividade tem de ser da OS e da empresa; cancelada não; vazio não", async () => {
    comoEscritorio();
    expect((await chamar(ESC, "PUT", { id: "osH", atividadeId: "a1" }, { tecnicoIds: ["tC"] })).status).toBe(404);
    expect(await chamar(ESC, "PUT", { id: "osA", atividadeId: "aX" }, { tecnicoIds: ["tC"] })).toMatchObject({ status: 409, json: { erro: MSG_PRESENTES_CANCELADA } });
    expect((await chamar(ESC, "PUT", { id: "osA", atividadeId: "a1" }, { tecnicoIds: [] })).status).toBe(400);
    expect((await chamar(ESC, "GET", { id: "osA", atividadeId: "a1" })).json.pessoas).toHaveLength(3);
    comoOutraEmpresa();
    expect((await chamar(ESC, "GET", { id: "osA", atividadeId: "a1" })).status).toBe(404);
    expect((await chamar(ESC, "PUT", { id: "osA", atividadeId: "a1" }, { tecnicoIds: ["tC"] })).status).toBe(404);
  });

  it("tirar alguém da atividade apaga a presença dele; as equipes da atividade são trocadas inteiras", async () => {
    const { gravarTecnicos } = await import("@/lib/atividade-tecnicos");
    await prisma.equipe.createMany({ data: [{ id: "eqA", empresaId: "e1", nome: "Alfa", cor: "#123456" }, { id: "eqB", empresaId: "e1", nome: "Beta", cor: "#654321" }] });
    await prisma.$transaction((tx: any) => gravarTecnicos(tx, "a1", { responsavel: "tC", outros: ["tJ"], equipeId: "eqA", equipeIds: ["eqA", "eqB"] }));
    expect(await presentes("a1")).toEqual(["tC"]); // a Marta saiu da atividade
    expect((await prisma.atividadeEquipe.findMany({ where: { atividadeId: "a1" }, orderBy: { equipeId: "asc" } })).map((e: any) => e.equipeId)).toEqual(["eqA", "eqB"]);
    await prisma.$transaction((tx: any) => gravarTecnicos(tx, "a1", { responsavel: "tC", outros: ["tJ", "tM"], equipeId: "eqB" }));
    expect((await prisma.atividadeEquipe.findMany({ where: { atividadeId: "a1" } })).map((e: any) => e.equipeId)).toEqual(["eqB"]);
    // a Marta voltou à atividade, mas não estava informada: com os presentes informados, ela não conta
    comoEscritorio();
    expect((await chamar(ESC, "GET", { id: "osA", atividadeId: "a1" })).json.pessoas.map((p: any) => [p.id, p.presente])).toEqual([["tC", true], ["tJ", false], ["tM", false]]);
  });
});
