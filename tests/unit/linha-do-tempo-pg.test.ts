/**
 * LINHA DO TEMPO no servidor de verdade (PostgreSQL real):
 *  - as atividades do dia (dia de Brasília), com a situação; a solicitação pendente fica de fora; a OS inativada vem
 *    como Cancelada e não se move; "Ver só os próprios" e multiempresa;
 *  - os técnicos das linhas: os de campo ativos, mais quem tem atividade no dia; as equipes de cada um;
 *  - o mover: a permissão (ordens › editar), outra empresa (404), OS concluída (a mesma mensagem da Agenda), atividade
 *    já começada, a COMPETÊNCIA do técnico no tipo de OS, o CONFLITO (409 e "mover mesmo assim"), a troca de
 *    técnico (só quem estava na linha), da linha "Sem técnico", e o depois (data prevista, histórico, status).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/linha-do-tempo-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_linha_tempo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function mover(corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/linha-do-tempo/mover/route");
  const req = new NextRequest("http://localhost/api/linha-do-tempo/mover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req);
  return { status: res.status, json: await res.json().catch(() => null) };
}

const DIA = "2026-12-15";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);
/** 10:00 de Brasília */
const AGORA = br("10:00");

describe.skipIf(!URL_PG)("Linha do tempo — consulta do dia e o mover (PostgreSQL real)", () => {
  let prisma: any;
  let lib: typeof import("@/lib/operacao/atividades-do-dia-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lib = await import("@/lib/operacao/atividades-do-dia-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uV", empresaId: "e1", nome: "Vera Vendas", email: "vera@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "tPrev", empresaId: "e1", nome: "Preventiva" }, { id: "tCorr", empresaId: "e1", nome: "Corretiva" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}) =>
      prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "1", email: `${id}@exemplo.test`, competencias: { connect: [{ id: "tPrev" }] }, ...extra } });
    await tec("tAna", "Ana Campo");
    await tec("tBia", "Bia Campo");
    await tec("tCaio", "Caio Sem Competência", { competencias: { connect: [] } });
    await tec("tDani", "Dani Escritório", { tipoEquipe: "ADMINISTRATIVO" });
    await tec("tEdu", "Edu Inativo", { ativo: false });
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Equipe Norte", liderId: "tAna", membros: { connect: [{ id: "tBia" }] } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Santa Clara", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz", latitude: -16.68, longitude: -49.25 } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let n = 0;
  async function os(atividades: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
    n++;
    const criada = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-${String(n).padStart(4, "0")}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", status: "AGENDADA", descricao: "x",
      ...extra,
    } });
    const ids: string[] = [];
    for (const a of atividades) {
      const { equipe, ...dados } = a as any;
      const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: criada.id, titulo: "Visita", tipoOsId: "tPrev", ...dados } });
      if (equipe) await prisma.atividadeTecnico.createMany({ data: (equipe as string[]).map((tecnicoId) => ({ atividadeId: at.id, tecnicoId })) });
      ids.push(at.id);
    }
    return { id: criada.id, ids };
  }

  beforeEach(async () => {
    como();
    await prisma.osHistorico.deleteMany({});
    await prisma.atividadePausa.deleteMany({});
    await prisma.atividadeAviso.deleteMany({});
    await prisma.atividadeTecnico.deleteMany({});
    await prisma.atividadeOs.deleteMany({});
    await prisma.ordemServico.deleteMany({});
  });

  describe("as atividades do dia", () => {
    it("só as do dia de Brasília, com a situação, o deslocamento e o nome fantasia", async () => {
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 90 }]);
      await os([{ tecnicoId: "tAna", dataAgendada: br("23:30", "2026-12-14") }]); // ontem às 23:30 (= 02:30Z do dia 15)
      await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: a.ids[0], evento: "A_CAMINHO", dia: new Date(`${DIA}T00:00:00Z`), registradoEm: br("08:20"), usuarioId: "uA" } });
      const lista = await lib.atividadesDoDia("e1", { id: "uA", role: "OPERADOR", permissoes: permissoesTotais() }, DIA, AGORA);
      expect(lista).toHaveLength(1);
      expect(lista[0]).toMatchObject({ id: a.ids[0], cliente: "Santa Clara", situacao: "EM_DESLOCAMENTO", movel: true, tecnicoIds: ["tAna"], unidade: { nome: "Matriz", lat: -16.68 } });
      expect(lista[0].deslocamento).toEqual({ de: br("08:20").toISOString(), ate: null });
    });

    it("pendente, impedida, concluída; a OS inativada vem como Cancelada e não se move; a solicitação pendente fica de fora", async () => {
      await os([{ dataAgendada: br("08:00") }]);
      const imp = await os([{ tecnicoId: "tBia", dataAgendada: br("09:00"), status: "EM_ANDAMENTO", iniciadaEm: br("09:05") }], { status: "EM_ANDAMENTO" });
      await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: imp.ids[0], motivo: "Falta de peça", impedimento: true, inicio: br("09:40"), clientId: "p1" } });
      await os([{ tecnicoId: "tBia", dataAgendada: br("11:00"), status: "CONCLUIDA", iniciadaEm: br("11:00"), concluidaEm: br("11:50") }], { status: "CONCLUIDA" });
      await os([{ tecnicoId: "tAna", dataAgendada: br("13:00") }], { status: "CANCELADA" });
      await os([{ tecnicoId: "tAna", dataAgendada: br("14:00") }], { status: "AGUARDANDO_ATENDIMENTO", origem: "PORTAL_CLIENTE" });
      const lista = await lib.atividadesDoDia("e1", { id: "uA", role: "OPERADOR", permissoes: permissoesTotais() }, DIA, AGORA);
      expect(lista.map((a) => [a.situacao, a.movel])).toEqual([["PENDENTE", true], ["IMPEDIDA", false], ["CONCLUIDA", false], ["CANCELADA", false]]);
    });

    it("Ver só os próprios: só as OS da pessoa; outra empresa não vê nada", async () => {
      await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }]);
      await os([{ tecnicoId: "tAna", dataAgendada: br("10:00") }], { criadoPorId: "uV" });
      const vera = { id: "uV", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"], calendario: ["visualizar"] }) };
      expect(await lib.atividadesDoDia("e1", vera, DIA, AGORA)).toHaveLength(1);
      expect(await lib.atividadesDoDia("e2", { id: "uB", role: "OPERADOR", permissoes: permissoesTotais() }, DIA, AGORA)).toHaveLength(0);
    });

    it("as linhas: técnicos de campo ativos, mais quem tem atividade no dia; as equipes (membro ou líder)", async () => {
      const { tecnicos, equipes } = await lib.tecnicosDaOperacao("e1", ["tDani"]);
      expect(tecnicos.map((t) => t.id)).toEqual(["tAna", "tBia", "tCaio", "tDani"]);
      expect(tecnicos.find((t) => t.id === "tAna")!.equipeIds).toEqual(["eqNorte"]);
      expect(tecnicos.find((t) => t.id === "tBia")!.equipeIds).toEqual(["eqNorte"]);
      expect(equipes).toEqual([{ id: "eqNorte", nome: "Equipe Norte" }]);
      expect((await lib.tecnicosDaOperacao("e2")).tecnicos).toEqual([]);
    });

    it("quem está com o app aberto: o contato só vem quando pedido, pelo login da própria empresa", async () => {
      const contato = new Date("2026-12-15T12:59:00.000Z");
      await prisma.usuario.create({ data: { id: "uAna", empresaId: "e1", nome: "Ana Campo", email: "TANA@exemplo.test", senha: "x", ultimoContatoEm: contato } });
      const sem = (await lib.tecnicosDaOperacao("e1")).tecnicos;
      expect(sem.every((t) => !("contatoEm" in t))).toBe(true);
      const com = (await lib.tecnicosDaOperacao("e1", [], true)).tecnicos;
      expect(com.find((t) => t.id === "tAna")!.contatoEm).toBe(contato.toISOString());
      expect(com.find((t) => t.id === "tBia")!.contatoEm).toBeNull();
      expect((await lib.tecnicosDaOperacao("e2", [], true)).tecnicos).toEqual([]);
    });

    it("dia inválido não passa", () => {
      expect(lib.lerDia("2026-02-31")).toBeNull();
      expect(lib.lerDia("15/12/2026")).toBeNull();
      expect(lib.lerDia(DIA)).toBe(DIA);
    });
  });

  describe("mover (arrastar)", () => {
    it("muda a hora no mesmo técnico: grava, a data prevista acompanha, o histórico diz para onde foi", async () => {
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00"), semHorario: true }]);
      const r = await mover({ atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "10:30" });
      expect(r.status).toBe(200);
      const at = await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } });
      expect(at.dataAgendada.toISOString()).toBe(br("10:30").toISOString());
      expect(at.semHorario).toBe(false);
      expect((await prisma.ordemServico.findUnique({ where: { id: a.id } })).previsaoConclusao.toISOString()).toBe(br("10:30").toISOString());
      const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: a.id } });
      expect(h).toMatchObject({ acao: "OS reagendada", detalhes: "Movida para 15/12/2026 às 10:30 na Linha do tempo" });
    });

    it("duas pessoas (24/12): a hora que outra pessoa acabou de mudar não é desfeita; sem horário na tela também confere", async () => {
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }]);
      const base = { atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: DIA };
      expect((await mover({ ...base, hora: "11:00", horaNaTela: "09:00" })).status).toBe(200);
      const segunda = await mover({ ...base, hora: "14:00", horaNaTela: "09:00" }); // a tela dela ainda mostrava 9 h
      expect(segunda).toMatchObject({ status: 409, json: { codigo: "MUDOU" } });
      const hora = async () => (await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } })).dataAgendada.toISOString();
      expect(await hora()).toBe(br("11:00").toISOString());
      expect((await mover({ ...base, hora: "14:00", horaNaTela: null })).status).toBe(409);
      expect((await mover({ ...base, hora: "14:00", horaNaTela: "11:00" })).status).toBe(200);
      expect(await hora()).toBe(br("14:00").toISOString());
    });

    it("duas pessoas (24/12): a visita que o técnico acabou de começar não é excluída, e a situação trocada por cima pergunta antes", async () => {
      const rota = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/route");
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }, { tecnicoId: "tBia", dataAgendada: br("10:00") }, { tecnicoId: "tBia", dataAgendada: br("11:00") }]);
      const p = (atividadeId: string) => ({ params: Promise.resolve({ id: a.id, atividadeId }) });
      const pedir = (metodo: string, corpo?: unknown) => new NextRequest("http://localhost/x", { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
      await prisma.atividadeOs.update({ where: { id: a.ids[0] }, data: { status: "EM_ANDAMENTO", iniciadaEm: br("09:05") } });
      const r = await rota.DELETE(pedir("DELETE"), p(a.ids[0]) as any);
      expect([r.status, (await r.json()).erro]).toEqual([409, "Atividade já iniciada não pode ser excluída. Para tirá-la do fluxo, mude a situação para Cancelada."]);
      // O técnico já chegou ("Cheguei"), sem ter iniciado
      await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: a.ids[1], evento: "CHEGOU", dia: new Date(`${DIA}T00:00:00Z`), registradoEm: br("08:55"), usuarioId: "uA" } });
      expect((await rota.DELETE(pedir("DELETE"), p(a.ids[1]) as any)).status).toBe(409);
      expect((await rota.DELETE(pedir("DELETE"), p(a.ids[2]) as any)).status).toBe(200);
      expect(await prisma.atividadeOs.count({ where: { ordemServicoId: a.id } })).toBe(2);
      // A tela ainda mostrava "Agendada": cancelar pergunta; só grava por cima com a confirmação
      const put = await rota.PUT(pedir("PUT", { status: "CANCELADA", antes: { status: "AGENDADA" } }), p(a.ids[0]) as any);
      expect(put.status).toBe(409);
      expect(await put.json()).toMatchObject({ mudou: true, erro: expect.stringContaining("Situação: Em andamento") });
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } })).status).toBe("EM_ANDAMENTO");
      expect((await rota.PUT(pedir("PUT", { status: "CANCELADA", antes: { status: "AGENDADA" }, gravarPorCima: true }), p(a.ids[0]) as any)).status).toBe(200);
    });

    it("para outro técnico: troca só quem estava na linha; o novo vira o responsável", async () => {
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00"), equipe: ["tBia"] }]);
      // Bia sai da linha dela para a do Caio? Caio não tem competência em Preventiva
      expect((await mover({ atividadeId: a.ids[0], de: "tBia", para: "tCaio", dia: DIA, hora: "09:00" }))).toMatchObject({ status: 400, json: { erro: "Sem competência neste tipo de OS: Caio Sem Competência." } });
      await prisma.tecnico.update({ where: { id: "tCaio" }, data: { competencias: { connect: [{ id: "tPrev" }] } } });
      try {
        expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tCaio", dia: DIA, hora: "09:00" })).status).toBe(200);
        const at = await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] }, include: { tecnicosEquipe: true } });
        expect(at.tecnicoId).toBe("tCaio");
        expect(at.tecnicosEquipe.map((t: any) => t.tecnicoId)).toEqual(["tBia"]);
        const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: a.id } });
        expect(h.detalhes).toBe("Movida para 15/12/2026 às 09:00 na Linha do tempo (de Ana Campo para Caio Sem Competência)");
      } finally {
        await prisma.tecnico.update({ where: { id: "tCaio" }, data: { competencias: { set: [] } } });
      }
    });

    it("técnico inativo não recebe atividade nova", async () => {
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }]);
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tEdu", dia: DIA, hora: "09:00" })).status).toBe(400);
    });

    it("da linha Sem técnico para um técnico: ele passa a executar", async () => {
      const a = await os([{ dataAgendada: br("09:00") }]);
      expect((await mover({ atividadeId: a.ids[0], de: null, para: "tBia", dia: DIA, hora: "11:00" })).status).toBe(200);
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } })).tecnicoId).toBe("tBia");
      expect((await mover({ atividadeId: a.ids[0], de: "tBia", para: null, dia: DIA, hora: "11:00" })).status).toBe(400);
    });

    it("conflito: 409 com a lista; com a confirmação, move e o histórico registra", async () => {
      await os([{ tecnicoId: "tBia", dataAgendada: br("10:00"), duracaoMin: 60 }]);
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("08:00"), duracaoMin: 60 }]);
      const r = await mover({ atividadeId: a.ids[0], de: "tAna", para: "tBia", dia: DIA, hora: "10:30" });
      expect(r.status).toBe(409);
      expect(r.json.conflitos).toHaveLength(1);
      expect(r.json.conflitos[0]).toMatch(/^OS-\d+ às 10:00$/);
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } })).tecnicoId).toBe("tAna"); // nada mudou
      // encostar (às 11:00, quando a outra termina) não é conflito
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tBia", dia: DIA, hora: "11:00" })).status).toBe(200);
      expect((await mover({ atividadeId: a.ids[0], de: "tBia", para: "tBia", dia: DIA, hora: "10:15", confirmarConflito: true })).status).toBe(200);
      const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: a.id }, orderBy: { criadoEm: "desc" } });
      expect(h.detalhes).toMatch(/com conflito confirmado: OS-\d+ às 10:00$/);
    });

    it("a visita sem horário e a cancelada do técnico não contam como conflito", async () => {
      await os([{ tecnicoId: "tBia", dataAgendada: br("12:00"), semHorario: true }]);
      await os([{ tecnicoId: "tBia", dataAgendada: br("10:00"), status: "CANCELADA" }]);
      const a = await os([{ tecnicoId: "tBia", dataAgendada: br("08:00") }]);
      expect((await mover({ atividadeId: a.ids[0], de: "tBia", para: "tBia", dia: DIA, hora: "10:00" })).status).toBe(200);
      expect((await mover({ atividadeId: a.ids[0], de: "tBia", para: "tBia", dia: DIA, hora: "12:00" })).status).toBe(200);
    });

    it("D-65: hora nula na visita sem hora marcada troca só o técnico; com hora marcada, a hora fica", async () => {
      await os([{ tecnicoId: "tBia", dataAgendada: br("12:00") }]);
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("12:00"), semHorario: true }]);
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tBia", dia: DIA, hora: null })).status).toBe(200);
      const depois = await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } });
      expect([depois.tecnicoId, depois.semHorario, depois.dataAgendada.toISOString()]).toEqual(["tBia", true, br("12:00").toISOString()]);
      expect((await prisma.osHistorico.findFirst({ where: { ordemServicoId: a.id } })).detalhes).toBe("Movida para 15/12/2026 sem hora marcada na Linha do tempo (de Ana Campo para Bia Campo)");
      // Alguém marcou a hora enquanto a tela estava aberta: a hora marcada fica e o choque é conferido
      await prisma.atividadeOs.update({ where: { id: a.ids[0] }, data: { semHorario: false, dataAgendada: br("15:00") } });
      expect((await mover({ atividadeId: a.ids[0], de: "tBia", para: "tAna", dia: DIA, hora: null })).status).toBe(200);
      const marcada = await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } });
      expect([marcada.tecnicoId, marcada.semHorario, marcada.dataAgendada.toISOString()]).toEqual(["tAna", false, br("15:00").toISOString()]);
      // A competência continua valendo
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tCaio", dia: DIA, hora: null })).status).toBe(400);
    });

    it("as travas: OS concluída (a mesma mensagem da Agenda), atividade já começada, dia e hora inválidos", async () => {
      const fechada = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }], { status: "CONCLUIDA" });
      expect(await mover({ atividadeId: fechada.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "10:00" })).toMatchObject({ status: 422, json: { erro: "Não é possível reagendar OS concluída ou cancelada." } });
      const andando = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00"), status: "EM_ANDAMENTO" }], { status: "EM_ANDAMENTO" });
      expect((await mover({ atividadeId: andando.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "10:00" })).status).toBe(422);
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }]);
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: "2026-02-31", hora: "10:00" })).status).toBe(400);
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "25:00" })).status).toBe(400);
    });

    it("RBAC e multiempresa: sem ordens › editar, 403; outra empresa, 404; fora do Ver só os próprios, 404", async () => {
      const a = await os([{ tecnicoId: "tAna", dataAgendada: br("09:00") }]);
      como(montarPermissoes({ ordens: ["visualizar"], calendario: ["visualizar"] }));
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "10:00" })).status).toBe(403);
      como(permissoesTotais(), "e2", "uB");
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "10:00" })).status).toBe(404);
      como(montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"], calendario: ["visualizar"] }), "e1", "uV");
      expect((await mover({ atividadeId: a.ids[0], de: "tAna", para: "tAna", dia: DIA, hora: "10:00" })).status).toBe(404);
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.ids[0] } })).dataAgendada.toISOString()).toBe(br("09:00").toISOString());
    });
  });
});
