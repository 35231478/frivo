/**
 * Decisões D-19, D-20 e D-21 (22/12) — rotas reais, Prisma real, PostgreSQL real; relógio parado em 12/11/2026, 12:00 de
 * Brasília. Dados fictícios.
 *  - D-19: trocar o técnico do plano (ou do item) com a caixa marcada leva o novo às OS futuras não iniciadas que estavam com
 *    o anterior; a escolhida à mão fica; sem a caixa, nada muda; a contagem da tela bate com o que muda;
 *  - D-20: as visitas do mesmo técnico no mesmo dia entram em fila pela duração, com almoço, jornada e folga entre locais;
 *    o que não cabe vai para o próximo dia útil;
 *    o "Reagendar" não puxa de volta;
 *  - D-21: o Usuário de local abre o documento do plano que cobre equipamentos do local dele, e só isso.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/decisoes-pmoc-d19-d21-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_pmoc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Gabriela", email: "g@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  plano: "pmocs/[id]", cronograma: "pmocs/[id]/cronograma", item: "pmocs/[id]/cronograma/[itemId]", executor: "pmocs/[id]/executor",
  reagendar: "pmocs/[id]/cronograma/reagendar", fila: "configuracoes/agenda/fila",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; itemId?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", itemId: op.itemId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };
const corpo = (extra: Record<string, unknown> = {}) => ({ nome: "PMOC 2027 — Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", status: "PUBLICADO", ...RT, ...extra });
const item = (extra: Record<string, unknown> = {}) => ({ tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER", ...extra });

describe.skipIf(!URL_PG)("Decisões D-19 a D-21 (PostgreSQL real)", () => {
  let prisma: any;
  const rascunho = async (equipamentoIds: string[]) => (await prisma.pmoc.create({ data: {
    empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "RASCUNHO", ...RT,
    dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
    equipamentos: { create: equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
  }, select: { id: true } })).id as string;
  const novoItem = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("cronograma", "POST", { id, corpo: item(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.cronograma.itens.at(-1).id as string;
  };
  type Visita = { dia: string; hora: string; tecnicoId: string | null; equipeId: string | null; outros: string[]; osId: string; local: string };
  const visitas = async (id: string): Promise<Visita[]> => (await prisma.atividadeOs.findMany({
    where: { ordemServico: { pmocExecucoes: { some: { pmocId: id } }, status: { not: "CANCELADA" } } }, orderBy: [{ dataAgendada: "asc" }],
    select: { dataAgendada: true, tecnicoId: true, equipeId: true, ordemServicoId: true, ordemServico: { select: { unidade: { select: { nome: true } } } }, tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { tecnicoId: "asc" } } },
  })).map((a: any) => {
    const br = new Date(a.dataAgendada.getTime() - 3 * 3600_000).toISOString();
    return { dia: br.slice(0, 10), hora: br.slice(11, 16), tecnicoId: a.tecnicoId, equipeId: a.equipeId, outros: a.tecnicosEquipe.map((t: any) => t.tecnicoId), osId: a.ordemServicoId, local: a.ordemServico.unidade?.nome ?? "" };
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Unidade 01" }, { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Unidade 02" },
      { id: "u3", empresaId: "e1", clienteId: "c1", nome: "Unidade 03" }, { id: "u4", empresaId: "e1", clienteId: "c1", nome: "Unidade 04" },
    ] });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    const tec = (id: string, nome: string) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", competencias: { connect: [{ id: "toMensal" }] } } });
    await tec("tRita", "Rita Campos (fictícia)"); await tec("tLia", "Lia Souza (fictícia)"); await tec("tBeto", "Beto Lima (fictício)");
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }, { id: "tBeto" }] } } });
    const eq = (id: string, unidadeId: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome: `Split ${id}` });
    await prisma.equipamento.createMany({ data: [eq("q1", "u1"), eq("q2", "u2"), eq("q3", "u3"), eq("q4", "u4")] });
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
    como();
  });

  /* ───────── D-20 ───────── */
  it("D-20: 4 locais do mesmo técnico no dia 25: folga entre locais sem coordenada e almoço (08:00, 09:30, 11:00, 13:00)", async () => {
    const id = await rascunho(["q1", "q2", "q3", "q4"]);
    await novoItem(id, { intervaloMeses: 12 });
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) })).status).toBe(200);
    expect((await visitas(id)).map((v) => [v.dia, v.hora, v.local])).toEqual([
      ["2026-11-25", "08:00", "Unidade 01"], ["2026-11-25", "09:30", "Unidade 02"], ["2026-11-25", "11:00", "Unidade 03"], ["2026-11-25", "13:00", "Unidade 04"],
    ]);
  });
  it("D-20: a configuração da empresa (folga e almoço) e a jornada do técnico valem; com coordenadas, o deslocamento estimado", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", agendaFolgaMin: 0, agendaAlmocoInicio: null, agendaAlmocoFim: null }, update: { agendaFolgaMin: 0, agendaAlmocoInicio: null, agendaAlmocoFim: null } });
    const gerar = async () => {
      await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});
      const id = await rascunho(["q1", "q2", "q3", "q4"]);
      await novoItem(id, { intervaloMeses: 12 });
      expect((await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) })).status).toBe(200);
      return (await visitas(id)).map((v) => `${v.dia.slice(8)} ${v.hora}`);
    };
    expect(await gerar()).toEqual(["25 08:00", "25 09:00", "25 10:00", "25 11:00"]);
    // Rita só trabalha das 08:00 às 11:00 (Equipes › Colaborador): três no dia 25, a quarta no dia 26
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { jornadaFaixas: [{ dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "08:00", saida: "11:00", intervaloInicio: null, intervaloFim: null }] } });
    expect(await gerar()).toEqual(["25 08:00", "25 09:00", "25 10:00", "26 08:00"]);
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { jornadaFaixas: null as any } });
    // Locais com coordenadas, a ~5 km um do outro em linha reta: 15 min entre um e outro
    for (const [k, u] of ["u1", "u2", "u3", "u4"].entries()) await prisma.unidade.update({ where: { id: u }, data: { latitude: -16.68 - 0.045 * k, longitude: -49.25 } });
    expect(await gerar()).toEqual(["25 08:00", "25 09:15", "25 10:30", "25 11:45"]);
    await prisma.unidade.updateMany({ data: { latitude: null, longitude: null } });
    await prisma.configuracao.delete({ where: { empresaId: "e1" } });
  });
  it("D-20: dia cheio passa para o próximo dia útil (com o motivo no histórico) e o Reagendar não puxa de volta", async () => {
    // Rita já tem o dia 25 (quarta) tomado das 08:00 às 16:00 na Unidade 01: a Unidade 01 entra logo depois (o mesmo
    // local); a Unidade 02 precisaria da folga e passaria das 18:00 — as outras vão para quinta
    const outra = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-900", clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", status: "AGENDADA", descricao: "Visita avulsa" } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: outra.id, tipoOsId: "toMensal", titulo: "Avulsa", status: "AGENDADA", dataAgendada: new Date("2026-11-25T11:00:00Z"), duracaoMin: 480, semHorario: false, tecnicoId: "tRita" } });
    const id = await rascunho(["q1", "q2", "q3", "q4"]);
    await novoItem(id, { intervaloMeses: 12 });
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) })).status).toBe(200);
    const v = await visitas(id);
    expect(v.map((x) => [x.dia, x.hora, x.local])).toEqual([
      ["2026-11-25", "16:00", "Unidade 01"], ["2026-11-26", "08:00", "Unidade 02"], ["2026-11-26", "09:30", "Unidade 03"], ["2026-11-26", "11:00", "Unidade 04"],
    ]);
    const hist = await prisma.osHistorico.findFirst({ where: { ordemServicoId: v[1].osId, acao: "OS gerada pelo cronograma do PMOC" } });
    expect(hist.detalhes).toContain("Passou para 26/11/2026: não cabia na jornada de 25/11/2026.");
    // A execução guarda o dia do cronograma; a OS fica no dia útil seguinte
    expect((await prisma.pmocExecucao.findFirst({ where: { ordemServicoId: v[1].osId } })).dataPrevista.toISOString().slice(0, 10)).toBe("2026-11-25");
    const r = await chamar("reagendar", "POST", { id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await visitas(id)).map((x) => [x.dia, x.hora])).toEqual(v.map((x) => [x.dia, x.hora]));
    await prisma.ordemServico.delete({ where: { id: outra.id } });
  });

  it("D-20: Configurações › Horário comercial grava a folga e o almoço; dado ruim e sem permissão não gravam", async () => {
    expect((await chamar("fila", "GET")).json).toMatchObject({ folgaMin: 30, almocoInicio: "12:00", almocoFim: "13:00" });
    const r = await chamar("fila", "PUT", { corpo: { folgaMin: 45, almocoInicio: "11:30", almocoFim: "12:30" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await chamar("fila", "GET")).json).toMatchObject({ folgaMin: 45, almocoInicio: "11:30", almocoFim: "12:30" });
    expect((await chamar("fila", "PUT", { corpo: { folgaMin: 45, almocoInicio: "13:00", almocoFim: null } })).status).toBe(400);
    expect((await chamar("fila", "PUT", { corpo: { folgaMin: -5, almocoInicio: null, almocoFim: null } })).status).toBe(400);
    expect((await chamar("fila", "PUT", { corpo: { folgaMin: 0, almocoInicio: "", almocoFim: "" } })).json).toMatchObject({ folgaMin: 0, almocoInicio: null, almocoFim: null });
    como(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await chamar("fila", "PUT", { corpo: { folgaMin: 10, almocoInicio: null, almocoFim: null } })).status).toBe(403);
    expect((await chamar("fila", "GET")).json.folgaMin).toBe(0);
    await prisma.configuracao.delete({ where: { empresaId: "e1" } });
  });

  /* ───────── D-19 ───────── */
  it("D-19: trocar o técnico do plano com a caixa marcada leva às OS futuras não iniciadas; a escolhida à mão fica; a contagem bate", async () => {
    const id = await rascunho(["q1", "q2"]);
    await novoItem(id, { intervaloMeses: 3 });
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) })).status).toBe(200);
    const antes = await visitas(id);
    expect(antes).toHaveLength(8); // 4 trimestres × 2 locais
    expect(antes.every((v) => v.tecnicoId === "tRita")).toBe(true);
    // Uma OS foi passada à mão para o Beto: não muda
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: antes[1].osId }, data: { tecnicoId: "tBeto" } });
    const conta = await chamar("executor", "GET", { id, query: "tecnicoId=tLia" });
    expect(conta.json).toEqual({ n: 7 });
    const r = await chamar("plano", "PUT", { id, corpo: { ...corpo({ tecnicoPadraoId: "tLia" }), levarExecutor: true } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.osExecutor).toBe(" Novo executor em 7 OS futuras.");
    const depois = await visitas(id);
    expect(depois.filter((v) => v.tecnicoId === "tLia")).toHaveLength(7);
    expect(depois.find((v) => v.osId === antes[1].osId)!.tecnicoId).toBe("tBeto");
    expect((await prisma.osHistorico.count({ where: { acao: "Executor trocado pelo PMOC" } }))).toBe(7);
    expect((await prisma.pmocHistorico.findFirst({ where: { pmocId: id, acao: "Novo executor do plano nas OS futuras" } })).detalhes).toBe("7 OS receberam o novo executor.");
    // Desfaz: volta para a Rita com a caixa marcada
    const volta = await chamar("plano", "PUT", { id, corpo: { ...corpo({ tecnicoPadraoId: "tRita" }), levarExecutor: true } });
    expect(volta.json.osExecutor).toBe(" Novo executor em 7 OS futuras.");
    expect((await visitas(id)).filter((v) => v.tecnicoId === "tRita")).toHaveLength(7);
  });

  it("D-19: sem a caixa, as OS ficam com o técnico anterior; a OS iniciada nunca muda", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 6 });
    await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) });
    const [primeira] = await visitas(id);
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: primeira.osId }, data: { status: "EM_ANDAMENTO" } });
    expect((await chamar("executor", "GET", { id, query: "tecnicoId=tLia" })).json).toEqual({ n: 1 });
    const sem = await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tLia" }) });
    expect(sem.json.osExecutor).toBe("");
    expect((await visitas(id)).map((v) => v.tecnicoId)).toEqual(["tRita", "tRita"]);
    // Volta o plano para a Rita e troca de novo, agora com a caixa: só a OS que não começou muda
    await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) });
    await chamar("plano", "PUT", { id, corpo: { ...corpo({ tecnicoPadraoId: "tLia" }), levarExecutor: true } });
    expect((await visitas(id)).map((v) => v.tecnicoId)).toEqual(["tRita", "tLia"]);
  });

  it("D-19: a equipe no item, com a caixa marcada, entra com o líder e os membros aptos", async () => {
    const id = await rascunho(["q1"]);
    const itemId = await novoItem(id, { intervaloMeses: 6 });
    await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) });
    expect((await chamar("executor", "GET", { id, query: `item=${itemId}&equipeId=eqNorte` })).json).toEqual({ n: 2 });
    const r = await chamar("item", "PUT", { id, itemId, corpo: { ...item({ intervaloMeses: 6, equipeId: "eqNorte", tecnicoId: null }), levarExecutor: true } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.osExecutor).toBe(" Novo executor em 2 OS futuras.");
    expect((await visitas(id)).map((v) => [v.tecnicoId, v.equipeId, v.outros])).toEqual([["tLia", "eqNorte", ["tBeto"]], ["tLia", "eqNorte", ["tBeto"]]]);
    // Volta para o padrão do plano (a Rita): os membros da equipe saem da visita
    await chamar("item", "PUT", { id, itemId, corpo: { ...item({ intervaloMeses: 6, equipeId: null, tecnicoId: null }), levarExecutor: true } });
    expect((await visitas(id)).map((v) => [v.tecnicoId, v.equipeId, v.outros])).toEqual([["tRita", null, []], ["tRita", null, []]]);
  });

  /* ───────── D-21 ───────── */
  it("D-21: o Usuário de local vê o documento do plano que cobre equipamento do local dele, sem OS nem ART", async () => {
    const id = await rascunho(["q1", "q2", "q3"]);
    await novoItem(id, { intervaloMeses: 12 });
    await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) });
    const { ondeDocumentoDoPortal, ondePlanoDoPortal, planosDoPortal } = await import("@/lib/pmoc-portal-server");
    const acha = (onde: any) => prisma.pmoc.findFirst({ where: { id, ...onde }, select: { id: true } });
    // Unidade 03 tem equipamento no plano (gravado na Unidade 01): o documento abre; a ART e as OS seguem pelo local do plano
    expect(await acha(ondeDocumentoDoPortal("e1", "c1", AGORA, ["u3"]))).toEqual({ id });
    expect(await acha(ondePlanoDoPortal("e1", "c1", AGORA, ["u3"]))).toBeNull();
    // Unidade 04 não tem equipamento no plano: nada
    expect(await acha(ondeDocumentoDoPortal("e1", "c1", AGORA, ["u4"]))).toBeNull();
    // Equipamento inativado sai da conta
    await prisma.equipamento.update({ where: { id: "q3" }, data: { ativo: false } });
    expect(await acha(ondeDocumentoDoPortal("e1", "c1", AGORA, ["u3"]))).toBeNull();
    await prisma.equipamento.update({ where: { id: "q3" }, data: { ativo: true } });
    const cartoes = await planosDoPortal("e1", "c1", { verOS: true, locais: ["u3"], comDocumentoDeOutroLocal: true }, AGORA);
    expect(cartoes).toHaveLength(1);
    expect(cartoes[0]).toMatchObject({ id, unidadeId: "u3", unidadeNome: "Unidade 03", soDocumento: true, temArt: false, feitas: null, proximas: null });
    // O Início (sem a opção) segue como era: o plano de outro local não entra
    expect(await planosDoPortal("e1", "c1", { verOS: false, locais: ["u3"] }, AGORA)).toEqual([]);
    // O contato de todos os locais vê o plano normal, uma vez
    expect((await planosDoPortal("e1", "c1", { verOS: true, locais: null, comDocumentoDeOutroLocal: true }, AGORA)).map((p) => [p.id, !!p.soDocumento])).toEqual([[id, false]]);
  });
});
