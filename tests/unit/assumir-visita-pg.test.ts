/**
 * ASSUMIR VISITA (24/12) no servidor: rotas reais (sync e Meu dia), Prisma e PostgreSQL reais, schema descartável. Dados fictícios.
 * Desligado por padrão; só visita de hoje, não iniciada, de colega da mesma equipe, no tipo de OS de quem assume; aviso ao
 * colega e ao escritório, histórico na OS e Desfazer; o pedido que subiu tarde é conferido e não muda nada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/assumir-visita-pg --maxWorkers=1
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import {
  MSG_ASSUMIR_DESLIGADO, MSG_ASSUMIR_DIA, MSG_ASSUMIR_EQUIPE, MSG_ASSUMIR_FECHADA, MSG_ASSUMIR_INICIADA, MSG_ASSUMIR_OUTRO, MSG_ASSUMIR_TIPO,
  MSG_DESFAZER_INICIADA, MSG_DESFAZER_MUDOU,
} from "@/lib/tecnico/assumir-visita";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assumir_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
const pushes = vi.hoisted(() => [] as any[]);
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/servidor", async (o) => ({ ...(await o<object>()), enviarPush: vi.fn(async (p: any) => { pushes.push(p); return null; }) }));

const como = (id: string, tecnicoId: string) => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } }; };
const comoJoao = () => como("uJ", "tJ");
const comoRui = () => como("uR", "tR");
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve({}) });
  return res.json();
}
const DA_VISITA = { startsWith: "Visita" };
const op = (tipo: string, atividadeId: string, dados: object) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), dados });
const enviar = async (o: object) => { const r = (await chamar("tecnico/sync", "POST", { operacoes: [o] })).resultados[0]; await new Promise((ok) => setTimeout(ok, 60)); return r; };
const assumir = (a: string, de = "tB") => enviar(op("assumirVisita", a, { deTecnicoId: de }));
const devolver = (a: string) => enviar(op("devolverVisita", a, {}));

describe.skipIf(!URL_PG)("assumir visita (PostgreSQL real)", () => {
  let prisma: any;
  const quem = async (id: string) => { const a = await prisma.atividadeOs.findUnique({ where: { id }, include: { tecnicosEquipe: true, equipes: true } }); return [a.tecnicoId, ...a.tecnicosEquipe.map((t: any) => t.tecnicoId)]; };
  const daEquipe = async () => (await chamar("tecnico/meu-dia", "GET")).daEquipe?.map((v: any) => [v.atividadeId, v.assumida, v.colega.id]);
  const hoje = (h: number) => { const d = new Date(); const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d); return new Date(`${dia}T${String(h).padStart(2, "0")}:00:00-03:00`); };
  const criar = (id: string, extra: Record<string, unknown> = {}, os: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
    id: `os-${id}`, empresaId: "e1", numero: `OS-${id}`, clienteId: "c1", criadoPorId: "uA", descricao: "Fictícia", ...os,
    atividades: { create: [{ id, empresaId: "e1", titulo: `Visita ${id}`, tecnicoId: "tB", tipoOsId: "tipoP", dataAgendada: hoje(14), equipeId: "eq1", equipes: { create: [{ equipeId: "eq1" }] }, ...extra }] },
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // O SQL do PR roda duas vezes sem erro
    for (let i = 0; i < 2; i++) execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-07-16_app_assumir_visita.sql")], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e1@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.tipoOs.createMany({ data: [{ id: "tipoP", empresaId: "e1", nome: "Tipo P" }, { id: "tipoX", empresaId: "e1", nome: "Tipo X" }] });
    await prisma.usuario.createMany({ data: ["A", "B", "J", "M", "R"].map((l) => ({ id: `u${l}`, empresaId: "e1", nome: `Pessoa ${l}`, email: `u${l}@ficticio.test`, senha: "x", ...(l !== "A" && { role: "TECNICO" }) })) });
    for (const l of ["B", "J", "M", "R"]) await prisma.tecnico.create({ data: { id: `t${l}`, empresaId: "e1", nome: `Pessoa ${l}`, cpf: l, telefone: "1", email: `u${l}@ficticio.test`, competencias: { connect: [{ id: "tipoP" }] } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181", telefone: "11999990000" } });
    // João e Bruno na eq1 (Bruno é o líder, fora da lista de membros); Marta também; Rui só na eq2
    await prisma.equipe.create({ data: { id: "eq1", empresaId: "e1", nome: "Equipe 1", liderId: "tB", membros: { connect: [{ id: "tJ" }, { id: "tM" }] } } });
    await prisma.equipe.create({ data: { id: "eq2", empresaId: "e1", nome: "Equipe 2", membros: { connect: [{ id: "tR" }] } } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(() => { pushes.length = 0; comoJoao(); });

  it("nasce desligado: a lista não vem no dia e o servidor recusa", async () => {
    await criar("a1");
    expect(await daEquipe()).toBeUndefined();
    expect(await assumir("a1")).toMatchObject({ ok: false, status: 409, erro: MSG_ASSUMIR_DESLIGADO });
    expect(await quem("a1")).toEqual(["tB"]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appAssumirVisita: true } });
  });

  it("a lista só traz a visita de hoje, não iniciada, de colega da equipe e do tipo de OS dele, sem telefone", async () => {
    await criar("a2", { tipoOsId: "tipoX" });
    await criar("a3", { status: "EM_ANDAMENTO" });
    await criar("a4", { dataAgendada: new Date(hoje(14).getTime() + 86_400_000) });
    await criar("a5"); // o colega já está a caminho
    await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: "a5", evento: "A_CAMINHO", dia: hoje(0), registradoEm: new Date(), usuarioId: "uB" } });
    await criar("a6", {}, { status: "CANCELADA" });
    await criar("a7", { tecnicoId: "tR" });
    expect(await daEquipe()).toEqual([["a1", false, "tB"]]);
    expect(JSON.stringify((await chamar("tecnico/meu-dia", "GET")).daEquipe)).not.toContain("99999");
    comoRui();
    expect(await daEquipe()).toEqual([]);
  });

  it("cada regra é conferida no servidor, mesmo sem passar pela lista", async () => {
    expect((await assumir("a2")).erro).toBe(MSG_ASSUMIR_TIPO);
    expect((await assumir("a3")).erro).toBe(MSG_ASSUMIR_INICIADA);
    expect((await assumir("a4")).erro).toBe(MSG_ASSUMIR_DIA);
    expect((await assumir("a5")).erro).toBe(MSG_ASSUMIR_INICIADA);
    expect((await assumir("a6")).erro).toBe(MSG_ASSUMIR_FECHADA);
    expect((await assumir("a7", "tR")).erro).toBe(MSG_ASSUMIR_EQUIPE);
    comoRui();
    expect((await assumir("a1")).erro).toBe(MSG_ASSUMIR_EQUIPE);
    expect(await prisma.osHistorico.count()).toBe(0);
    expect(pushes).toEqual([]);
  });

  it("assumir: troca só o responsável, mantém a dupla e a equipe, grava o histórico e avisa o colega e o escritório", async () => {
    await prisma.atividadeTecnico.create({ data: { atividadeId: "a1", tecnicoId: "tM" } });
    const o = op("assumirVisita", "a1", { deTecnicoId: "tB" });
    expect(await enviar(o)).toMatchObject({ ok: true });
    expect(await enviar(o)).toMatchObject({ ok: true }); // o mesmo pedido de novo não repete nada
    expect(await quem("a1")).toEqual(["tJ", "tM"]);
    expect((await prisma.atividadeEquipe.findMany({ where: { atividadeId: "a1" } })).map((e: any) => e.equipeId)).toEqual(["eq1"]);
    const h = await prisma.osHistorico.findMany({ where: { ordemServicoId: "os-a1", acao: DA_VISITA } });
    expect(h.map((x: any) => [x.acao, x.usuarioId, x.detalhes])).toEqual([["Visita assumida pelo app", "uJ", "“Visita a1”: de Pessoa B para Pessoa J"]]);
    expect(pushes.map((p) => [p.tipo, p.alcance])).toEqual([["OS_REAGENDADA", "pessoal"], ["VISITA_ASSUMIDA", "escritorio"]]);
    expect(pushes[0].usuarios.map((u: any) => u.id ?? u)).toEqual(["uB"]);
    expect(pushes[0].mensagem({ restrito: true }).titulo).toBe("Pessoa J assumiu a OS-a1");
    // Com os dados do cliente desligados no app, o aviso sai sem o nome dele
    expect(pushes[0].mensagem({ restrito: true }).corpo).toContain("Cliente Fictício");
    expect(pushes[0].mensagem({ restrito: true, semCliente: true }).corpo).not.toContain("Cliente Fictício");
    expect(pushes[1].mensagem.corpo).toContain("De Pessoa B para Pessoa J");
    expect(await daEquipe()).toEqual([["a1", true, "tB"]]);
  });

  it("quem pediu depois, com a lista velha, é recusado e nada muda", async () => {
    como("uM", "tM");
    await criar("a8");
    comoJoao(); expect((await assumir("a8")).ok).toBe(true);
    como("uM", "tM"); expect((await assumir("a8")).erro).toBe(MSG_ASSUMIR_OUTRO);
    expect(await quem("a8")).toEqual(["tJ"]);
  });

  it("dois colegas ao mesmo tempo: só um fica com a visita", async () => {
    await criar("a9");
    const { assumirVisita } = await import("@/lib/tecnico/assumir-visita-server");
    const rs = await Promise.all([["uJ", "tJ"], ["uM", "tM"]].map(([usuarioId, tecnicoId]) => assumirVisita({ empresaId: "e1", usuarioId, tecnicoId }, "a9", { deTecnicoId: "tB" })));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "os-a9", acao: DA_VISITA } })).toBe(1);
    await vi.waitFor(() => expect(pushes).toHaveLength(2));
  });

  it("desfazer: volta para o colega, com histórico e aviso; de novo, é recusado", async () => {
    expect((await devolver("a1")).ok).toBe(true);
    expect(await quem("a1")).toEqual(["tB", "tM"]);
    expect(pushes[0].usuarios.map((u: any) => u.id ?? u)).toEqual(["uB"]);
    expect(pushes[0].mensagem({ restrito: true }).titulo).toBe("Visita de volta: OS-a1");
    expect((await devolver("a1")).erro).toBe(MSG_DESFAZER_MUDOU);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "os-a1", acao: DA_VISITA } })).toBe(2);
  });

  it("depois de começar, ou se o escritório trocou o técnico, não se desfaz pelo app", async () => {
    await prisma.atividadeOs.update({ where: { id: "a8" }, data: { status: "EM_ANDAMENTO" } });
    expect((await devolver("a8")).erro).toBe(MSG_DESFAZER_INICIADA);
    await criar("b1"); await assumir("b1");
    await prisma.atividadeOs.update({ where: { id: "b1" }, data: { tecnicoId: "tM" } });
    expect((await devolver("b1")).erro).toBe(MSG_DESFAZER_MUDOU);
    expect(await quem("b1")).toEqual(["tM"]);
  });

  it("no mesmo horário de outra visita dele: assume e avisa", async () => {
    await criar("b2", { tecnicoId: "tJ", dataAgendada: hoje(9) }); await criar("b3", { dataAgendada: hoje(9) });
    const r = await assumir("b3");
    expect(r).toMatchObject({ ok: true, dados: { aviso: "Visita assumida no mesmo horário da OS-b2." } });
  });
});
