/**
 * Projetos / obras (O-3) — o custo por hora da mão de obra CONGELADO na conclusão da atividade, com Prisma real,
 * PostgreSQL real e as rotas reais (a conclusão pelo escritório, a conclusão pelo app e o Recalcular). O ponto central:
 * mudar o salário depois NÃO muda o custo das horas já feitas. Contas feitas à mão nos comentários. Dados fictícios.
 *
 * Custo por hora (PJ, sem encargos): Rita R$ 4.400,00 ÷ 220 h = R$ 20,00; Bruno R$ 2.200,00 ÷ 220 h = R$ 10,00.
 * Depois do aumento: Rita R$ 8.800,00 ÷ 220 h = R$ 40,00.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-apontamentos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_apontamentos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "Rita (fictícia)", email: "rita@x.exemplo", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "rita" } }; };
const sem = (modulo: string, acao: string) => { const p = permissoesTotais(); p[modulo] = { ...p[modulo], [acao]: false }; return p; };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const RECALCULAR = "projetos/[id]/custo-real/recalcular";
const ATIVIDADE = "ordens/[id]/atividades/[atividadeId]";
const H = 3_600_000;

describe.skipIf(!URL_PG)("Projetos O-3 — o custo por hora congelado na conclusão (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, os1: string, os2: string, osFora: string;
  const salario = (id: string, valor: number) => prisma.tecnico.update({ where: { id }, data: { salario: valor } });
  const custo = async () => {
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    return (await custoRealDasObras("e1", [obra], true)).get(obra)!.maoDeObra;
  };
  const apontamentos = (atividadeId: string) => prisma.projetoApontamento.findMany({ where: { atividadeId }, orderBy: { tecnicoId: "asc" } })
    .then((l: any[]) => l.map((a) => [a.tecnicoId, Number(a.custoHora), a.origem]));
  const novaOs = async (numero: string, ligada = true) => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status: "AGENDADA" } });
    if (ligada) await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, ordemServicoId: o.id, origem: "VINCULADA" } });
    return o.id as string;
  };
  /** Atividade de tipo que não exige equipamento (concluir sem a trava do checklist) */
  const atividade = async (osId: string, d: Record<string, unknown>, equipe: string[] = []) => {
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osId, titulo: "Instalação (fictícia)", tipoOsId: "tVis", tecnicoId: "rita", ...d } });
    for (const t of equipe) await prisma.atividadeTecnico.create({ data: { atividadeId: a.id, tecnicoId: t } });
    return a.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["projetos", RECALCULAR, ATIVIDADE, "tecnico/sync"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Rita (fictícia)", email: "rita@x.exemplo", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" }] });
    await prisma.tipoOs.create({ data: { id: "tVis", empresaId: "e1", nome: "Instalação (fictícia)", exigeEquipamento: false } });
    await prisma.tecnico.createMany({ data: [
      { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001", email: "rita@x.exemplo" },
      { id: "bruno", empresaId: "e1", nome: "Bruno Lima (fictício)", cpf: "00000000272", telefone: "62999990002" },
    ] });
    await prisma.colaboradorFolha.createMany({ data: [
      { empresaId: "e1", colaboradorId: "rita", regime: "PJ", horasMes: 220 },
      { empresaId: "e1", colaboradorId: "bruno", regime: "PJ", horasMes: 220 },
    ] });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    vi.useRealTimers();
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({});
    await salario("rita", 4400);
    await salario("bruno", 2200);
    como();
    obra = (await chamar("projetos", "POST", {}, { titulo: "Galpão logístico (fictício)", clienteId: "c1" })).json.id;
    os1 = await novaOs("OS-901"); os2 = await novaOs("OS-902"); osFora = await novaOs("OS-999", false);
  });

  it("concluir pelo escritório congela o custo de cada pessoa; o aumento depois não muda o custo", async () => {
    // 4 h (iniciada há 4 h, concluída agora), Rita e Bruno: 4 × 20 + 4 × 10 = R$ 120,00
    const a = await atividade(os1, { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 4 * H) }, ["bruno"]);
    expect((await chamar(ATIVIDADE, "PUT", { id: os1, atividadeId: a }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(await apontamentos(a)).toEqual([["bruno", 10, "CONCLUSAO"], ["rita", 20, "CONCLUSAO"]]);
    const antes = await custo();
    expect(antes).toMatchObject({ horas: 8, valor: 120, horasCustoDeHoje: 0 });
    // Rita passa a R$ 40,00 por hora: o custo das horas já feitas continua R$ 120,00
    await salario("rita", 8800);
    expect(await custo()).toMatchObject({ horas: 8, valor: 120, horasCustoDeHoje: 0 });
    expect((await custo()).pessoas!.map((p: any) => [p.tecnicoId, p.custoHora, p.valor])).toEqual([["rita", 20, 80], ["bruno", 10, 40]]);
  });

  it("concluir pelo app do técnico congela também", async () => {
    // 2 h, Rita: 2 × 20 = R$ 40,00
    const a = await atividade(os1, { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 2 * H) });
    comoTecnico();
    const r = await chamar("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo: "concluir", atividadeId: a, em: new Date().toISOString(), dados: {} }] });
    expect(r.json.resultados[0]).toMatchObject({ ok: true });
    expect(await apontamentos(a)).toEqual([["rita", 20, "CONCLUSAO"]]);
    await salario("rita", 8800);
    expect(await custo()).toMatchObject({ horas: 2, valor: 40, horasCustoDeHoje: 0 });
  });

  it("a atividade antiga, sem apontamento, conta pelo custo de hoje até Recalcular; Recalcular congela e grava a trilha", async () => {
    // Concluída antes da regra: 2027-01-04 08:00–12:00 de Brasília = 4 h, Rita e Bruno, sem apontamento
    const velha = await atividade(os2, { status: "CONCLUIDA", iniciadaEm: new Date("2027-01-04T11:00:00Z"), concluidaEm: new Date("2027-01-04T15:00:00Z") }, ["bruno"]);
    // Pelo custo de hoje: 4 × 20 + 4 × 10 = R$ 120,00, e as 8 h aparecem "pelo custo de hoje"
    expect(await custo()).toMatchObject({ horas: 8, valor: 120, horasCustoDeHoje: 8 });
    // Sem apontamento, o aumento muda (é o custo de hoje): 4 × 40 + 4 × 10 = R$ 200,00
    await salario("rita", 8800);
    expect(await custo()).toMatchObject({ valor: 200, horasCustoDeHoje: 8 });

    // Recalcular pede Financeiro › Custo de pessoal, Projetos › Ver custo e margem e Projetos › Editar
    for (const [m, ac] of [["financeiro", "folha"], ["projetos", "verCusto"], ["projetos", "editar"]] as const) {
      como(sem(m, ac));
      expect((await chamar(RECALCULAR, "POST", { id: obra })).status, `${m}.${ac}`).toBe(403);
    }
    expect(await prisma.projetoApontamento.count()).toBe(0);
    como();
    const r = await chamar(RECALCULAR, "POST", { id: obra });
    expect(r.status).toBe(200);
    // Congela o de hoje: 4 × 40 + 4 × 10 = R$ 200,00 em 1 atividade, 8 h
    expect(r.json).toEqual({ atividades: 1, horas: 8, valor: 200 });
    expect(await apontamentos(velha)).toEqual([["bruno", 10, "RECALCULO"], ["rita", 40, "RECALCULO"]]);
    const trilha = await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "MAO_DE_OBRA" } });
    expect(trilha).toMatchObject({ usuarioId: "uA", usuarioNome: "Gabriela (fictícia)", detalhes: "1 atividade, 8 h, R$ 200,00" });
    // A linha da trilha mostra custo: só para quem vê o custo da obra
    const { carregarProjeto } = await import("@/lib/projetos/servidor");
    expect((await carregarProjeto("e1", obra, { verCusto: true }))!.historico.some((h: any) => h.acao === "MAO_DE_OBRA")).toBe(true);
    expect((await carregarProjeto("e1", obra, { verCusto: false }))!.historico.some((h: any) => h.acao === "MAO_DE_OBRA")).toBe(false);
    // Congelado: o salário que volta não muda mais
    await salario("rita", 4400);
    expect(await custo()).toMatchObject({ valor: 200, horasCustoDeHoje: 0 });
    // Nada mais a recalcular: recusa, sem trilha nova
    const de2 = await chamar(RECALCULAR, "POST", { id: obra });
    expect(de2.status).toBe(409);
    expect(de2.json.erro).toBe("Todas as horas da obra já estão com o custo congelado.");
    expect(await prisma.projetoHistorico.count({ where: { projetoId: obra, acao: "MAO_DE_OBRA" } })).toBe(1);
  });

  it("Recalcular só congela quem falta: a pessoa já congelada fica com o custo dela", async () => {
    // Concluída pelo escritório com Rita (R$ 20,00); depois Bruno entra na atividade (sem apontamento)
    const a = await atividade(os1, { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3 * H) });
    expect((await chamar(ATIVIDADE, "PUT", { id: os1, atividadeId: a }, { status: "CONCLUIDA" })).status).toBe(200);
    await prisma.atividadeTecnico.create({ data: { atividadeId: a, tecnicoId: "bruno" } });
    await salario("rita", 8800);
    await salario("bruno", 4400);
    // Rita congelada: 3 × 20 = 60; Bruno pelo custo de hoje: 3 × 20 = 60 → R$ 120,00, 3 h pelo custo de hoje
    expect(await custo()).toMatchObject({ horas: 6, valor: 120, horasCustoDeHoje: 3 });
    const r = await chamar(RECALCULAR, "POST", { id: obra });
    expect(r.json).toEqual({ atividades: 1, horas: 3, valor: 60 });
    expect(await apontamentos(a)).toEqual([["bruno", 20, "RECALCULO"], ["rita", 20, "CONCLUSAO"]]);
  });

  it("reabrir e concluir de novo sobrescreve com o custo da nova conclusão; quem saiu da equipe sai do apontamento", async () => {
    // O relógio parado: reabrir grava a pausa desde a conclusão, e a demora da máquina sairia das horas
    vi.useFakeTimers({ toFake: ["Date"], now: new Date() });
    const a = await atividade(os1, { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 2 * H) }, ["bruno"]);
    expect((await chamar(ATIVIDADE, "PUT", { id: os1, atividadeId: a }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(await apontamentos(a)).toEqual([["bruno", 10, "CONCLUSAO"], ["rita", 20, "CONCLUSAO"]]);
    await salario("rita", 8800);
    // Reabre (o início recomeça) e conclui de novo, sem o Bruno: só Rita, a R$ 40,00
    expect((await chamar("ordens/[id]/reabrir", "POST", { id: os1 }, { motivo: "Reabrir para trocar a equipe", atividadeId: a })).status).toBe(200);
    await prisma.atividadeTecnico.deleteMany({ where: { atividadeId: a } });
    await prisma.atividadeOs.update({ where: { id: a }, data: { iniciadaEm: new Date(Date.now() - 1 * H) } });
    expect((await chamar(ATIVIDADE, "PUT", { id: os1, atividadeId: a }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(await apontamentos(a)).toEqual([["rita", 40, "CONCLUSAO"]]);
    // 1 h × 40 = R$ 40,00
    expect(await custo()).toMatchObject({ horas: 1, valor: 40, horasCustoDeHoje: 0 });
    vi.useRealTimers();
  });

  it("a OS fora de obra, a atividade não concluída e a outra empresa não ganham apontamento", async () => {
    const a = await atividade(osFora, { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 2 * H) });
    expect((await chamar(ATIVIDADE, "PUT", { id: osFora, atividadeId: a }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(await prisma.projetoApontamento.count()).toBe(0);
    const { congelarAoConcluir } = await import("@/lib/projetos/apontamentos-server");
    expect(await congelarAoConcluir("e1", a, "uA")).toBe(false);
    // A atividade reaberta (de OS de obra) também não congela: só a conclusão congela
    const aberta = await atividade(os1, { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 2 * H) });
    expect(await congelarAoConcluir("e1", aberta, "uA")).toBe(false);
    // De outra empresa, nada
    const concluida = await atividade(os1, { status: "CONCLUIDA", iniciadaEm: new Date(Date.now() - 2 * H), concluidaEm: new Date() });
    expect(await congelarAoConcluir("e2", concluida, "uB")).toBe(false);
    expect(await prisma.projetoApontamento.count()).toBe(0);
    expect(await congelarAoConcluir("e1", concluida, "uA")).toBe(true);
    expect(await apontamentos(concluida)).toEqual([["rita", 20, "CONCLUSAO"]]);
  });

  it("multiempresa: a outra empresa não recalcula a obra; o apontamento é da empresa da obra", async () => {
    await atividade(os2, { status: "CONCLUIDA", iniciadaEm: new Date("2027-01-04T11:00:00Z"), concluidaEm: new Date("2027-01-04T15:00:00Z") });
    como(permissoesTotais(), "e2");
    expect((await chamar(RECALCULAR, "POST", { id: obra })).status).toBe(404);
    expect(await prisma.projetoApontamento.count()).toBe(0);
    como();
    expect((await chamar(RECALCULAR, "POST", { id: obra })).status).toBe(200);
    expect(await prisma.projetoApontamento.findMany({ select: { empresaId: true, projetoId: true } })).toEqual([{ empresaId: "e1", projetoId: obra }]);
    // O custo da outra empresa não enxerga nada desta obra
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    expect((await custoRealDasObras("e2", [obra], true)).get(obra)!.maoDeObra.horas).toBe(0);
  });
});
