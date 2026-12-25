/**
 * Veículo da equipe nas OS (25/12) — rotas reais, Prisma real, PostgreSQL real; relógio parado em 12/11/2026, 12:00 de
 * Brasília. Dados fictícios.
 *  - a OS gerada pelo PMOC nasce com o veículo da equipe ou com o padrão do técnico; inativo ou na oficina não entra;
 *  - trocar o executor leva o veículo junto; o escolhido à mão fica;
 *  - trocar o veículo da equipe ou do colaborador, com a caixa marcada, leva às OS futuras não iniciadas da empresa, com o
 *    registro no Histórico e sem push; a contagem da tela bate com o que muda.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/veiculo-equipe-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_veiculo_equipe_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const push = vi.hoisted(() => ({ agendados: 0 }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (original) => ({
  ...(await original<typeof import("@/lib/push/eventos")>()),
  agendarPush: () => { push.agendados++; }, agendarLote: async (l: unknown[]) => { push.agendados += l.length; },
}));
const como = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Gabriela", email: "g@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  plano: "pmocs/[id]", cronograma: "pmocs/[id]/cronograma", equipe: "equipes/[id]", equipeFuturas: "equipes/[id]/veiculo-futuras",
  tecnico: "tecnicos/[id]", tecnicoFuturas: "tecnicos/[id]/veiculo-futuras",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, id: string, op: { corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
}

const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };
const plano = (extra: Record<string, unknown> = {}) => ({ nome: "PMOC 2027 — Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", status: "PUBLICADO", ...RT, tecnicoPadraoId: null, equipePadraoId: null, ...extra });
const VAZIO = "sem veículo";

describe.skipIf(!URL_PG)("Veículo da equipe nas OS (PostgreSQL real)", () => {
  let prisma: any;
  /** Publica um plano trimestral de um equipamento (4 OS) com o executor pedido */
  const publicar = async (executor: Record<string, unknown>) => {
    const p = await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "RASCUNHO", ...RT,
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"), equipamentos: { create: [{ equipamentoId: "q1" }] },
    }, select: { id: true } });
    const i = await chamar("cronograma", "POST", p.id, { corpo: { tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 3, diaExecucao: 25, fimSemana: "MANTER" } });
    expect(i.status, JSON.stringify(i.json)).toBe(201);
    const r = await chamar("plano", "PUT", p.id, { corpo: plano(executor) });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return p.id as string;
  };
  const visitas = async () => await prisma.atividadeOs.findMany({
    where: { empresaId: "e1" }, orderBy: { dataAgendada: "asc" }, select: { id: true, veiculoId: true, tecnicoId: true, equipeId: true, ordemServicoId: true },
  }) as { id: string; veiculoId: string | null; tecnicoId: string | null; equipeId: string | null; ordemServicoId: string }[];
  const veiculos = async () => (await visitas()).map((v) => v.veiculoId);
  const daEquipe = (veiculoIds: string[], levar = true) => ({ corpo: { veiculoIds, confirmarDesvinculo: true, ...(levar && { levarVeiculo: true }) } });
  const historico = async (acao: string) => (await prisma.osHistorico.findMany({ where: { acao }, select: { detalhes: true } })).map((h: any) => h.detalhes) as string[];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra Climatização (fictícia)", cnpj: "11.444.777/0001-61", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Caio", email: "c@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Loja Sol (fictícia)", cpfCnpj: "11444777000161" }] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Unidade 01" } });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.equipamento.create({ data: { id: "q1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: "Split" } });
    const tec = (id: string, nome: string) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", competencias: { connect: [{ id: "toMensal" }] } } });
    await tec("tRita", "Rita Campos"); await tec("tLia", "Lia Souza"); await tec("tBeto", "Beto Lima");
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }] } } });
    await prisma.equipe.create({ data: { id: "eqSul", empresaId: "e1", nome: "Sul", liderId: "tBeto", membros: { connect: [{ id: "tBeto" }] } } });
    await prisma.equipe.create({ data: { id: "eqFora", empresaId: "e2", nome: "Fora" } });
    const v = (id: string, placa: string, empresaId = "e1") => ({ id, empresaId, placa, modelo: "Strada", marca: "Fiat" });
    await prisma.veiculo.createMany({ data: [v("vN", "NOR1A11"), v("vN2", "NOR2A22"), v("vS", "SUL1A11"), v("vR", "RIT1A11"), v("vX", "MAO1A11"), v("vFora", "FOR1A11", "e2")] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    // Norte com vN, Sul com vS, Rita com vR; os demais soltos e em uso
    await prisma.veiculo.updateMany({ data: { equipeId: null, status: "ATIVO" } });
    await prisma.veiculo.update({ where: { id: "vN" }, data: { equipeId: "eqNorte" } });
    await prisma.veiculo.update({ where: { id: "vS" }, data: { equipeId: "eqSul" } });
    await prisma.tecnico.updateMany({ data: { veiculoId: null } });
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { veiculoId: "vR" } });
    como();
    push.agendados = 0;
  });

  /* ───────── gerar ───────── */
  it("a OS gerada nasce com o veículo da equipe; a do técnico, com o veículo padrão dele; sem vínculo, vazio", async () => {
    await publicar({ equipePadraoId: "eqNorte" });
    expect(await veiculos()).toEqual(["vN", "vN", "vN", "vN"]);
    await prisma.ordemServico.deleteMany({}); await prisma.pmoc.deleteMany({});
    await publicar({ tecnicoPadraoId: "tRita" });
    expect(await veiculos()).toEqual(["vR", "vR", "vR", "vR"]);
    await prisma.ordemServico.deleteMany({}); await prisma.pmoc.deleteMany({});
    await publicar({ tecnicoPadraoId: "tBeto" });
    expect(await veiculos()).toEqual([null, null, null, null]);
  });
  it("veículo inativo ou na oficina não entra; com outro da equipe em uso, entra o outro", async () => {
    await prisma.veiculo.update({ where: { id: "vN" }, data: { status: "INATIVO" } });
    await publicar({ equipePadraoId: "eqNorte" });
    expect(new Set(await veiculos())).toEqual(new Set([null]));
    await prisma.ordemServico.deleteMany({}); await prisma.pmoc.deleteMany({});
    await prisma.veiculo.update({ where: { id: "vN" }, data: { status: "MANUTENCAO" } });
    await prisma.veiculo.update({ where: { id: "vN2" }, data: { equipeId: "eqNorte" } });
    await publicar({ equipePadraoId: "eqNorte" });
    expect(new Set(await veiculos())).toEqual(new Set(["vN2"]));
  });
  it("a OS sem ninguém que recebe o executor do plano recebe também o veículo; o que já estava nela fica", async () => {
    const id = await publicar({});
    const [a] = await visitas();
    expect(await veiculos()).toEqual([null, null, null, null]);
    await prisma.atividadeOs.update({ where: { id: a.id }, data: { veiculoId: "vX" } });
    expect((await chamar("plano", "PUT", id, { corpo: { ...plano({ equipePadraoId: "eqNorte" }), levarExecutor: true } })).status).toBe(200);
    expect(await veiculos()).toEqual(["vX", "vN", "vN", "vN"]);
  });

  /* ───────── trocar o executor ───────── */
  it("trocar o executor troca o veículo; o escolhido à mão fica; o Histórico diz as placas", async () => {
    const id = await publicar({ equipePadraoId: "eqNorte" });
    const [a, b] = await visitas();
    await prisma.atividadeOs.update({ where: { id: a.id }, data: { veiculoId: "vX" } });
    await prisma.atividadeOs.update({ where: { id: b.id }, data: { veiculoId: null } });
    // O veículo da Norte foi para a oficina: continua sendo o da equipe anterior, não uma escolha à mão
    await prisma.veiculo.update({ where: { id: "vN" }, data: { status: "MANUTENCAO" } });
    const r = await chamar("plano", "PUT", id, { corpo: { ...plano({ equipePadraoId: "eqSul" }), levarExecutor: true } });
    expect(r.json.osExecutor).toBe(" Novo executor em 4 OS futuras.");
    expect(await veiculos()).toEqual(["vX", "vS", "vS", "vS"]);
    expect((await historico("Executor trocado pelo PMOC")).sort()).toEqual([
      "PMOC 2027 — Clínica: a equipe do plano mudou.",
      "PMOC 2027 — Clínica: a equipe do plano mudou. Veículo: NOR1A11 → SUL1A11.",
      "PMOC 2027 — Clínica: a equipe do plano mudou. Veículo: NOR1A11 → SUL1A11.",
      `PMOC 2027 — Clínica: a equipe do plano mudou. Veículo: ${VAZIO} → SUL1A11.`,
    ]);
    // Para quem não tem veículo: o da equipe sai
    await chamar("plano", "PUT", id, { corpo: { ...plano({ tecnicoPadraoId: "tBeto" }), levarExecutor: true } });
    expect(await veiculos()).toEqual(["vX", null, null, null]);
  });

  /* ───────── trocar o veículo ───────── */
  it("trocar o veículo da equipe com a caixa marcada leva às OS futuras não iniciadas, com Histórico e sem push", async () => {
    await publicar({ equipePadraoId: "eqNorte" });
    const [a, b, c] = await visitas();
    await prisma.atividadeOs.update({ where: { id: a.id }, data: { status: "EM_ANDAMENTO", iniciadaEm: AGORA } }); // começou
    await prisma.atividadeOs.update({ where: { id: b.id }, data: { veiculoId: "vX" } }); // escolhido à mão
    await prisma.atividadeOs.update({ where: { id: c.id }, data: { veiculoId: null } });
    // Outra empresa com a mesma situação (até o id da equipe, por engano): não é tocada
    await prisma.ordemServico.create({ data: { id: "osFora", empresaId: "e2", numero: "OS-1", clienteId: "c2", criadoPorId: "uB", status: "AGENDADA", descricao: "x",
      atividades: { create: { id: "aFora", empresaId: "e2", titulo: "x", status: "AGENDADA", dataAgendada: new Date("2026-12-01T12:00:00Z"), equipeId: "eqNorte" } } } });
    push.agendados = 0;

    const conta = await chamar("equipeFuturas", "GET", "eqNorte", { query: "veiculos=vN2" });
    expect(conta.json).toEqual({ n: 2, grupos: [{ nome: "Equipe Norte", n: 2, placa: "NOR2A22" }] });
    const r = await chamar("equipe", "PUT", "eqNorte", daEquipe(["vN2"]));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.osVeiculo).toBe(" Veículo atualizado em 2 OS futuras.");
    expect(await veiculos()).toEqual(["vN", "vX", "vN2", "vN2"]);
    expect((await historico("Veículo trocado pela equipe")).sort()).toEqual(["Equipe Norte: NOR1A11 → NOR2A22", `Equipe Norte: ${VAZIO} → NOR2A22`]);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aFora" } })).veiculoId).toBeNull();
    expect(push.agendados).toBe(0);
    // Já levado: nada mais a perguntar
    expect((await chamar("equipeFuturas", "GET", "eqNorte", { query: "veiculos=vN2" })).json).toEqual({ n: 0, grupos: [] });
  });
  it("sem a caixa, sem permissão de editar OS, ou sem mudar o veículo: as OS ficam como estão", async () => {
    await publicar({ equipePadraoId: "eqNorte" });
    const sem = await chamar("equipe", "PUT", "eqNorte", daEquipe(["vN2"], false));
    expect(sem.json.osVeiculo).toBeUndefined();
    expect(new Set(await veiculos())).toEqual(new Set(["vN"]));
    await prisma.veiculo.update({ where: { id: "vN2" }, data: { equipeId: null } });
    await prisma.veiculo.update({ where: { id: "vN" }, data: { equipeId: "eqNorte" } });
    como(montarPermissoes({ equipes: ["visualizar", "gerenciar"] }));
    expect((await chamar("equipeFuturas", "GET", "eqNorte", { query: "veiculos=vN2" })).status).toBe(403);
    expect((await chamar("equipe", "PUT", "eqNorte", daEquipe(["vN2"]))).status).toBe(200);
    expect(new Set(await veiculos())).toEqual(new Set(["vN"]));
    como();
    expect((await chamar("equipeFuturas", "GET", "eqFora", { query: "veiculos=vN" })).status).toBe(404);
  });
  it("acrescentar um segundo veículo não troca o primeiro; tirar o veículo esvazia; o que vem de outra equipe muda as OS dela", async () => {
    await publicar({ equipePadraoId: "eqNorte" });
    // "MAO1A11" vem antes de "NOR1A11" na ordem das placas, mas o vN continua na equipe
    expect((await chamar("equipeFuturas", "GET", "eqNorte", { query: "veiculos=vN,vX" })).json).toEqual({ n: 0, grupos: [] });
    // A Sul fica com o veículo da Norte (e a Norte, sem nenhum)
    expect((await chamar("equipeFuturas", "GET", "eqSul", { query: "veiculos=vS,vN" })).json).toEqual({ n: 4, grupos: [{ nome: "Equipe Norte", n: 4, placa: null }] });
    const r = await chamar("equipe", "PUT", "eqSul", daEquipe(["vS", "vN"]));
    expect(r.json.osVeiculo).toBe(" Veículo atualizado em 4 OS futuras.");
    expect(new Set(await veiculos())).toEqual(new Set([null]));
  });
  it("veículo novo da equipe na oficina ou inativo não vai para as OS", async () => {
    await publicar({ equipePadraoId: "eqNorte" });
    await prisma.veiculo.update({ where: { id: "vN2" }, data: { status: "INATIVO" } });
    expect((await chamar("equipeFuturas", "GET", "eqNorte", { query: "veiculos=vN2" })).json.grupos).toEqual([{ nome: "Equipe Norte", n: 4, placa: null }]);
    await chamar("equipe", "PUT", "eqNorte", daEquipe(["vN2"]));
    expect(new Set(await veiculos())).toEqual(new Set([null]));
  });
  it("trocar o veículo padrão do colaborador leva às OS em que responde sozinho; a visita de equipe fica", async () => {
    await publicar({ tecnicoPadraoId: "tRita" });
    const [a] = await visitas();
    await prisma.atividadeOs.update({ where: { id: a.id }, data: { equipeId: "eqNorte" } });
    expect((await chamar("tecnicoFuturas", "GET", "tRita", { query: "veiculoId=vX" })).json).toEqual({ n: 3, grupos: [{ nome: "Rita Campos", n: 3, placa: "MAO1A11" }] });
    const t = await prisma.tecnico.findUnique({ where: { id: "tRita" } });
    const r = await chamar("tecnico", "PUT", "tRita", { corpo: { nome: t.nome, cpf: "52998224725", telefone: "62999990000", tipo: "TECNICO_CAMPO", competenciaIds: ["toMensal"], veiculoId: "vX", levarVeiculo: true } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.osVeiculo).toBe(" Veículo atualizado em 3 OS futuras.");
    expect(await veiculos()).toEqual(["vR", "vX", "vX", "vX"]);
    expect(await historico("Veículo trocado pelo colaborador")).toHaveLength(3);
    expect(push.agendados).toBe(0);
  });
});
