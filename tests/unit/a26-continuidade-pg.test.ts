/**
 * A26 — CONTINUIDADE ENTRE EQUIPES NA MESMA OS, no PostgreSQL REAL e pelas rotas reais (dados fictícios):
 *  - a próxima atividade traz a anterior (quem fez, o resumo, o recado) e os equipamentos pendentes;
 *  - cada equipamento conta para uma atividade só (409 com os conflitos), e "Atender de novo (refazer)" passa de
 *    propósito: na criação da atividade, no vínculo do escritório e no do app (a fila);
 *  - o "Recado para a próxima equipe": escritório, app (só quem é da atividade) e junto do concluir;
 *  - o retrato da atividade no app leva a continuidade (anterior, recado e a conversa da OS);
 *  - a conversa da OS (canal OS): quem participa, a lista e a chave no app, o escritório, o aviso, nunca nas outras
 *    conversas, desligada na empresa (some) e só leitura (OS concluída há mais dos dias, ou cancelada);
 *  - outra empresa nunca.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/a26-continuidade-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_CONVERSA_OS_DESLIGADA, MSG_CONVERSA_OS_FECHADA, MSG_FORA_DA_CONVERSA_OS } from "@/lib/os/continuidade";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a26_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
const push = vi.hoisted(() => ({ envios: [] as any[], comAparelho: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => push.comAparelho),
  enviarPush: vi.fn(async (p: any) => { push.envios.push(p); return { enviados: p.usuarios.length }; }),
}));

const TOTAIS = permissoesTotais();
const como = (u: Record<string, unknown>) => { sessao.atual = { user: u }; };
const comoAdmin = (empresaId = "e1") => como({ id: empresaId === "e1" ? "uA" : "uX", name: "adm", email: "adm@exemplo.test", empresaId, role: "ADMIN", permissoes: TOTAIS, tecnicoId: null });
const TEC = { ana: ["uAna", "tAna"], beto: ["uBeto", "tBeto"], caio: ["uCaio", "tCaio"] } as const;
const comoTec = (quem: keyof typeof TEC) => {
  const [id, tecnicoId] = TEC[quem];
  como({ id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId });
};

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, atividadeId: string, resto: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...resto });
const naOs = (atividadeId: string, texto: string, clientId: string = randomUUID()) => op("comentario", atividadeId, { dados: { clientId, texto, canal: "OS" } });
const conversaApp = (c?: string) => chamar("tecnico/conversas", "GET", {}, undefined, c ? `?c=${encodeURIComponent(c)}` : "");
const listaApp = async () => (await chamar("tecnico/conversas", "GET", {}, undefined, "?lista=1")).json.conversas as any[];
const textos = (ms: any[]) => (ms ?? []).map((m) => m.texto);

describe.skipIf(!URL_PG)("A26: continuidade entre equipes na mesma OS (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const agora = new Date();
  const horas = (h: number) => new Date(agora.getTime() + h * 3_600_000);
  const dias = (d: number) => new Date(agora.getTime() + d * 86_400_000);
  const configurar = (dados: Record<string, unknown>) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", ...dados }, update: dados });

  /**
   * Uma OS da unidade, com a atividade da Ana (Equipe 3) já concluída: o eq1 atendido e o eq2 pendente (com o motivo);
   * e a do Beto agendada, sem equipamento. Cada caso usa a sua (os números não se repetem).
   */
  async function cenario(extra: { status?: string; dataConclusao?: Date | null } = {}) {
    const k = ++n;
    const os = `os${k}`, aAna = `aAna${k}`, aBeto = `aBeto${k}`;
    await prisma.ordemServico.create({ data: { id: os, empresaId: "e1", numero: `OS-${4474 + k}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Manutenção", status: extra.status ?? "EM_ANDAMENTO", dataConclusao: extra.dataConclusao ?? null } });
    await prisma.atividadeOs.create({ data: {
      id: aAna, empresaId: "e1", ordemServicoId: os, titulo: "Preventiva", tipoOsId: "tpCorr", tecnicoId: "tAna", equipeId: "eq3", status: "CONCLUIDA",
      iniciadaEm: horas(-5), concluidaEm: horas(-3), dataAgendada: horas(-5), resumo: "Limpeza feita no Split Sala.", criadoEm: horas(-6),
      tecnicosEquipe: { create: [{ tecnicoId: "tAna" }] },
    } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: aAna, equipamentoId: "eq1", feito: true, feitoEm: horas(-4), feitoPorId: "tAna" },
      { atividadeId: aAna, equipamentoId: "eq2", feito: false, necessidade: "Trocar capacitor", observacao: "Peça em falta" },
    ] });
    await prisma.atividadeOs.create({ data: {
      id: aBeto, empresaId: "e1", ordemServicoId: os, titulo: "Retorno", tipoOsId: "tpCorr", tecnicoId: "tBeto", status: "AGENDADA",
      dataAgendada: horas(-1), criadoEm: horas(-2), tecnicosEquipe: { create: [{ tecnicoId: "tBeto" }] },
    } });
    return { os, aAna, aBeto, numero: `OS-${4474 + k}` };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      "tecnico/sync", "tecnico/conversas", "tecnico/atividades/[atividadeId]", "tecnico/atividades/[atividadeId]/recado",
      "ordens/[id]/continuidade", "ordens/[id]/atividades", "ordens/[id]/atividades/[atividadeId]/equipamentos",
      "ordens/[id]/atividades/[atividadeId]/recado", "ordens/[id]/conversa-os", "ordens/[id]/comentarios", "configuracoes",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, nome: string, empresaId = "e1", role = "TECNICO") => ({ id, empresaId, nome, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role });
    await prisma.usuario.createMany({ data: [
      usuario("uA", "Bia Escritório", "e1", "ADMIN"), usuario("uAna", "Ana Lima"), usuario("uBeto", "Beto Souza"), usuario("uCaio", "Caio Reis"),
      usuario("uX", "Xavier Outra", "e2", "ADMIN"),
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2" }] });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    for (const [id, nome, cpf, email] of [["tAna", "Ana Lima", "1", "uana"], ["tBeto", "Beto Souza", "2", "ubeto"], ["tCaio", "Caio Reis", "3", "ucaio"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf, telefone: "1", email: `${email}@exemplo.test`, competencias: { connect: { id: "tpCorr" } } } });
    }
    await prisma.equipe.create({ data: { id: "eq3", empresaId: "e1", nome: "3", liderId: "tAna", membros: { connect: [{ id: "tAna" }] } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" },
      { id: "unX", empresaId: "e2", clienteId: "c2", nome: "Matriz da Outra" },
    ] });
    const eq = (id: string, nome: string, empresaId = "e1", unidadeId = "un1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split Sala"), eq("eq2", "Split Copa"), eq("eq3", "Split Recepção"), eq("eqX", "Split da Outra", "e2", "unX")] });
    await prisma.ordemServico.create({ data: { id: "osX", empresaId: "e2", numero: "OS-9001", clienteId: "c2", unidadeId: "unX", criadoPorId: "uX", descricao: "Da outra" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    push.envios.length = 0;
    push.comAparelho = [];
    await configurar({ conversaOsAtiva: true, conversaOsDiasLeitura: 30 });
  });

  describe("a próxima atividade", () => {
    it("traz a anterior (quem fez, o resumo, o recado) e os pendentes com o motivo; OS de outra empresa: 404", async () => {
      const c = await cenario();
      await prisma.atividadeOs.update({ where: { id: c.aAna }, data: { recadoProxima: "Levar escada grande", recadoProximaPorId: "uAna", recadoProximaEm: horas(-3) } });
      comoAdmin();
      const r = await chamar("ordens/[id]/continuidade", "GET", { id: c.os });
      expect(r.status).toBe(200);
      expect(r.json.anterior).toMatchObject({ id: c.aAna, titulo: "Preventiva", resumo: "Limpeza feita no Split Sala.", recado: "Levar escada grande", recadoPor: "Ana Lima" });
      expect(r.json.anterior.executores).toContain("Ana Lima");
      expect(r.json.pendentes).toEqual([{ equipamentoId: "eq2", nome: expect.stringContaining("Split Copa"), motivo: "Trocar capacitor · Peça em falta", atividade: "Preventiva" }]);
      expect((await chamar("ordens/[id]/continuidade", "GET", { id: "osX" })).status).toBe(404);
      comoAdmin("e2");
      expect((await chamar("ordens/[id]/continuidade", "GET", { id: c.os })).status).toBe(404);
    });

    it("criar a continuação: liga a anterior e leva os pendentes; o já atendido é recusado (409, com o motivo) e o refazer passa marcado", async () => {
      const c = await cenario();
      comoAdmin();
      const base = { titulo: "Continuação", tipoOsId: "tpCorr", tecnicoIds: ["tCaio"], responsavelId: "tCaio", atividadeAnteriorId: c.aAna };
      const ok = await chamar("ordens/[id]/atividades", "POST", { id: c.os }, { ...base, equipamentoIds: ["eq2"] });
      expect(ok.status, JSON.stringify(ok.json)).toBeLessThan(300);
      const nova = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: c.os, titulo: "Continuação" }, include: { equipamentos: true } });
      expect(nova.atividadeAnteriorId).toBe(c.aAna);
      expect(nova.equipamentos.map((e: any) => [e.equipamentoId, e.refazer])).toEqual([["eq2", false]]);
      // o eq2 agora está em aberto na continuação; o eq1 já foi atendido pela Ana
      const nao = await chamar("ordens/[id]/atividades", "POST", { id: c.os }, { ...base, titulo: "Outra", equipamentoIds: ["eq1", "eq2", "eq3"] });
      expect(nao.status).toBe(409);
      expect(nao.json.conflitos.map((x: any) => [x.equipamentoId, x.tipo])).toEqual([["eq1", "ATENDIDO"], ["eq2", "EM_ABERTO"]]);
      expect(nao.json.conflitos[0].mensagem).toMatch(/^Split Sala.* já foi atendido na atividade "Preventiva"\. Para atender de novo, use Refazer\.$/);
      expect(await prisma.atividadeOs.count({ where: { ordemServicoId: c.os, titulo: "Outra" } })).toBe(0);
      const refeita = await chamar("ordens/[id]/atividades", "POST", { id: c.os }, { ...base, titulo: "Refazer", equipamentoIds: ["eq1"], refazer: ["eq1"] });
      expect(refeita.status, JSON.stringify(refeita.json)).toBeLessThan(300);
      const r = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: c.os, titulo: "Refazer" }, include: { equipamentos: true } });
      expect(r.equipamentos.map((e: any) => [e.equipamentoId, e.refazer])).toEqual([["eq1", true]]);
    });

    it("a anterior tem de ser da mesma OS; o equipamento, do cliente da OS", async () => {
      const c = await cenario();
      const d = await cenario();
      comoAdmin();
      const base = { titulo: "X", tipoOsId: "tpCorr", tecnicoIds: ["tCaio"], responsavelId: "tCaio" };
      const outraOs = await chamar("ordens/[id]/atividades", "POST", { id: c.os }, { ...base, atividadeAnteriorId: d.aAna });
      expect([outraOs.status, outraOs.json.erro]).toEqual([400, "A atividade anterior não é desta OS."]);
      const outroCliente = await chamar("ordens/[id]/atividades", "POST", { id: c.os }, { ...base, equipamentoIds: ["eqX"] });
      expect(outroCliente.status).toBe(400);
      expect(outroCliente.json.erro).not.toContain("competência");
      expect(await prisma.atividadeOs.count({ where: { ordemServicoId: c.os, titulo: "X" } })).toBe(0);
    });
  });

  describe("cada equipamento conta para uma atividade só", () => {
    it("o vínculo do escritório: 409 com os conflitos; com refazer, entra marcado", async () => {
      const c = await cenario();
      comoAdmin();
      const p = { id: c.os, atividadeId: c.aBeto };
      const nao = await chamar("ordens/[id]/atividades/[atividadeId]/equipamentos", "POST", p, { equipamentoIds: ["eq1"] });
      expect(nao.status).toBe(409);
      expect(nao.json.conflitos).toEqual([expect.objectContaining({ equipamentoId: "eq1", atividadeId: c.aAna, tipo: "ATENDIDO" })]);
      // o pendente (não feito na concluída) entra sem refazer
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/equipamentos", "POST", p, { equipamentoIds: ["eq2"] })).status).toBeLessThan(300);
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/equipamentos", "POST", p, { equipamentoIds: ["eq1"], refazer: ["eq1"] })).status).toBeLessThan(300);
      const v = await prisma.atividadeEquipamento.findMany({ where: { atividadeId: c.aBeto }, orderBy: { equipamentoId: "asc" } });
      expect(v.map((x: any) => [x.equipamentoId, x.refazer])).toEqual([["eq1", true], ["eq2", false]]);
    });

    it("o vínculo pelo app (a fila): a mesma recusa e o mesmo refazer", async () => {
      const c = await cenario();
      comoTec("beto");
      const [nao] = await sync([op("vincular", c.aBeto, { equipamentoIds: ["eq1"] })]);
      expect(nao.ok).toBe(false);
      expect(nao.status).toBe(409);
      const [sim] = await sync([op("vincular", c.aBeto, { equipamentoIds: ["eq1"], refazer: ["eq1"] })]);
      expect(sim.ok, JSON.stringify(sim)).toBe(true);
      expect((await prisma.atividadeEquipamento.findFirst({ where: { atividadeId: c.aBeto, equipamentoId: "eq1" } })).refazer).toBe(true);
    });
  });

  describe("o recado para a próxima equipe", () => {
    it("o escritório escreve (aparado) e apaga; a cancelada não leva; outra empresa, 404", async () => {
      const c = await cenario();
      comoAdmin();
      const p = { id: c.os, atividadeId: c.aAna };
      const r = await chamar("ordens/[id]/atividades/[atividadeId]/recado", "PUT", p, { texto: "  Disjuntor do quadro 2 desligado  " });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ recado: "Disjuntor do quadro 2 desligado", recadoPor: "Bia Escritório" });
      expect((await chamar("ordens/[id]/continuidade", "GET", { id: c.os })).json.anterior.recado).toBe("Disjuntor do quadro 2 desligado");
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/recado", "PUT", p, { texto: "   " })).json).toEqual({ recado: null, recadoPor: null, recadoEm: null });
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/recado", "PUT", p, { texto: "x", extra: 1 })).status).toBe(400);
      await prisma.atividadeOs.update({ where: { id: c.aBeto }, data: { status: "CANCELADA" } });
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/recado", "PUT", { id: c.os, atividadeId: c.aBeto }, { texto: "x" })).status).toBe(409);
      comoAdmin("e2");
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/recado", "PUT", p, { texto: "x" })).status).toBe(404);
    });

    it("no app: quem é da atividade escreve (também depois de concluída); quem não é, não", async () => {
      const c = await cenario();
      comoTec("ana");
      const r = await chamar("tecnico/atividades/[atividadeId]/recado", "PUT", { atividadeId: c.aAna }, { texto: "Falta o Split Copa" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json).toMatchObject({ recado: "Falta o Split Copa", recadoPor: "Ana Lima" });
      comoTec("caio");
      const nao = await chamar("tecnico/atividades/[atividadeId]/recado", "PUT", { atividadeId: c.aAna }, { texto: "Outro" });
      expect(nao.status).toBeGreaterThanOrEqual(400);
      expect((await prisma.atividadeOs.findUnique({ where: { id: c.aAna } })).recadoProxima).toBe("Falta o Split Copa");
    });

    it("vai junto do concluir; a próxima atividade mostra no retrato do app (com a conversa da OS)", async () => {
      const c = await cenario();
      comoTec("beto");
      expect((await sync([op("iniciar", c.aBeto)]))[0].ok).toBe(true);
      const [r] = await sync([op("concluir", c.aBeto, { dados: { resumo: "Capacitor trocado.", recadoProxima: "  Voltar para o Split Recepção  " } })]);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      const b = await prisma.atividadeOs.findUnique({ where: { id: c.aBeto } });
      expect(b).toMatchObject({ status: "CONCLUIDA", recadoProxima: "Voltar para o Split Recepção", recadoProximaPorId: "uBeto" });
      // a próxima, do Caio: o retrato traz a do Beto (a última concluída)
      await prisma.atividadeOs.create({ data: { id: `aCaio${n}`, empresaId: "e1", ordemServicoId: c.os, titulo: "Fechamento", tipoOsId: "tpCorr", tecnicoId: "tCaio", status: "AGENDADA", dataAgendada: horas(-1), tecnicosEquipe: { create: [{ tecnicoId: "tCaio" }] } } });
      comoTec("caio");
      const ret = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: `aCaio${n}` });
      expect(ret.status).toBe(200);
      expect(ret.json.continuidade.anterior).toMatchObject({ id: c.aBeto, recado: "Voltar para o Split Recepção", recadoPor: "Beto Souza", resumo: "Capacitor trocado." });
      expect(ret.json.continuidade.recado).toEqual({ recado: null, recadoPor: null, recadoEm: null });
      expect(ret.json.continuidade.conversaOs).toEqual({ chave: `os:${c.os}`, somenteLeitura: false });
      await configurar({ conversaOsAtiva: false });
      expect((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: `aCaio${n}` })).json.continuidade.conversaOs).toBeNull();
    });
  });

  describe("a conversa da OS", () => {
    it("quem tem atividade na OS escreve pela fila; os outros da OS e o escritório recebem o aviso; quem não tem, 403", async () => {
      const c = await cenario();
      comoTec("ana");
      const [r] = await sync([naOs(c.aAna, "O disjuntor foi trocado?", "ana-1")]);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      const m = await prisma.osComentario.findFirst({ where: { clientId: "ana-1" } });
      expect(m).toMatchObject({ canal: "OS", ordemServicoId: c.os, paraUsuarioId: null, usuarioId: "uAna" });
      // o aviso: a Equipe 3 perguntou; o Beto (da OS) no app, o escritório na OS
      push.comAparelho = ["uA", "uAna", "uBeto"];
      const { notificarMensagem } = await import("@/lib/push/eventos");
      await notificarMensagem({ empresaId: "e1", comentarioId: m.id, osId: c.os, autorId: "uAna", paraUsuarioId: null, origem: "APP", texto: m.texto, canal: "OS" });
      expect(push.envios.map((p) => [p.alcance, p.usuarios])).toEqual([["pessoal", ["uBeto"]], ["escritorio", ["uA"]]]);
      const daBeto = push.envios[0].mensagem({ restrito: true });
      expect(daBeto).toMatchObject({ titulo: `Pergunta da Equipe 3 sobre a ${c.numero}`, corpo: "Ana Lima: O disjuntor foi trocado?", url: `/tecnico?ver=chat&c=os%3A${c.os}`, tag: `conversa-os-${c.os}` });
      expect(push.envios[1].mensagem.url).toBe(`/ordens/${c.os}#conversa-os`);
      // o Caio não tem atividade nesta OS
      comoTec("caio");
      const caio = await sync([naOs(c.aAna, "Entrei?")]);
      expect(caio[0]).toMatchObject({ ok: false, status: 403 });
      expect((await conversaApp(`os:${c.os}`)).status).toBe(403);
      expect((await conversaApp(`os:${c.os}`)).json.erro).toBe(MSG_FORA_DA_CONVERSA_OS);
    });

    it("no app: a lista mostra a conversa (não lidas e a atividade); abrir lê; nunca aparece na conversa principal", async () => {
      const c = await cenario();
      comoTec("ana");
      await sync([naOs(c.aAna, "Deixei a escada no depósito")]);
      comoTec("beto");
      const item = (await listaApp()).find((x) => x.chave === `os:${c.os}`);
      expect(item).toMatchObject({ nome: `Conversa da ${c.numero}`, detalhe: "Equipes da OS", naoLidas: 1, atividadeId: c.aBeto });
      const aberta = await conversaApp(`os:${c.os}`);
      expect(aberta.status).toBe(200);
      expect(textos(aberta.json.mensagens)).toEqual(["Deixei a escada no depósito"]);
      expect(aberta.json).toMatchObject({ somenteLeitura: false, atividadeId: c.aBeto });
      expect((await listaApp()).find((x) => x.chave === `os:${c.os}`).naoLidas).toBe(0);
      expect(textos((await conversaApp()).json.mensagens)).not.toContain("Deixei a escada no depósito");
      // o Beto responde pela conversa: a mensagem vai pela atividade dele
      const [r] = await sync([naOs(c.aBeto, "Achei, obrigado")]);
      expect(r.ok).toBe(true);
      expect((await prisma.osComentario.findFirst({ where: { texto: "Achei, obrigado" } })).atividadeId).toBe(c.aBeto);
    });

    it("o escritório lê e escreve na OS; a mensagem não entra na conversa da OS de sempre (nem para o admin)", async () => {
      const c = await cenario();
      comoTec("ana");
      await sync([naOs(c.aAna, "Precisa de peça?")]);
      comoAdmin();
      const g = await chamar("ordens/[id]/conversa-os", "GET", { id: c.os });
      expect(g.status).toBe(200);
      expect(g.json).toMatchObject({ ativa: true, nome: `Conversa da ${c.numero}`, somenteLeitura: false, diasLeitura: 30 });
      expect(textos(g.json.mensagens)).toEqual(["Precisa de peça?"]);
      const p = await chamar("ordens/[id]/conversa-os", "POST", { id: c.os }, { texto: "Sim, o capacitor" });
      expect(p.status, JSON.stringify(p.json)).toBeLessThan(300);
      expect(p.json.mensagem.texto).toBe("Sim, o capacitor");
      expect((await chamar("ordens/[id]/conversa-os", "POST", { id: c.os }, { texto: "x", paraUsuarioId: "uAna" })).status).toBe(400);
      const principal = await chamar("ordens/[id]/comentarios", "GET", { id: c.os });
      expect(JSON.stringify(principal.json)).not.toContain("Precisa de peça?");
      expect(JSON.stringify(principal.json)).not.toContain("Sim, o capacitor");
      comoAdmin("e2");
      expect((await chamar("ordens/[id]/conversa-os", "GET", { id: c.os })).status).toBe(404);
    });

    it("desligada na empresa: some do app e do escritório (403 para escrever); as mensagens ficam guardadas", async () => {
      const c = await cenario();
      comoTec("ana");
      await sync([naOs(c.aAna, "Antes de desligar")]);
      await configurar({ conversaOsAtiva: false });
      expect((await sync([naOs(c.aAna, "Depois")]))[0]).toMatchObject({ ok: false, status: 403 });
      comoTec("beto");
      expect((await listaApp()).some((x) => x.chave === `os:${c.os}`)).toBe(false);
      expect((await conversaApp(`os:${c.os}`)).json.erro).toBe(MSG_CONVERSA_OS_DESLIGADA);
      comoAdmin();
      expect((await chamar("ordens/[id]/conversa-os", "GET", { id: c.os })).json).toEqual({ ativa: false, mensagens: [] });
      expect((await chamar("ordens/[id]/conversa-os", "POST", { id: c.os }, { texto: "x" })).status).toBe(403);
      expect(await prisma.osComentario.count({ where: { canal: "OS", ordemServicoId: c.os } })).toBe(1);
    });

    it("só leitura: OS concluída há mais dos dias (o reenvio da fila passa); 0 dias nunca fecha; cancelada fecha", async () => {
      const c = await cenario({ status: "CONCLUIDA", dataConclusao: dias(-40) });
      comoTec("ana");
      await configurar({ conversaOsDiasLeitura: 0 });
      expect((await sync([naOs(c.aAna, "Ainda aberta", "ana-ro")]))[0].ok).toBe(true);
      await configurar({ conversaOsDiasLeitura: 30 });
      expect((await sync([naOs(c.aAna, "Fechada?")]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_CONVERSA_OS_FECHADA });
      expect((await sync([naOs(c.aAna, "Ainda aberta", "ana-ro")]))[0].ok).toBe(true);
      comoTec("beto");
      expect((await listaApp()).some((x) => x.chave === `os:${c.os}`)).toBe(false);
      const aberta = await conversaApp(`os:${c.os}`);
      expect(aberta.json.somenteLeitura).toBe(true);
      expect(textos(aberta.json.mensagens)).toEqual(["Ainda aberta"]);
      comoAdmin();
      expect((await chamar("ordens/[id]/conversa-os", "GET", { id: c.os })).json.somenteLeitura).toBe(true);
      expect((await chamar("ordens/[id]/conversa-os", "POST", { id: c.os }, { texto: "x" })).status).toBe(409);
      const d = await cenario({ status: "CANCELADA" });
      expect((await chamar("ordens/[id]/conversa-os", "POST", { id: d.os }, { texto: "x" })).status).toBe(409);
    });

    it("Configurações salva a opção e os dias (0 a 365), só na empresa da sessão", async () => {
      comoAdmin();
      const r = await chamar("configuracoes", "PUT", {}, { conversaOsAtiva: false, conversaOsDiasLeitura: 7 });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { conversaOsAtiva: true, conversaOsDiasLeitura: true } })).toEqual({ conversaOsAtiva: false, conversaOsDiasLeitura: 7 });
      expect((await chamar("configuracoes", "PUT", {}, { conversaOsDiasLeitura: 366 })).status).toBe(400);
      expect((await chamar("configuracoes", "PUT", {}, { conversaOsDiasLeitura: -1 })).status).toBe(400);
      expect(await prisma.configuracao.findUnique({ where: { empresaId: "e2" }, select: { conversaOsAtiva: true, conversaOsDiasLeitura: true } })).toEqual({ conversaOsAtiva: true, conversaOsDiasLeitura: 30 });
    });
  });
});
