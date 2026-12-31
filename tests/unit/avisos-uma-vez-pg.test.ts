/**
 * CAÇA DOS AVISOS (22/12) em PostgreSQL real, com CANAIS FALSOS (web-push e Resend simulados: nada sai da máquina).
 * Prova, do evento ao aparelho: chega uma vez, à pessoa certa, da empresa certa, no canal ligado; o toque abre a tela
 * certa; quem desligou e quem saiu da empresa não recebem; 50 juntos viram um resumo; o sino zera ao ler.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/avisos-uma-vez-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_avisos_uma_vez_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const h = vi.hoisted(() => ({
  sessao: null as any, pendentes: [] as (() => unknown)[],
  push: [] as { endpoint: string; msg: any }[], emails: [] as { to: string | string[]; subject: string; html: string }[], emailFalha: false,
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { h.pendentes.push(fn); } }));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn(async (s: { endpoint: string }, corpo: string) => { h.push.push({ endpoint: s.endpoint, msg: JSON.parse(corpo) }); }) } }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { if (h.emailFalha) return { error: { message: "fora do ar" } }; h.emails.push(m); return { data: { id: "x" } }; } }; } }));

const depoisDaResposta = async () => { while (h.pendentes.length) await h.pendentes.shift()!(); };
const para = (aparelho: string) => h.push.filter((p) => p.endpoint.endsWith(`/${aparelho}`)).map((p) => p.msg);
const dia = (n: number, hora = 12) => new Date(Date.UTC(2027, 0, n, hora));

async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("avisos: uma vez, para a pessoa certa (PostgreSQL real, canais falsos)", () => {
  let prisma: any;
  let ev: typeof import("@/lib/push/eventos");
  let srv: typeof import("@/lib/push/servidor");
  let n = 0;

  /** Uma OS com uma atividade por colaborador pedido */
  async function novaOs(tecnicos: string[], extra: Record<string, unknown> = {}) {
    n++;
    const id = `os${n}`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", descricao: "Serviço", criadoPorId: "uAna", status: "AGENDADA", ...extra } });
    const atividades: string[] = [];
    for (const [i, t] of tecnicos.entries()) {
      const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: id, titulo: `Visita ${i + 1}`, status: "AGENDADA", dataAgendada: dia(10 + i), tecnicoId: t } });
      atividades.push(a.id);
    }
    return { id, atividades };
  }
  const logarAna = () => { h.sessao = { user: { id: "uAna", name: "Ana", email: "ana@clima.exemplo", empresaId: "e1", empresaNome: "Clima", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-com-tamanho-suficiente";
    process.env.NEXT_PUBLIC_APP_URL = "https://app.exemplo";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ev = await import("@/lib/push/eventos");
    srv = await import("@/lib/push/servidor");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "c@x.test" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@x.test" },
      { id: "e3", nome: "Encerrada", cnpj: "11.222.333/0001-81", email: "p@x.test", ativo: false },
    ] });
    const u = (id: string, empresaId: string, role: string, email: string, extra = {}) => ({ id, empresaId, nome: id, email, senha: "x", role, ...extra });
    await prisma.usuario.createMany({ data: [
      u("uAna", "e1", "ADMIN", "ana@clima.exemplo"), u("uCarlos", "e1", "TECNICO", "carlos@clima.exemplo"), u("uRosa", "e1", "TECNICO", "rosa@clima.exemplo"),
      u("uSaiu", "e1", "TECNICO", "saiu@clima.exemplo"), u("uGerenteSaiu", "e1", "GERENTE", "gerente@clima.exemplo", { ativo: false }),
      u("uOutra", "e2", "ADMIN", "dono@outra.exemplo"), u("uEncerrada", "e3", "ADMIN", "dono@encerrada.exemplo"),
    ] });
    const t = (id: string, nome: string, email: string, extra = {}) => ({ id, empresaId: "e1", nome, cpf: id, telefone: "1", email, ...extra });
    // "Saiu": a ficha do colaborador foi inativada, mas o login continua ativo (é o que o sistema faz ao inativar a ficha)
    await prisma.tecnico.createMany({ data: [
      t("tCarlos", "Carlos", "carlos@clima.exemplo"), t("tRosa", "Rosa", "rosa@clima.exemplo"), t("tSaiu", "Saiu", "saiu@clima.exemplo", { ativo: false }),
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "44.555.666/0001-77" } });
    const sub = (id: string, userId: string, empresaId = "e1") => ({ id, userId, empresaId, endpoint: `https://push.exemplo/${id}`, p256dh: "p", auth: "a" });
    await prisma.pushSubscription.createMany({ data: [sub("ana", "uAna"), sub("carlos", "uCarlos"), sub("rosa", "uRosa"), sub("saiu", "uSaiu"), sub("outra", "uOutra", "e2"), sub("encerrada", "uEncerrada", "e3")] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.com" });
    h.push.length = 0; h.emails.length = 0; h.pendentes.length = 0; h.emailFalha = false;
    await prisma.pushEnvio.deleteMany({});
    await prisma.preferenciaUsuario.deleteMany({});
  });

  describe("sino (24/12): o aviso some quando o assunto foi visto ou resolvido", () => {
    const aviso = (usuarioId: string, chave: string, url: string, extra = {}) => ({ empresaId: usuarioId === "uOutra" ? "e2" : "e1", usuarioId, tipo: "OS_NOVA", chave, titulo: "Aviso", corpo: "texto", url, ...extra });
    const porLer = async (usuarioId: string) => (await prisma.pushEnvio.findMany({ where: { usuarioId, lidoEm: null }, orderBy: { chave: "asc" }, select: { chave: true } })).map((x: any) => x.chave);

    it("abrir a OS por qualquer caminho baixa os avisos dela, só os da pessoa; abrir a lista não baixa nada", async () => {
      await prisma.pushEnvio.createMany({ data: [
        aviso("uAna", "a", "/ordens/abc"), aviso("uAna", "b", "/ordens/abc?aba=comentarios"), aviso("uAna", "c", "/ordens/abcd"), aviso("uAna", "d", "/ocorrencias?id=p1"),
        aviso("uRosa", "e", "/ordens/abc"), aviso("uOutra", "f", "/ordens/abc"),
      ] });
      logarAna();
      for (const lista of ["/ordens", "/ordens/nova", "/ocorrencias", "/ordens?busca=x"]) expect((await rota("api/notificacoes", "POST", { aberto: lista })).status, lista).toBe(400);
      expect((await rota("api/notificacoes", "POST", { aberto: "/ordens/abc" })).json).toEqual({ ok: true, marcadas: 2 });
      expect(await porLer("uAna")).toEqual(["c", "d"]);
      expect((await rota("api/notificacoes", "POST", { aberto: "/ocorrencias?id=p1" })).json.marcadas).toBe(1);
      expect([await porLer("uRosa"), await porLer("uOutra")]).toEqual([["e"], ["f"]]);
    });

    it("o que outra pessoa resolveu sai do número de todos: impedimento retomado e solicitação triada; o que está de pé fica", async () => {
      const os = await novaOs(["tCarlos", "tRosa"]);
      const pausa = (id: string, atividadeId: string, fim: Date | null) => prisma.atividadePausa.create({ data: { id, empresaId: "e1", atividadeId, motivo: "Falta de peça/material", impedimento: true, inicio: dia(1), fim, pausadoPorId: "uCarlos", clientId: id } });
      await pausa("pausaFim", os.atividades[0], dia(2)); await pausa("pausaAberta", os.atividades[1], null);
      const nova = await novaOs([], { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO" });
      const { SOLICITACAO_PENDENTE } = await import("@/lib/solicitacoes");
      const pendente = await prisma.ordemServico.count({ where: { id: nova.id, ...SOLICITACAO_PENDENTE } });
      await prisma.pushEnvio.createMany({ data: [
        aviso("uAna", "impedimento:pausaAberta", "/ordens/x"), aviso("uAna", "impedimento:pausaFim", "/ordens/x"), aviso("uRosa", "impedimento:pausaFim", "/ordens/x"),
        aviso("uAna", `portal:${os.id}`, "/ordens/x"), aviso("uAna", `portal:${nova.id}`, "/ordens/x"), aviso("uAna", "z-outro", "/ordens/x"),
      ] });
      await ev.verificarEsquecidas("e1");
      expect(await porLer("uAna")).toEqual(["impedimento:pausaAberta", ...(pendente ? [`portal:${nova.id}`] : []), "z-outro"]);
      expect(pendente).toBe(1);
      expect(await porLer("uRosa")).toEqual([]);
      expect(await prisma.pushEnvio.count()).toBe(6); // a lista do sino continua com todos
    });

    it("atividade esquecida: a de ontem não avisa de madrugada, a de hoje entra no lugar dela, e concluir ou cancelar a OS dá baixa", async () => {
      const os = await novaOs(["tCarlos"]);
      const inicio = new Date("2027-01-18T14:00:00Z");
      await prisma.atividadeOs.update({ where: { id: os.atividades[0] }, data: { status: "EM_ANDAMENTO", iniciadaEm: inicio } });
      const as = (iso: string) => ev.verificarEsquecidas("e1", new Date(iso));
      const deCarlos = async () => (await porLer("uCarlos")).filter((c: string) => c.startsWith(`esquecida:${os.atividades[0]}:`));
      await as("2027-01-19T02:00:00Z"); // 23 h do mesmo dia
      const primeira = await deCarlos();
      expect(primeira).toHaveLength(1);
      await as("2027-01-19T03:10:00Z"); // 0h10
      expect(await deCarlos()).toEqual(primeira);
      await as("2027-01-19T10:05:00Z"); // 7h05
      const segunda = await deCarlos();
      expect(segunda).toHaveLength(1);
      expect(segunda[0]).toContain(":dia:2027-01-19");
      const { contarPausasDoSino } = await import("@/lib/pausas/servidor");
      const antes = await contarPausasDoSino("e1");
      await prisma.atividadePausa.create({ data: { id: "pausaCanc", empresaId: "e1", atividadeId: os.atividades[0], motivo: "Sem acesso", impedimento: true, inicio, fim: null, pausadoPorId: "uCarlos", clientId: "pausaCanc" } });
      expect((await contarPausasDoSino("e1")).impedimentosAbertos).toBe(antes.impedimentosAbertos + 1);
      await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
      expect((await contarPausasDoSino("e1")).impedimentosAbertos).toBe(antes.impedimentosAbertos);
      await prisma.atividadePausa.delete({ where: { id: "pausaCanc" } });
      await as("2027-01-20T12:00:00Z");
      expect(await deCarlos()).toEqual([]);
      expect(await prisma.pushEnvio.count({ where: { chave: { contains: ":dia:2027-01-20" }, url: `/ordens/${os.id}` } })).toBe(0);
    });

    it("quem registra a pendência técnica não recebe o próprio aviso; os outros responsáveis recebem", async () => {
      await prisma.pmocOcorrencia.create({ data: { id: "oc1", empresaId: "e1", clienteId: "c1", tipo: "RECLAMACAO", descricao: "Reclamação fictícia", data: new Date(), gravidade: "MEDIA", responsaveis: ["uAna", "uCarlos"], criadoPorId: "uAna" } });
      (await import("@/lib/ocorrencias/avisos-server")).avisarAbertura("oc1");
      await depoisDaResposta();
      expect((await prisma.pushEnvio.findMany({ where: { chave: "ocorrencia-aberta:oc1" }, select: { usuarioId: true } })).map((x: any) => x.usuarioId)).not.toContain("uAna");
    });
  });

  describe("push: a pessoa certa", () => {
    it("ex-colaborador (ficha inativa, login ainda aberto) não recebe; o colega recebe", async () => {
      const os = await novaOs(["tSaiu", "tCarlos"]);
      await ev.notificarAtribuicao(os.atividades[0], ["tSaiu"]);
      await ev.notificarAtribuicao(os.atividades[1], ["tCarlos"]);
      expect(para("saiu")).toEqual([]);
      expect(para("carlos").map((m) => m.titulo)).toHaveLength(1);
      // nem o aviso que vai direto ao usuário, sem passar pela ficha
      await srv.enviarPush({ empresaId: "e1", tipo: "OS_NOVA", alcance: "pessoal", usuarios: ["uSaiu"], chave: "direto", mensagem: { titulo: "x", corpo: "", url: "/tecnico", tag: "x" } });
      expect(para("saiu")).toEqual([]);
    });

    it("empresa inativa e outra empresa não recebem", async () => {
      const m = { titulo: "x", corpo: "", url: "/ordens", tag: "x" };
      await srv.enviarPush({ empresaId: "e3", tipo: "OS_CANCELADA", alcance: "escritorio", usuarios: ["uEncerrada"], chave: "e3", mensagem: m });
      await srv.enviarPush({ empresaId: "e1", tipo: "OS_CANCELADA", alcance: "escritorio", usuarios: ["uOutra"], chave: "e2", mensagem: m });
      expect(h.push).toEqual([]);
    });

    it("quem desligou o tipo não recebe, nem no resumo", async () => {
      const { CHAVE_PREFERENCIA_PUSH } = await import("@/lib/push/tipos");
      const mandar = () => srv.comResumoDePush(async () => {
        for (let i = 0; i < 8; i++) await srv.enviarPush({ empresaId: "e1", tipo: "ORCAMENTO_RESPOSTA", alcance: "escritorio", usuarios: ["uAna"], chave: `orc${i}`, mensagem: { titulo: "x", corpo: "", url: "/orcamentos", tag: "x" } });
      });
      await prisma.preferenciaUsuario.create({ data: { usuarioId: "uAna", chave: CHAVE_PREFERENCIA_PUSH, valor: { ORCAMENTO_RESPOSTA: false } } });
      await mandar();
      expect(h.push).toEqual([]);
      await prisma.preferenciaUsuario.deleteMany({});
      await mandar(); // ligado de novo: o mesmo caminho entrega
      expect(para("ana")).toHaveLength(1);
    });
  });

  describe("push: uma vez", () => {
    it("mover a visita trocando colaborador e horário: quem entrou recebe um aviso só", async () => {
      logarAna();
      const os = await novaOs(["tCarlos"]);
      const r = await rota("api/linha-do-tempo/mover", "POST", { atividadeId: os.atividades[0], de: "tCarlos", para: "tRosa", dia: "2027-01-10", hora: "14:00", confirmarConflito: true });
      expect(r.status).toBe(200);
      await depoisDaResposta();
      expect(para("rosa").map((m) => m.titulo)).toHaveLength(1);
      expect(para("rosa")[0].titulo).toMatch(/^Nova OS/);
    });

    it("a visita que foi para outro dia e voltou avisa cada mudança; a mesma mudança repetida, não", async () => {
      const os = await novaOs(["tCarlos"]);
      const id = os.atividades[0];
      const mover = async (de: Date, a: Date) => { await prisma.atividadeOs.update({ where: { id }, data: { dataAgendada: a } }); await ev.notificarReagendamento("e1", id, de); };
      await mover(dia(10), dia(11)); await ev.notificarReagendamento("e1", id, dia(10));
      expect(para("carlos")).toHaveLength(1);
      await mover(dia(11), dia(10)); await mover(dia(10), dia(11));
      expect(para("carlos")).toHaveLength(3);
    });

    it("dois processos ao mesmo tempo: um aviso", async () => {
      const os = await novaOs(["tCarlos"]);
      await Promise.all([1, 2, 3, 4].map(() => ev.notificarAtribuicao(os.atividades[0], ["tCarlos"])));
      expect(para("carlos")).toHaveLength(1);
    });

    it("cancelada, reaberta e cancelada de novo em outro dia avisa outra vez; a que já não está cancelada, não", async () => {
      const os = await novaOs(["tCarlos"], { status: "CANCELADA" });
      await ev.notificarOsCancelada("e1", os.id, null, dia(1)); await ev.notificarOsCancelada("e1", os.id, null, dia(1, 15));
      expect(para("carlos")).toHaveLength(1);
      await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "AGENDADA" } });
      await ev.notificarOsCancelada("e1", os.id, null, dia(2));
      expect(para("carlos")).toHaveLength(1);
      await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
      await ev.notificarOsCancelada("e1", os.id, null, dia(2));
      expect(para("carlos")).toHaveLength(2);
    });
  });

  describe("push: 50 juntos viram um resumo", () => {
    it("cancelar 50 OS em massa: o colaborador recebe UM aviso com a contagem, que abre a agenda", async () => {
      logarAna();
      const ids: string[] = [];
      for (let i = 0; i < 50; i++) ids.push((await novaOs(["tCarlos"])).id);
      const r = await rota("api/acoes-massa", "POST", { entidade: "ordens", acao: "inativar", ids, motivo: "Contrato encerrado" });
      expect(r.status).toBe(200);
      await depoisDaResposta();
      expect(await prisma.ordemServico.count({ where: { id: { in: ids }, status: "CANCELADA" } })).toBe(50);
      expect(para("carlos")).toHaveLength(1);
      expect(para("carlos")[0]).toMatchObject({ titulo: "50 avisos: OS cancelada", url: "/tecnico?ver=agenda", tag: "resumo-os_cancelada" });
      // cada OS fica registrada (a mesma ação repetida não avisa de novo)
      expect(await prisma.pushEnvio.count({ where: { usuarioId: "uCarlos", tipo: "OS_CANCELADA", aparelhos: 1 } })).toBe(50);
    });

    it("até 5 juntos saem um por um", async () => {
      await srv.comResumoDePush(async () => { for (let i = 0; i < 5; i++) await ev.notificarAtribuicao((await novaOs(["tRosa"])).atividades[0], ["tRosa"]); });
      expect(para("rosa").map((m) => m.tag?.startsWith("resumo-") ?? false)).toEqual([false, false, false, false, false]);
    });

    it("50 em pedidos separados: 5 avisos e um resumo que se atualiza sem tocar de novo", async () => {
      for (let i = 0; i < 50; i++) await ev.notificarAtribuicao((await novaOs(["tCarlos"])).atividades[0], ["tCarlos"]);
      const m = para("carlos");
      expect(m.filter((x) => !x.tag?.startsWith("resumo-"))).toHaveLength(5);
      const resumos = m.filter((x) => x.tag?.startsWith("resumo-"));
      expect(new Set(resumos.map((x) => x.tag)).size).toBe(1); // no aparelho, um só: cada um substitui o anterior
      expect(resumos.filter((x) => !x.silencioso)).toHaveLength(1); // toca uma vez
      expect(resumos.at(-1).titulo).toBe("50 avisos: Nova OS atribuída");
    });

    it("60 atividades esquecidas: um resumo por rodada, e a 51ª em diante sai na conferência seguinte", async () => {
      const agora = new Date();
      for (let i = 0; i < 60; i++) {
        const os = await novaOs(["tCarlos"], { status: "EM_ANDAMENTO" });
        await prisma.atividadeOs.update({ where: { id: os.atividades[0] }, data: { status: "EM_ANDAMENTO", iniciadaEm: new Date(agora.getTime() - 3 * 86_400_000 - i * 60_000) } });
      }
      const avisadas = async () => (await prisma.pushEnvio.findMany({ where: { usuarioId: "uCarlos", tipo: "ATIVIDADE_ESQUECIDA" }, distinct: ["chave"] })).length;
      await ev.verificarEsquecidas("e1", agora);
      expect(para("carlos")).toHaveLength(1);
      expect(await avisadas()).toBe(50);
      await ev.verificarEsquecidas("e1", agora);
      expect(await avisadas()).toBe(60);
      await ev.verificarEsquecidas("e1", agora);
      expect(await avisadas()).toBe(60);
      expect(new Set(para("carlos").map((m) => m.tag)).size).toBe(1);
      await prisma.atividadeOs.updateMany({ where: { status: "EM_ANDAMENTO" }, data: { status: "CONCLUIDA" } });
    });
  });

  describe("push: o toque abre a tela certa", () => {
    it("OS de duas equipes: o aviso do aceite abre, para cada colaborador, a atividade DELE", async () => {
      const os = await novaOs(["tCarlos", "tRosa"], { status: "CONCLUIDA" });
      await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: os.id, token: `tk-${os.id}`, situacao: "CONFIRMADO", confirmadoEm: dia(20), avaliacao: 1, nome: "Cliente" } });
      await ev.notificarAceite("e1", os.id);
      expect(para("carlos")[0]?.url).toContain(os.atividades[0]);
      expect(para("rosa")[0]?.url).toContain(os.atividades[1]);
      expect(para("ana")[0]?.url).toBe(`/ordens/${os.id}`);
    });

    it("despesa aprovada: o colaborador abre o app; quem lançou pelo escritório abre Despesas de campo", async () => {
      for (const [i, usuarioId] of ["uCarlos", "uAna"].entries()) {
        await prisma.despesaCampo.create({ data: { id: `d${i}`, clientId: `d${i}`, empresaId: "e1", tecnicoId: "tCarlos", usuarioId, categoria: "PEDAGIO", valor: 10, data: dia(5), pagamento: "PROPRIO", status: "APROVADA" } });
        await ev.notificarDespesa({ empresaId: "e1", despesaId: `d${i}`, situacao: "APROVADA", autorUsuarioId: usuarioId, valor: 10, url: "/tecnico?ver=despesas" });
      }
      expect(para("carlos")[0]?.url).toBe("/tecnico?ver=despesas");
      expect(para("ana")[0]?.url).toBe("/financeiro/despesas-campo");
    });
  });

  describe("push: o aparelho", () => {
    const corpo = { endpoint: "https://push.exemplo/ana", keys: { p256dh: "p", auth: "a" } };
    it("revogado de longe não volta sozinho; ativar de novo no aparelho volta", async () => {
      logarAna();
      expect((await rota("api/push/aparelhos/[id]", "DELETE", undefined, { id: "ana" })).status).toBe(200);
      expect(await rota("api/push/subscribe", "POST", { ...corpo, automatico: true })).toMatchObject({ status: 409, json: { revogado: true } });
      expect(await prisma.pushSubscription.count({ where: { userId: "uAna" } })).toBe(0);
      expect((await rota("api/push/subscribe", "POST", corpo)).status).toBe(201);
      expect((await rota("api/push/subscribe", "POST", { ...corpo, automatico: true })).status).toBe(201);
    });
  });

  describe("sino: zera ao ler", () => {
    it("dois avisos lidos ao mesmo tempo ficam os dois lidos", async () => {
      logarAna();
      await Promise.all(["pmocsVencendo", "orcamentosVencendo", "estoqueNegativoCampo", "despesasCampo"].map((campo) => rota("api/alertas/lidos", "POST", { campo, assinatura: "2:" })));
      const { valor } = await prisma.preferenciaUsuario.findFirst({ where: { usuarioId: "uAna", chave: "sino:lidos" } });
      expect(Object.keys(valor).sort()).toEqual(["despesasCampo", "estoqueNegativoCampo", "orcamentosVencendo", "pmocsVencendo"]);
    });

    it("leu 1, resolveu, e chegou outro: o sino volta a contar", async () => {
      logarAna();
      const pc = (await rota("api/alertas", "GET")).json;
      const campo = "osSemTecnico";
      const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-ST1", clienteId: "c1", descricao: "Serviço", criadoPorId: "uAna", status: "AGENDADA" } });
      await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Sem ninguém", status: "AGENDADA", dataAgendada: new Date() } });
      const antes = (await rota("api/alertas", "GET")).json;
      expect(antes[campo]).toBe((pc[campo] ?? 0) + 1);
      const { assinaturaDoAviso } = await import("@/lib/alertas/lidos");
      await rota("api/alertas/lidos", "POST", { campo, assinatura: assinaturaDoAviso(antes, campo) });
      const lido = (await rota("api/alertas", "GET")).json;
      expect(lido.total).toBe(antes.total - antes[campo]);
      await prisma.atividadeOs.updateMany({ where: { ordemServicoId: os.id }, data: { tecnicoId: "tCarlos" } });
      expect((await rota("api/alertas", "GET")).json[campo]).toBe(pc[campo] ?? 0);
      await prisma.atividadeOs.updateMany({ where: { ordemServicoId: os.id }, data: { tecnicoId: null } });
      const novo = (await rota("api/alertas", "GET")).json;
      expect(novo.lidos).not.toContain(campo);
      expect(novo.total).toBe(antes.total);
    });
  });

  describe("e-mail", () => {
    beforeAll(async () => {
      const { criptografar } = await import("@/lib/crypto");
      await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_ficticia"), remetente: "avisos@clima.exemplo" } });
    });

    it("admissão assinada: quem gerou o convite e saiu da empresa não recebe", async () => {
      const { avisarRh } = await import("@/lib/admissao/admissao-server");
      const criar = (criadoPorId: string, i: number) => prisma.admissao.create({ data: { empresaId: "e1", colaboradorId: i ? "tRosa" : "tCarlos", criadoPorId, token: `h${i}`, expiraEm: dia(30), assinaturaNome: "Rosa", assinaturaEm: dia(3) } as any });
      expect(await avisarRh((await criar("uGerenteSaiu", 0)).id, "https://app.exemplo")).toMatchObject({ ok: false });
      expect(h.emails).toEqual([]);
      expect(await avisarRh((await criar("uAna", 1)).id, "https://app.exemplo")).toMatchObject({ ok: true });
      expect(h.emails.map((e) => e.to)).toEqual(["ana@clima.exemplo"]);
    });

    it("renovação de ART: o responsável técnico inativo não é o destino", async () => {
      const { carregarAlvo } = await import("@/lib/arts/renovacao-server");
      const art = await prisma.art.create({ data: { empresaId: "e1", numero: "ART-1", clienteId: "c1", tipo: "INDIVIDUAL", inicio: dia(1), termino: dia(20), responsavelTecnicoId: "tSaiu" } as any });
      expect((await carregarAlvo("e1", { artId: art.id, itemId: null }))?.rt).toBeNull();
      await prisma.empresa.update({ where: { id: "e1" }, data: { responsavelTecnicoId: "tRosa" } });
      expect((await carregarAlvo("e1", { artId: art.id, itemId: null }))?.rt?.nome).toBe("Rosa");
    });

    it("resumo financeiro: a rotina repetida no dia não manda de novo; se falhou, manda na seguinte", async () => {
      const { enviarResumosFinanceiros } = await import("@/lib/notificacoes-email/avisos-financeiros-server");
      const agora = new Date();
      await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Parcela", valor: 100, dataVencimento: new Date(agora.getTime() - 5 * 86_400_000), status: "A_RECEBER" } });
      await prisma.preferenciaUsuario.create({ data: { usuarioId: "uAna", chave: "email:tipos", valor: { RESUMO_FINANCEIRO: true } } });
      h.emailFalha = true;
      expect((await enviarResumosFinanceiros(agora)).enviados).toBe(0);
      h.emailFalha = false;
      expect((await enviarResumosFinanceiros(agora)).enviados).toBe(1);
      expect((await enviarResumosFinanceiros(agora)).enviados).toBe(0);
      expect(h.emails).toHaveLength(1);
    });

    it("lembrete de orçamento: cliente inativo não recebe; ativo recebe", async () => {
      process.env.CRON_SECRET = "segredo-ficticio-do-cron";
      await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { lembreteOrcNaoRespondido: true } });
      const antigo = new Date(Date.now() - 10 * 86_400_000);
      for (const [id, ativo] of [["cInativo", false], ["cAtivo", true]] as const) {
        await prisma.cliente.create({ data: { id, empresaId: "e1", nome: id, cpfCnpj: `doc-${id}`, email: `${id}@cliente.exemplo`, ativo } });
        await prisma.orcamento.create({ data: { empresaId: "e1", clienteId: id, codigo: `ORC-${id}`, nome: "Limpeza", criadoPorId: "uAna", status: "ENVIADO", enviadoEm: antigo, validadeEm: new Date(Date.now() + 30 * 86_400_000), tokenPublico: `tok-${id}` } });
      }
      const { GET } = await import("@/app/api/email/processar-lembretes/route");
      const r = await GET(new NextRequest("https://app.exemplo/api/email/processar-lembretes", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
      expect(r.status).toBe(200);
      expect(h.emails.map((e) => String(e.to))).toEqual(["cAtivo@cliente.exemplo"]);
      // Na linha do tempo do orçamento, com para quem foi
      expect(await prisma.orcamentoEvento.findMany({ where: { tipo: "LEMBRETE_EMAIL" }, select: { empresaId: true, detalhe: true, orcamento: { select: { codigo: true } } } }))
        .toEqual([{ empresaId: "e1", detalhe: "Sem resposta · cAtivo@cliente.exemplo", orcamento: { codigo: "ORC-cAtivo" } }]);
    });

    it("lembrete de orçamento: quem recebeu o orçamento (o contato A/C) recebe o lembrete", async () => {
      const { enviarLembreteOrcamento, enviarOrcamento } = await import("@/lib/email");
      await prisma.cliente.create({ data: { id: "cAC", empresaId: "e1", nome: "cAC", cpfCnpj: "doc-ac", email: "geral@cliente.exemplo" } });
      const ac = await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "cAC", nome: "Artur", email: "artur@cliente.exemplo" } });
      const o = await prisma.orcamento.create({ data: { empresaId: "e1", clienteId: "cAC", contatoClienteId: ac.id, codigo: "ORC-AC", nome: "Limpeza", criadoPorId: "uAna", status: "ENVIADO", enviadoEm: new Date(), tokenPublico: "tok-ac" } });
      const a = await enviarOrcamento(o.id), b = await enviarLembreteOrcamento(o.id, "nao_respondido");
      expect([a.para, a.cc]).toEqual([b.para, b.cc]);
      expect(b.para).toBe("artur@cliente.exemplo");
    });

    it("o e-mail saiu e só o registro falhou: conta como enviado (quem chama não manda outro)", async () => {
      const { enviarEmail } = await import("@/lib/email");
      await prisma.$executeRawUnsafe(`ALTER TABLE "email_logs" ADD CONSTRAINT "falha_ficticia" CHECK ("para" <> 'falha@cliente.exemplo')`);
      expect(await enviarEmail("e1", { tipo: "RELATORIO_AGENDADO", para: "falha@cliente.exemplo", variaveis: {} } as Parameters<typeof enviarEmail>[1])).toMatchObject({ ok: true });
      expect(h.emails).toHaveLength(1);
      await prisma.$executeRawUnsafe(`ALTER TABLE "email_logs" DROP CONSTRAINT "falha_ficticia"`);
    });

    it("30 orçamentos com prazo vencido: um e-mail por pessoa, uma vez", async () => {
      const { processarAvisosPendencias } = await import("@/lib/orcamentos/pendencia-server");
      const ontem = new Date(Date.now() - 86_400_000);
      for (let i = 0; i < 30; i++) {
        const os = await novaOs([], { status: "CONCLUIDA" });
        await prisma.osPendenciaOrcamento.create({ data: { empresaId: "e1", ordemServicoId: os.id, origem: "CONCLUSAO", prazoEm: ontem, avisoEm: ontem } });
      }
      expect((await processarAvisosPendencias()).vencidas).toBe(30);
      expect(h.emails.map((e) => [e.to, e.subject])).toEqual([["ana@clima.exemplo", "30 orçamentos com prazo vencido"]]);
      expect(h.emails[0].html).toContain("/ordens?orcamento=");
      expect((await processarAvisosPendencias()).vencidas).toBe(0);
      expect(h.emails).toHaveLength(1);
    });
  });
  // App do gestor no celular (5): pagamento recebido e contas que vencem hoje
  describe("avisos do financeiro no celular", () => {
    const conta = (id: string, extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
      id, empresaId: "e1", numero: `REC-${id}`, clienteId: "c1", descricao: "Manutenção", valor: 480, dataVencimento: dia(20, 0), status: "A_RECEBER", ...extra } });
    const agora = dia(20, 13);
    beforeAll(async () => {
      const semReceber = permissoesTotais(); (semReceber as any).financeiro = { ...(semReceber as any).financeiro, contasReceber: false };
      await prisma.perfilAcesso.create({ data: { id: "pfSemReceber", empresaId: "e1", nome: "Só a pagar", permissoes: semReceber } });
      await prisma.usuario.createMany({ data: [
        { id: "uDono", empresaId: "e1", nome: "Dono", email: "dono@clima.exemplo", senha: "x", role: "ADMIN" },
        { id: "uPagar", empresaId: "e1", nome: "Pagar", email: "pagar@clima.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pfSemReceber" },
      ] });
      await prisma.pushSubscription.createMany({ data: ["uDono", "uPagar"].map((userId) => ({ id: userId, userId, empresaId: "e1", endpoint: `https://push.exemplo/${userId}`, p256dh: "p", auth: "a" })) });
    });
    afterAll(async () => { await prisma.usuario.deleteMany({ where: { id: { in: ["uDono", "uPagar"] } } }); });

    it("boleto pago: avisa quem vê o Contas a receber, uma vez, com o valor que entrou; o técnico e a outra empresa, não", async () => {
      const { notificarRecebimento } = await import("@/lib/push/eventos-financeiro");
      await conta("b1", { status: "RECEBIDO", valorRecebido: 480 });
      const r = await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "b1", valor: 480, jurosMulta: 9.6, data: dia(20, 0), origem: "BOLETO" } });
      await notificarRecebimento("e1", r.id, agora);
      await notificarRecebimento("e1", r.id, agora);
      expect(h.push.map((p) => p.endpoint.split("/").pop()).sort()).toEqual(["ana", "uDono"]);
      const [m] = para("ana");
      expect(m.titulo.replace(/\u00a0/g, " ")).toBe("Pagamento recebido: R$ 489,60");
      expect(m.corpo).toBe("Mercado Exemplo · REC-b1 · boleto pago");
      expect(m.url).toBe("/financeiro/contas-receber?conta=b1");
    });

    it("registrado à mão: avisa os outros, nunca quem registrou; o antigo e o estornado não avisam", async () => {
      const { notificarRecebimento } = await import("@/lib/push/eventos-financeiro");
      await conta("m1", { valorRecebido: 100 });
      const base = { empresaId: "e1", contaReceberId: "m1", valor: 100, origem: "MANUAL", usuarioId: "uAna" };
      const r = await prisma.contaReceberRecebimento.create({ data: { ...base, data: dia(19, 0) } });
      const antigo = await prisma.contaReceberRecebimento.create({ data: { ...base, data: dia(2, 0) } });
      const estornado = await prisma.contaReceberRecebimento.create({ data: { ...base, data: dia(20, 0), estornadoEm: agora } });
      for (const x of [r, antigo, estornado]) await notificarRecebimento("e1", x.id, agora);
      expect(para("ana")).toEqual([]);
      expect(para("uDono").map((m) => [m.titulo.replace(/\u00a0/g, " "), m.corpo])).toEqual([["Recebimento parcial: R$ 100,00", "Mercado Exemplo · REC-m1 · registrado por uAna"]]);
    });

    it("sem aparelho ativado, o recebimento e o boleto pago de conta já recebida ficam no sino", async () => {
      const { notificarBoletoSemBaixa, notificarRecebimento } = await import("@/lib/push/eventos-financeiro");
      await prisma.usuario.create({ data: { id: "uSino", empresaId: "e1", nome: "Só o sino", email: "sino@clima.exemplo", senha: "x", role: "ADMIN" } });
      await conta("s1", { status: "RECEBIDO", valorRecebido: 480 });
      const r = await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "s1", valor: 480, data: dia(20, 0), origem: "BOLETO" } });
      await notificarRecebimento("e1", r.id, agora);
      await notificarBoletoSemBaixa("e1", "s1", 480);
      const doSino = async (usuarioId: string) => (await prisma.pushEnvio.findMany({ where: { usuarioId }, orderBy: { chave: "asc" } })).map((e: any) => [e.titulo.replace(/\u00a0/g, " "), e.corpo]);
      expect(await doSino("uSino")).toEqual([
        ["Boleto pago de conta já recebida: R$ 480,00", "Mercado Exemplo · REC-s1 · veja se o cliente pagou duas vezes"],
        ["Pagamento recebido: R$ 480,00", "Mercado Exemplo · REC-s1 · boleto pago"],
      ]);
      expect(await doSino("uPagar")).toEqual([]);
      expect(para("uSino")).toEqual([]);
      await prisma.usuario.delete({ where: { id: "uSino" } });
    });

    it("30 boletos pagos na mesma conferência: um resumo por pessoa, que abre o Contas a receber", async () => {
      const { notificarRecebimento } = await import("@/lib/push/eventos-financeiro");
      const { agendarPush, comLoteDePush } = await import("@/lib/push/eventos");
      await conta("l1", { status: "RECEBIDO", valor: 3000, valorRecebido: 3000 });
      const rs = await Promise.all(Array.from({ length: 30 }, () => prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "l1", valor: 100, data: dia(20, 0), origem: "BOLETO" } })));
      await comLoteDePush(async () => { for (const r of rs) agendarPush(() => notificarRecebimento("e1", r.id, agora)); });
      await depoisDaResposta();
      expect(para("ana").map((m) => [m.titulo, m.url])).toEqual([["30 pagamentos recebidos", "/financeiro/contas-receber"]]);
      expect(para("uDono")).toHaveLength(1);
    });

    it("contas que vencem hoje: um aviso por dia, e cada pessoa só com o lado que vê", async () => {
      const { avisarContasDoDia } = await import("@/lib/push/eventos-financeiro");
      await prisma.contaReceber.deleteMany({ where: { empresaId: "e1", id: { in: ["b1", "m1"] }, recebimentos: { none: {} } } });
      await prisma.contaReceber.updateMany({ where: { empresaId: "e1" }, data: { dataVencimento: dia(1, 0) } });
      await conta("v1"); await conta("v2", { valor: 20 });
      await prisma.contaPagar.create({ data: { id: "p1", empresaId: "e1", numero: "PAG-1", descricao: "Aluguel", fornecedor: "Imobiliária Exemplo", valorTotal: 300, saldoRestante: 300, dataVencimento: dia(20, 0), status: "PENDENTE" } });
      await avisarContasDoDia("e1", agora); await avisarContasDoDia("e1", dia(20, 18));
      const limpo = (m: any) => [m.titulo, m.corpo.replace(/\u00a0/g, " "), m.url];
      expect(para("uDono").map(limpo)).toEqual([["3 contas vencem hoje", "A pagar: R$ 300,00 (1) · A receber: R$ 500,00 (2)", "/financeiro"]]);
      expect(para("uPagar").map(limpo)).toEqual([["1 conta vence hoje", "A pagar: R$ 300,00 (1)", "/financeiro/contas-pagar?card=VENCE_HOJE"]]);
      expect(para("carlos")).toEqual([]);
      h.push.length = 0;
      await avisarContasDoDia("e2", agora);
      expect(h.push).toEqual([]);
    });
  });
});
