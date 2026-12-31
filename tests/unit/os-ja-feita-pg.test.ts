/**
 * "OS do que já foi feito" no PostgreSQL real, pelas rotas de sempre: a OS nasce na Nova OS (escritório ou app) com o
 * registro, e a execução sobe pelo mesmo envio do app. O mesmo registro confirmado de novo não cria outra OS.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/os-ja-feita-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_DE_OUTRA_PESSOA, MSG_QUANDO_FUTURO, MSG_SEM_QUANDO } from "@/lib/os/ja-feita/registro";
import { semearAbrirOs } from "./helpers/prova-ia/frases-abrir-os";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ja_feita_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Terça, 15/12/2026, 10:00 em Brasília */
const AGORA = new Date("2026-12-15T13:00:00Z");
/** Ontem, das 14:00 às 15:30 */
const INICIO = "2026-12-14T17:00:00.000Z", FIM = "2026-12-14T18:30:00.000Z";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const m = vi.hoisted(() => ({ sessao: null as any, avisados: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => m.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: (fn: () => unknown) => { void fn(); }, notificarAtribuicao: vi.fn(async (id: string) => { m.avisados.push(id); }) }));

async function chamar(rota: string, corpo: unknown) {
  const { POST } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await POST(new NextRequest(`http://localhost/api/${rota}`, { method: "POST", body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }));
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("OS do que já foi feito (PostgreSQL real)", () => {
  let prisma: any;
  const entrar = (permissoes: Permissoes = permissoesTotais(), quem: Record<string, unknown> = {}) => {
    m.sessao = { user: { id: "u-e1", name: "Gestão", email: "gestao-e1@empresa.exemplo", empresaId: "e1", role: "ADMIN", permissoes, ...quem } };
  };
  const entrarTecnico = () => entrar({ ...PRESETS.TECNICO, ordens: { ...PRESETS.TECNICO.ordens, criar: true } } as Permissoes, { id: "u-rafael", name: "Rafael Lima", email: "t-rafael@empresa.exemplo", role: "TECNICO", tecnicoId: "t-rafael" });
  const pedido = (chave: string = randomUUID(), extra: Record<string, unknown> = {}, execucao: Record<string, unknown> = {}) => ({
    clienteId: "c-pao", unidadeId: "un-pao", descricao: "Limpeza do Split Salão", equipamentoIds: ["q-sal"],
    execucao: { tipoOsId: "to-pre", tecnicoIds: ["t-rafael"], responsavelId: "t-rafael", dataAgendada: INICIO, duracaoMin: 90, ...execucao },
    registroDepois: { chave }, ...extra,
  });
  const total = () => prisma.ordemServico.count({ where: { empresaId: "e1" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearAbrirOs(prisma);
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i-filtro", empresaId: "e1", tipoEquipamentoId: "te", texto: "Limpeza dos filtros", ordem: 1 },
      { id: "i-succao", empresaId: "e1", tipoEquipamentoId: "te", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 2 },
    ] });
    await prisma.equipamento.update({ where: { id: "q-sal" }, data: { tipoEquipamentoId: "te" } });
  });
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: AGORA }); m.avisados = []; entrar(); });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("confirmar duas vezes grava uma vez: em seguida, ao mesmo tempo e com o cadastro mudado no meio", async () => {
    const corpo = pedido(), antes = await total();
    const [a, b, c] = await Promise.all([chamar("ordens", corpo), chamar("ordens", corpo), chamar("ordens", corpo)]);
    expect([a, b, c].map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(new Set([a, b, c].map((r) => `${r.json.id} ${r.json.numero} ${r.json.atividadeId}`)).size).toBe(1);
    await prisma.cliente.update({ where: { id: "c-pao" }, data: { ativo: false } });
    const depois = await chamar("ordens", corpo);
    await prisma.cliente.update({ where: { id: "c-pao" }, data: { ativo: true } });
    expect(depois).toMatchObject({ status: 200, json: { id: a.json.id } });
    expect(await total()).toBe(antes + 1);
    expect(await prisma.osRegistroDepois.count({ where: { ordemServicoId: a.json.id } })).toBe(1);
    // O número reservado pelo toque repetido volta: a próxima OS não pula
    const prox = await chamar("ordens", pedido());
    expect(Number(prox.json.numero.match(/\d+$/)[0])).toBe(Number(a.json.numero.match(/\d+$/)[0]) + 1);
  });

  it("dois serviços iguais no mesmo cliente são duas OS, no escritório e no app", async () => {
    const [a, b] = [await chamar("ordens", pedido()), await chamar("ordens", pedido())];
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.json.id).not.toBe(b.json.id);
    entrarTecnico();
    const app = (chave: string) => ({ clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", descricao: "Limpeza do Split Salão", feitoEm: INICIO, registroDepois: { chave } });
    const k = randomUUID();
    const [c, d, e] = [await chamar("tecnico/ordens", app(k)), await chamar("tecnico/ordens", app(k)), await chamar("tecnico/ordens", app(randomUUID()))];
    expect([c.status, d.status, e.status]).toEqual([201, 200, 201]);
    expect(d.json).toEqual(c.json);
    expect(e.json.id).not.toBe(c.json.id);
    expect(await prisma.atividadeOs.findUnique({ where: { id: c.json.atividadeId }, select: { dataAgendada: true } })).toEqual({ dataAgendada: new Date(INICIO) });
    // Sem o registro, a Nova OS do app segue como era: a repetida em seguida é a mesma
    const comum = { clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", descricao: "Visita de hoje" };
    const [f, g] = [await chamar("tecnico/ordens", comum), await chamar("tecnico/ordens", comum)];
    expect([f.status, g.status, g.json.id]).toEqual([201, 200, f.json.id]);
    expect(await prisma.osRegistroDepois.count({ where: { ordemServicoId: f.json.id } })).toBe(0);
  });

  it("a OS diz quem registrou e quando, com a hora do aparelho acertada, e ninguém recebe aviso de OS nova", async () => {
    // Confirmado sem internet às 09:00; o aparelho, dez minutos adiantado, enviou agora
    const r = await chamar("ordens", pedido(undefined, { registroDepois: { chave: randomUUID(), em: "2026-12-15T12:10:00Z", agora: "2026-12-15T13:10:00Z" } }));
    const { marcaDaOs } = await import("@/lib/os/ja-feita/registro-server");
    expect(await marcaDaOs("e1", r.json.id)).toEqual({ quem: "Gestão", em: new Date("2026-12-15T12:00:00Z") });
    expect(await marcaDaOs("e2", r.json.id)).toBeNull();
    const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: r.json.id, acao: "Registrada depois do serviço" } });
    expect(h.detalhes).toBe("Serviço de 14/12/2026 às 14:00, registrado em 15/12/2026 às 09:00.");
    expect(m.avisados).toEqual([]);
    const comum = await chamar("ordens", { ...pedido(), registroDepois: undefined });
    expect(await marcaDaOs("e1", comum.json.id)).toBeNull();
    expect(comum.json).not.toHaveProperty("atividadeId");
    expect(m.avisados).toHaveLength(1);
  });

  it("sem hora, com hora futura ou com chave inválida, nada é gravado", async () => {
    const antes = await total();
    expect(await chamar("ordens", pedido(undefined, {}, { dataAgendada: null }))).toMatchObject({ status: 400, json: { campos: { dataAgendada: MSG_SEM_QUANDO } } });
    expect(await chamar("ordens", pedido(undefined, {}, { dataAgendada: "2026-12-16T13:00:00Z" }))).toMatchObject({ status: 400, json: { campos: { dataAgendada: MSG_QUANDO_FUTURO } } });
    expect((await chamar("ordens", pedido("abc"))).status).toBe(400);
    entrarTecnico();
    const app = { clienteId: "c-pao", descricao: "Limpeza do split" };
    expect((await chamar("tecnico/ordens", { ...app, registroDepois: { chave: randomUUID() } })).json.campos).toEqual({ feitoEm: MSG_SEM_QUANDO });
    expect((await chamar("tecnico/ordens", { ...app, feitoEm: "2026-12-16T13:00:00Z", registroDepois: { chave: randomUUID() } })).json.erro).toBe(MSG_QUANDO_FUTURO);
    expect(await total()).toBe(antes);
  });

  it("as mesmas permissões da tela: sem criar OS, no modo técnico e a chave de outra pessoa ou empresa", async () => {
    const corpo = pedido(), dono = await chamar("ordens", corpo), antes = await total();
    const semCriar = permissoesTotais(); (semCriar as any).ordens.criar = false;
    entrar(semCriar, { role: "GESTOR" });
    expect((await chamar("ordens", corpo)).status).toBe(403);
    entrarTecnico();
    expect((await chamar("ordens", corpo)).status).toBe(403);
    // A chave já usada por outra pessoa não entrega a OS dela
    expect((await chamar("tecnico/ordens", { clienteId: "c-pao", descricao: "Limpeza do split", feitoEm: INICIO, registroDepois: corpo.registroDepois })).json.erro).toBe(MSG_DE_OUTRA_PESSOA);
    entrar(permissoesTotais(), { id: "u-e2", empresaId: "e2" });
    const outra = await chamar("ordens", corpo);
    expect(outra.status).toBe(400);
    expect(JSON.stringify(outra.json)).not.toContain(dono.json.id);
    expect(await total()).toBe(antes);
  });

  it("a execução sobe pelo envio de sempre, com as horas reais; repetir o envio não grava de novo; o que não foi dito fica sem resposta", async () => {
    const os = await chamar("ordens", pedido());
    const atividadeId = os.json.atividadeId, op = (tipo: string, extra: Record<string, unknown> = {}, em = AGORA.toISOString()) => ({ id: randomUUID(), atividadeId, em, tipo, ...extra });
    const lote = { agora: AGORA.toISOString(), operacoes: [
      op("iniciar", {}, INICIO),
      op("resposta", { equipamentoId: "q-sal", itemId: "i-filtro", dados: { status: "OK" } }),
      op("material", { dados: { clientId: randomUUID(), produtoId: null, descricao: "Filtro", unidade: "un", quantidade: 1, equipamentoId: "q-sal" } }),
    ] };
    for (const vez of [1, 2]) expect((await chamar("tecnico/sync", lote)).json.resultados.map((r: any) => [r.ok, !!r.repetida]), `${vez}`).toEqual(lote.operacoes.map(() => [true, vez === 2]));
    const respostas = await prisma.checklistResposta.findMany({ where: { atividadeId }, select: { itemId: true, status: true, valor: true } });
    expect(respostas).toEqual([{ itemId: "i-filtro", status: "OK", valor: null }]);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId } })).toBe(1);
    // A trava da conclusão é a da tela: a medição não dita segura a conclusão, e a OS fica em andamento
    const concluir = op("concluir", { dados: { resumo: "Limpeza feita.", terminoEm: FIM } });
    const [recusa] = (await chamar("tecnico/sync", { agora: AGORA.toISOString(), operacoes: [concluir] })).json.resultados;
    expect(recusa).toMatchObject({ ok: false, status: 422 });
    expect(await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { status: true, iniciadaEm: true } })).toEqual({ status: "EM_ANDAMENTO", iniciadaEm: new Date(INICIO) });
    // Respondida a medição, o mesmo pedido conclui com a hora real
    const r = await chamar("tecnico/sync", { agora: AGORA.toISOString(), operacoes: [op("resposta", { equipamentoId: "q-sal", itemId: "i-succao", dados: { valor: 118, unidade: "psi" } }), concluir] });
    expect(r.json.resultados.map((x: any) => x.ok), JSON.stringify(r.json)).toEqual([true, true]);
    expect(await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { status: true, concluidaEm: true } })).toEqual({ status: "CONCLUIDA", concluidaEm: new Date(FIM) });
    expect((await prisma.ordemServico.findUnique({ where: { id: os.json.id } })).status).toBe("CONCLUIDA");
  });
});
