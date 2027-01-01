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
import { MSG_DE_OUTRA_PESSOA, MSG_QUANDO_FUTURO, MSG_SEM_QUANDO, MSG_SEM_TERMINO, MSG_TERMINO_ANTES } from "@/lib/os/ja-feita/registro";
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
    registroDepois: { chave, terminoEm: FIM }, ...extra,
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
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: AGORA }); vi.setSystemTime(AGORA); m.avisados = []; entrar(); });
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
    const app = (chave: string) => ({ clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", descricao: "Limpeza do Split Salão", feitoEm: INICIO, registroDepois: { chave, terminoEm: FIM } });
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
    const r = await chamar("ordens", pedido(undefined, { registroDepois: { chave: randomUUID(), terminoEm: FIM, em: "2026-12-15T12:10:00Z", agora: "2026-12-15T13:10:00Z" } }));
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
    expect((await chamar("tecnico/ordens", { ...app, registroDepois: { chave: randomUUID(), terminoEm: FIM } })).json.campos).toEqual({ feitoEm: MSG_SEM_QUANDO });
    expect((await chamar("tecnico/ordens", { ...app, feitoEm: "2026-12-16T13:00:00Z", registroDepois: { chave: randomUUID(), terminoEm: FIM } })).json.erro).toBe(MSG_QUANDO_FUTURO);
    // O término: obrigatório, depois do início e nunca no futuro, nas duas portas
    const termino = (terminoEm?: string) => ({ registroDepois: { chave: randomUUID(), terminoEm } });
    for (const [valor, frase] of [[undefined, MSG_SEM_TERMINO], ["2026-12-14T16:59:00.000Z", MSG_TERMINO_ANTES], ["2026-12-15T14:00:00.000Z", MSG_QUANDO_FUTURO]] as const) {
      entrarTecnico();
      const noApp = await chamar("tecnico/ordens", { ...app, feitoEm: INICIO, ...termino(valor) });
      entrar();
      const noEscritorio = await chamar("ordens", pedido(undefined, termino(valor)));
      for (const r of [noApp, noEscritorio]) { expect(r.status, `${valor}`).toBe(400); expect(JSON.stringify(r.json), `${valor}`).toContain(frase); }
    }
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

  /** A OS com a medição sem resposta: começada, e a conclusão recusada */
  const osPendente = async (extra: Record<string, unknown> = {}, execucao: Record<string, unknown> = {}) => {
    const os = await chamar("ordens", pedido(undefined, extra, execucao)), atividadeId = os.json.atividadeId as string;
    expect(os.status, JSON.stringify(os.json)).toBe(201);
    const op = (tipo: string, resto: Record<string, unknown> = {}, em = new Date().toISOString()) => ({ id: randomUUID(), atividadeId, em, tipo, ...resto });
    const subir = async (...operacoes: unknown[]) => (await chamar("tecnico/sync", { agora: new Date().toISOString(), operacoes })).json.resultados.map((r: any) => r.ok || r.status);
    expect(await subir(op("iniciar", {}, INICIO), op("resposta", { equipamentoId: "q-sal", itemId: "i-filtro", dados: { status: "OK" } }), op("concluir", { dados: { resumo: "Limpeza feita.", terminoEm: FIM } }))).toEqual([true, true, 422]);
    return { osId: os.json.id as string, atividadeId, op, subir, medicao: () => op("resposta", { equipamentoId: "q-sal", itemId: "i-succao", dados: { valor: 118, unidade: "psi" } }) };
  };
  const horas = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, select: { status: true, iniciadaEm: true, concluidaEm: true } });
  const HORA = 3_600_000;

  /** O que cada tela mostra da OS */
  const telas = async (osId: string, atividadeId: string) => {
    const agora = new Date();
    const { carregarListaOs } = await import("@/lib/os/lista-server");
    const { fontesDaMargem } = await import("@/lib/financeiro/margem-server");
    const { medirMes } = await import("@/lib/desempenho/medicao-server");
    const { duracaoRealMs } = await import("@/lib/os/ficha/geral-field");
    const { contarAtividadesEsquecidas } = await import("@/lib/execucao/andamento-server");
    const { idsEmCursoDeOutroDia } = await import("@/lib/os/em-curso-server");
    const { dadosEquipe } = await import("@/lib/dashboard/visao-geral-server");
    const lista: any = await carregarListaOs("e1", { periodo: "todos" }, agora, { empresaId: "e1", permissoes: permissoesTotais(), role: "ADMIN", id: "u-e1" } as never);
    const linha = lista.linhas.find((o: any) => o.id === osId);
    const margem = await fontesDaMargem("e1", { de: "2026-12-01", ate: "2026-12-31" }, agora);
    const a = await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, include: { pausas: true } });
    const mes = await medirMes("e1", "2026-12");
    return {
      ficha: duracaoRealMs(a, agora)! / HORA, lista: linha.tempoAtividadeMs / HORA, aoVivo: linha.aoVivoDesde,
      custo: margem.lancamentos.filter((l: any) => l.os === osId && l.tipo === "maoDeObra").map((l: any) => [l.dia, l.valor]),
      desempenho: mes.atividades.filter((x: any) => x.id === atividadeId).map((x: any) => ({ horas: x.horas, noPrazo: x.noPrazo })),
      esquecidas: (await contarAtividadesEsquecidas("e1", agora)).atividadesEsquecidas,
      emCurso: (await idsEmCursoDeOutroDia("e1", agora)).includes(atividadeId),
      painel: (await dadosEquipe("e1", agora)).linhas.filter((l: any) => l.aoVivoDesde || l.atual?.osId === osId).length,
    };
  };

  it("com item obrigatório sem resposta, o tempo é o informado na ficha, na lista e no custo; concluída dias depois, o término fica", async () => {
    await prisma.ordemServico.deleteMany({ where: { empresaId: "e1" } });
    await prisma.tecnico.update({ where: { id: "t-rafael" }, data: { salario: 4400 } });
    const { custosPorHora } = await import("@/lib/projetos/custo-real-server");
    const { prisma: db } = await import("@/lib/prisma");
    const custoHora = (await custosPorHora(db, "e1", ["t-rafael"])).get("t-rafael")!.custoHora;
    expect(custoHora).toBeGreaterThan(0);
    const p = await osPendente();
    expect(await horas(p.atividadeId)).toEqual({ status: "EM_ANDAMENTO", iniciadaEm: new Date(INICIO), concluidaEm: new Date(FIM) });
    const pendente = await telas(p.osId, p.atividadeId);
    expect(pendente).toMatchObject({ ficha: 1.5, lista: 1.5, aoVivo: null, desempenho: [], esquecidas: 0, emCurso: false, painel: 0 });
    expect(pendente.custo).toEqual([["2026-12-14", expect.closeTo(custoHora * 1.5, 1)]]);
    // Três dias depois, as contas são as mesmas
    vi.setSystemTime(new Date("2026-12-18T19:00:00Z"));
    expect(await telas(p.osId, p.atividadeId)).toEqual(pendente);
    // O técnico responde o que faltava e conclui; o app sugere a última gravação, e vale o término informado
    expect(await p.subir(p.medicao(), p.op("concluir", { dados: { terminoEm: "2026-12-18T18:59:00.000Z" } }))).toEqual([true, true]);
    expect(await horas(p.atividadeId)).toEqual({ status: "CONCLUIDA", iniciadaEm: new Date(INICIO), concluidaEm: new Date(FIM) });
    expect(await telas(p.osId, p.atividadeId)).toEqual({ ...pendente, desempenho: [{ horas: { "t-rafael": 1.5 }, noPrazo: true }] });
    expect((await prisma.osHistorico.findFirst({ where: { ordemServicoId: p.osId, acao: "Horário de término informado" } })).detalhes).toContain("15:30 de 14/12/2026");
  });

  it("concluída pelo escritório, o término também fica; a visita que volta para agendada começa do zero", async () => {
    const { PUT } = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/route");
    const mudar = async (p: { osId: string; atividadeId: string }, corpo: unknown) => (await PUT(new NextRequest("http://localhost/x", { method: "PUT", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: p.osId, atividadeId: p.atividadeId }) } as never)).status;
    const a = await osPendente();
    expect(await mudar(a, { status: "CONCLUIDA" })).toBe(422);
    vi.setSystemTime(new Date("2026-12-17T19:00:00Z"));
    expect(await a.subir(a.medicao())).toEqual([true]);
    expect(await mudar(a, { status: "CONCLUIDA" })).toBe(200);
    expect(await horas(a.atividadeId)).toEqual({ status: "CONCLUIDA", iniciadaEm: new Date(INICIO), concluidaEm: new Date(FIM) });
    vi.setSystemTime(AGORA);
    const b = await osPendente();
    expect(await mudar(b, { status: "AGENDADA" })).toBe(200);
    expect((await horas(b.atividadeId)).concluidaEm).toBeNull();
    // A hora informada errada é corrigida antes de concluir; na visita comum em andamento, segue recusada
    const c = await osPendente();
    expect(await mudar(c, { concluidaEm: "2026-12-14T18:00:00.000Z" })).toBe(200);
    expect(await mudar(c, { concluidaEm: "2026-12-14T16:00:00.000Z" })).toBe(400);
    expect(await horas(c.atividadeId)).toEqual({ status: "EM_ANDAMENTO", iniciadaEm: new Date(INICIO), concluidaEm: new Date("2026-12-14T18:00:00.000Z") });
    // Reaberta depois de concluída: o término sai e a espera desde ele é pausa, como em toda OS
    expect(await c.subir(c.medicao())).toEqual([true]);
    expect(await mudar(c, { status: "CONCLUIDA" })).toBe(200);
    const { POST: reabrir } = await import("@/app/api/ordens/[id]/reabrir/route");
    const reaberta = await reabrir(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ motivo: "Conferir a medição do salão", atividadeId: c.atividadeId }) }), { params: Promise.resolve({ id: c.osId }) } as never);
    expect(reaberta.status, await reaberta.clone().text()).toBe(200);
    expect(await horas(c.atividadeId)).toEqual({ status: "EM_ANDAMENTO", iniciadaEm: new Date(INICIO), concluidaEm: null });
    expect(await prisma.atividadePausa.findMany({ where: { atividadeId: c.atividadeId }, select: { inicio: true, fim: true } })).toEqual([{ inicio: new Date("2026-12-14T18:00:00.000Z"), fim: null }]);
    expect(await mudar(c, { concluidaEm: FIM })).toBe(400);
  });

  it("serviço de mais de sete dias atrás: as duas horas ficam as informadas, sem acerto depois", async () => {
    vi.setSystemTime(new Date("2026-12-28T13:00:00Z"));
    const p = await osPendente();
    expect(await horas(p.atividadeId)).toEqual({ status: "EM_ANDAMENTO", iniciadaEm: new Date(INICIO), concluidaEm: new Date(FIM) });
    expect(await p.subir(p.medicao(), p.op("concluir", { dados: { resumo: "Limpeza feita.", terminoEm: FIM } }))).toEqual([true, true]);
    expect(await horas(p.atividadeId)).toEqual({ status: "CONCLUIDA", iniciadaEm: new Date(INICIO), concluidaEm: new Date(FIM) });
  });

  it("no app do técnico, o cartão não corre desde o dia do serviço; outra OS em andamento segue contando", async () => {
    entrarTecnico();
    const r = await chamar("tecnico/ordens", { clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", descricao: "Limpeza do Split Salão", feitoEm: INICIO, registroDepois: { chave: randomUUID(), terminoEm: FIM } });
    const op = (atividadeId: string, tipo: string, em: string) => ({ id: randomUUID(), atividadeId, em, tipo });
    await chamar("tecnico/sync", { operacoes: [op(r.json.atividadeId, "iniciar", INICIO)] });
    const comum = await chamar("tecnico/ordens", { clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", descricao: "Visita de agora" });
    const [i] = (await chamar("tecnico/sync", { agora: AGORA.toISOString(), operacoes: [op(comum.json.atividadeId, "iniciar", "2026-12-15T12:30:00.000Z")] })).json.resultados;
    expect(i.ok, JSON.stringify(i)).toBe(true);
    const { cartaoDaAtividade } = await import("@/lib/tecnico/dia");
    expect(await cartaoDaAtividade("e1", r.json.atividadeId)).toMatchObject({ status: "EM_ANDAMENTO", iniciadaEm: null, faltaCompletar: true });
    expect(await cartaoDaAtividade("e1", comum.json.atividadeId)).toMatchObject({ status: "EM_ANDAMENTO", iniciadaEm: "2026-12-15T12:30:00.000Z" });
    expect(await cartaoDaAtividade("e1", comum.json.atividadeId)).not.toHaveProperty("faltaCompletar");
  });

  it("com uma OS por vez, a registrada depois não segura a visita comum nem é segurada por ela", async () => {
    const umaPorVez = (appOsSimultaneas: string) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", appOsSimultaneas }, update: { appOsSimultaneas } });
    await umaPorVez("UMA");
    entrarTecnico();
    await prisma.atividadeOs.updateMany({ where: { empresaId: "e1", status: "EM_ANDAMENTO" }, data: { status: "AGENDADA" } });
    const op = (atividadeId: string, tipo: string, em: string, dados?: object) => ({ id: randomUUID(), atividadeId, em, tipo, ...(dados && { dados }) });
    const enviar = async (...operacoes: object[]) => (await chamar("tecnico/sync", { agora: AGORA.toISOString(), operacoes })).json.resultados as { ok: boolean; erro?: string }[];
    const nova = async (descricao: string, extra: object = {}) => (await chamar("tecnico/ordens", { clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", descricao, ...extra })).json.atividadeId as string;
    const feita = await nova("Limpeza do Split Depósito", { feitoEm: INICIO, registroDepois: { chave: randomUUID(), terminoEm: FIM } });
    await chamar("tecnico/sync", { operacoes: [op(feita, "iniciar", INICIO)] });
    const pausa = randomUUID(), [a, b] = [await nova("Visita A"), await nova("Visita B")];
    // Chegar na A com a registrada em andamento: passa
    expect(await enviar(op(a, "avisoCliente", AGORA.toISOString(), { evento: "CHEGOU" }), op(a, "iniciar", AGORA.toISOString()))).toMatchObject([{ ok: true }, { ok: true }]);
    // A visita comum em andamento segue segurando a B
    expect((await enviar(op(b, "avisoCliente", AGORA.toISOString(), { evento: "CHEGOU" })))[0].ok).toBe(false);
    // A registrada que tinha sido pausada volta a ser completada mesmo com a A em andamento, e mantém as horas do serviço
    expect(await enviar(op(feita, "pausar", AGORA.toISOString(), { clientId: pausa, motivoId: null, motivo: "Almoço/intervalo", impedimento: false }), op(feita, "retomar", AGORA.toISOString(), { pausaClientId: pausa }))).toMatchObject([{ ok: true }, { ok: true }]);
    expect(await prisma.atividadeOs.findUnique({ where: { id: feita }, select: { iniciadaEm: true, concluidaEm: true } })).toEqual({ iniciadaEm: new Date(INICIO), concluidaEm: new Date(FIM) });
    await umaPorVez("MESMO_LOCAL");
  });
});
