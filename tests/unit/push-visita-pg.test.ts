/**
 * O TÉCNICO RECEBE NA HORA o que o escritório muda na visita, com PostgreSQL real e as rotas de verdade (o serviço de push é
 * simulado): cancelar e excluir só a visita, tirar visitas do plano, reabrir a OS cancelada e trocar o executor pelo PMOC
 * ou pela obra. Antes, nenhum desses caminhos avisava. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_push_visita_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const h = vi.hoisted(() => ({
  sessao: null as any,
  pendentes: [] as (() => unknown)[],
  enviados: [] as { endpoint: string; msg: any; ttl?: number }[],
  falhar: {} as Record<string, number>,
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { h.pendentes.push(fn); } }));
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(async (sub: { endpoint: string }, corpo: string, opcoes?: { TTL?: number }) => {
      const status = h.falhar[sub.endpoint];
      if (status) throw Object.assign(new Error("recusado"), { statusCode: status });
      h.enviados.push({ endpoint: sub.endpoint, msg: JSON.parse(corpo), ttl: opcoes?.TTL });
    }),
  },
}));

/** Roda o que ficou para depois da resposta (o `after`), na ordem */
async function depoisDaResposta() {
  while (h.pendentes.length) await h.pendentes.shift()!();
}
const CHAVES = { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.com" };
const ligar = () => Object.assign(process.env, CHAVES);
const desligar = () => { for (const k of Object.keys(CHAVES)) delete process.env[k]; };

const USUARIOS: Record<string, { empresaId: string; role: string; permissoes: Permissoes; tecnicoId: string | null; email: string }> = {
  uAdmin: { empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, email: "ana@clima.exemplo" },
  uFin: { empresaId: "e1", role: "OPERADOR", permissoes: PRESETS.FINANCEIRO, tecnicoId: null, email: "fin@clima.exemplo" },
  uCarlos: { empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tCarlos", email: "carlos@clima.exemplo" },
  uRosa: { empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tRosa", email: "rosa@clima.exemplo" },
  uOutra: { empresaId: "e2", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, email: "dono@outra.exemplo" },
  uCarlosE2: { empresaId: "e2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tCarlosE2", email: "carlos@clima.exemplo" },
};
const como = (id: keyof typeof USUARIOS) => {
  const u = USUARIOS[id];
  h.sessao = { user: { id, name: id, email: u.email, empresaId: u.empresaId, empresaNome: "x", role: u.role, permissoes: u.permissoes, tecnicoId: u.tecnicoId } };
};

async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
/** Quem recebeu (pelo aparelho) e o quê, desde a última limpeza */
const recebidos = () => h.enviados.map((e) => [e.endpoint.replace("https://push.exemplo/", ""), e.msg.titulo]);
const limpar = () => { h.enviados.length = 0; };

describe.skipIf(!URL_PG)("push da visita que muda (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@x.com" },
      { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.perfilAcesso.create({ data: { id: "pFin", empresaId: "e1", nome: "Financeiro", tipo: "FINANCEIRO", permissoes: PRESETS.FINANCEIRO } });
    for (const [id, u] of Object.entries(USUARIOS)) {
      await prisma.usuario.create({ data: { id, empresaId: u.empresaId, nome: id, email: u.email, senha: "x", role: u.role === "OPERADOR" ? "OPERADOR" : u.role, ...(id === "uFin" ? { perfilAcessoId: "pFin" } : {}) } });
    }
    await prisma.tecnico.createMany({ data: [
      { id: "tCarlos", empresaId: "e1", nome: "Carlos", cpf: "1", telefone: "1", email: "carlos@clima.exemplo" },
      { id: "tRosa", empresaId: "e1", nome: "Rosa", cpf: "2", telefone: "2", email: "rosa@clima.exemplo" },
      { id: "tCarlosE2", empresaId: "e2", nome: "Carlos da outra", cpf: "3", telefone: "3", email: "carlos@clima.exemplo" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Comercial de Alimentos Silva Ltda", nomeFantasia: "Mercado do Zé", cpfCnpj: "44.555.666/0001-77" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.444.555/0001-66" },
    ] });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva", colaboradoresCompetentes: { connect: [{ id: "tCarlos" }, { id: "tRosa" }] } } });
    // Um aparelho por pessoa (o Carlos tem dois: celular e tablet)
    const sub = (id: string, userId: string, empresaId: string) => ({ id, userId, empresaId, endpoint: `https://push.exemplo/${id}`, p256dh: "p", auth: "a" });
    await prisma.pushSubscription.createMany({ data: [
      sub("admin", "uAdmin", "e1"), sub("fin", "uFin", "e1"), sub("carlos-cel", "uCarlos", "e1"), sub("carlos-tab", "uCarlos", "e1"),
      sub("rosa", "uRosa", "e1"), sub("outra", "uOutra", "e2"), sub("carlos-e2", "uCarlosE2", "e2"),
    ] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { ligar(); limpar(); h.pendentes.length = 0; h.falhar = {}; });

  let n = 0;
  const amanha = (h = 12) => new Date(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) + `T${String(h).padStart(2, "0")}:00:00Z`);
  /** Uma OS com as visitas pedidas; o técnico é o Carlos se nada for dito */
  const novaOs = async (visitas: Record<string, unknown>[]) => {
    const id = `os${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", criadoPorId: "uAdmin", descricao: "Serviço", status: "AGENDADA" } });
    const ids: string[] = [];
    for (const [k, x] of visitas.entries()) {
      const vid = `${id}-v${k + 1}`; ids.push(vid);
      await prisma.atividadeOs.create({ data: { id: vid, empresaId: "e1", ordemServicoId: id, titulo: `Visita ${k + 1}`, status: "AGENDADA", dataAgendada: amanha(12 + k), tecnicoId: "tCarlos", ...x } });
    }
    return { id, visitas: ids };
  };
  const visita = (osId: string, atividadeId: string, metodo: string, corpo?: unknown) => rota("api/ordens/[id]/atividades/[atividadeId]", metodo, corpo, { id: osId, atividadeId });
  const titulos = () => recebidos().map(([a, t]) => `${a}: ${String(t).replace(/\s/g, " ")}`).sort();

  it("cancelar só a visita avisa quem ia (responsável e equipe), uma vez; concluída ou de dia passado não avisa", async () => {
    como("uAdmin");
    const os = await novaOs([{ tecnicosEquipe: { create: [{ tecnicoId: "tRosa" }] } }, {}, { dataAgendada: new Date("2026-01-10T12:00:00Z") }]);
    expect((await visita(os.id, os.visitas[0], "PUT", { status: "CANCELADA" })).status).toBe(200);
    await depoisDaResposta();
    expect(titulos()).toEqual([`carlos-cel: Visita retirada: OS-${n}`, `carlos-tab: Visita retirada: OS-${n}`, `rosa: Visita retirada: OS-${n}`]);
    expect(h.enviados[0].msg.corpo).toContain("Não precisa mais ir.");
    limpar();
    await visita(os.id, os.visitas[0], "PUT", { status: "CANCELADA" });
    await visita(os.id, os.visitas[2], "PUT", { status: "CANCELADA" });
    await depoisDaResposta();
    expect(titulos()).toEqual([]);
  });

  it("a visita cancelada que volta avisa de novo", async () => {
    como("uAdmin");
    const os = await novaOs([{ status: "CANCELADA" }, {}]);
    expect((await visita(os.id, os.visitas[0], "PUT", { status: "AGENDADA" })).status).toBe(200);
    await depoisDaResposta();
    expect(titulos()).toEqual([`carlos-cel: Visita de volta na agenda: OS-${n}`, `carlos-tab: Visita de volta na agenda: OS-${n}`]);
  });

  it("excluir a visita avisa com o que ela era; a recusada (com execução) não avisa", async () => {
    como("uAdmin");
    const os = await novaOs([{ tecnicoId: "tRosa" }, { status: "CONCLUIDA", concluidaEm: new Date() }]);
    expect((await visita(os.id, os.visitas[1], "DELETE")).status).toBe(409);
    expect((await visita(os.id, os.visitas[0], "DELETE")).status).toBe(200);
    await depoisDaResposta();
    expect(titulos()).toEqual([`rosa: Visita retirada: OS-${n}`]);
    expect(h.enviados[0].msg.corpo).toContain("Mercado do Zé");
  });

  it("gravação desfeita não avisa: a visita continua de pé", async () => {
    const os = await novaOs([{}]);
    const { notificarVisitaCancelada, retratoDasVisitas } = await import("@/lib/push/visita-cancelada");
    const antes = await retratoDasVisitas(prisma, "e1", { id: os.visitas[0] });
    expect(antes).toHaveLength(1);
    expect(await retratoDasVisitas(prisma, "e2", { id: os.visitas[0] })).toEqual([]); // outra empresa não lê
    await notificarVisitaCancelada("e1", antes);
    expect(titulos()).toEqual([]);
  });

  it("a OS cancelada e reaberta: um aviso ao cancelar e outro ao voltar, com as visitas juntas", async () => {
    como("uAdmin");
    const os = await novaOs([{}, {}]);
    expect((await rota("api/ordens/[id]", "DELETE", { motivo: "Cliente desistiu" }, { id: os.id })).status).toBe(200);
    await depoisDaResposta();
    expect(titulos()).toEqual([`carlos-cel: OS cancelada: OS-${n}`, `carlos-tab: OS cancelada: OS-${n}`]);
    limpar();
    expect((await rota("api/ordens/[id]", "PUT", { status: "ABERTA" }, { id: os.id })).status).toBe(200);
    await depoisDaResposta();
    expect(titulos()).toEqual(["carlos-cel: 2 visitas de volta na agenda", "carlos-tab: 2 visitas de volta na agenda"]);
  });

  it("troca de executor pelo PMOC ou pela obra: quem entrou recebe as visitas; quem saiu, um aviso só; a equipe da visita acompanha", async () => {
    await prisma.equipe.create({ data: { id: "eqVelha", empresaId: "e1", nome: "Velha", liderId: "tCarlos", membros: { connect: [{ id: "tCarlos" }] } } });
    const a = await novaOs([{ equipeId: "eqVelha", equipes: { create: [{ equipeId: "eqVelha" }] } }]), b = await novaOs([{}]);
    const { avisarTrocas, trocarExecutorDaAtividade } = await import("@/lib/executor-futuras-server");
    const avisos: import("@/lib/executor-futuras-server").TrocaFeita[] = [];
    await prisma.$transaction(async (tx: any) => {
      for (const [id, equipeId] of [[a.visitas[0], "eqVelha"], [b.visitas[0], null]] as const)
        expect(await trocarExecutorDaAtividade(tx, "e1", { id, tecnicoId: "tCarlos", equipeId }, { tecnicoId: "tRosa", equipeId: null } as never, "to1", avisos)).toHaveProperty("responsavel", "tRosa");
    });
    await avisarTrocas("e1", avisos);
    await depoisDaResposta();
    expect(await prisma.atividadeEquipe.count({ where: { atividadeId: a.visitas[0] } })).toBe(0);
    const t = titulos();
    expect(t.filter((x) => x.startsWith("rosa:"))).toEqual([`rosa: Nova OS: OS-${n - 1}`, `rosa: Nova OS: OS-${n}`]); // poucas: uma por visita; muitas, um resumo
    expect(t.filter((x) => x.startsWith("carlos-cel:"))).toHaveLength(1);
    expect(t.find((x) => x.startsWith("carlos-cel:"))).toContain("passaram para outro técnico");
  });

  it("outra empresa nunca recebe", async () => {
    como("uOutra");
    const os = await novaOs([{}]);
    expect((await visita(os.id, os.visitas[0], "PUT", { status: "CANCELADA" })).status).toBe(404);
    expect((await visita(os.id, os.visitas[0], "DELETE")).status).toBe(404);
    await depoisDaResposta();
    expect(titulos()).toEqual([]);
  });
});
