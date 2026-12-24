/**
 * "Exibir dados do cliente no app" vale também nos AVISOS (celular e sino), com PostgreSQL real e o serviço de push simulado:
 * desligado, o colaborador (modo técnico) recebe o aviso sem o nome do cliente nem o local; o escritório recebe com eles.
 * Ligado, tudo como antes. Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_push_cliente_${process.pid}`;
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

describe.skipIf(!URL_PG)("avisos do celular sem os dados do cliente (PostgreSQL real)", () => {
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

  const exibir = (v: boolean) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", appExibirDadosCliente: v }, update: { appExibirDadosCliente: v } });
  const CLIENTE = /Mercado do Zé|Comercial de Alimentos|Loja Centro/;

  /** Todo aviso que leva o cliente, um a um; devolve o que chegou a cada aparelho */
  async function todosOsAvisos() {
    const ev = await import("@/lib/push/eventos");
    const { notificarSaidaDaVisita } = await import("@/lib/push/saida-visita");
    const vc = await import("@/lib/push/visita-cancelada");
    const { avisarAbertura } = await import("@/lib/ocorrencias/avisos-server");
    const os = await novaOs([{ iniciadaEm: new Date() }]);
    await prisma.ordemServico.update({ where: { id: os.id }, data: { unidadeId: "un1" } });
    const v = os.visitas[0];
    const por: Record<string, [string, string][]> = {};
    const medir = async (nome: string, fn: () => unknown) => { limpar(); await fn(); await depoisDaResposta(); por[nome] = h.enviados.map((e) => [e.endpoint.replace("https://push.exemplo/", ""), `${e.msg.titulo} | ${e.msg.corpo}`]); };
    await medir("nova", () => ev.notificarAtribuicao(v, ["tCarlos"]));
    await medir("reagendada", () => ev.notificarReagendamento("e1", v, new Date("2026-01-01T12:00:00Z")));
    await medir("local", () => ev.notificarTrocaDeLocal("e1", os.id));
    await medir("saiu", () => notificarSaidaDaVisita({ empresaId: "e1", tecnicoId: "tRosa", atividadeIds: [v], trocou: true }));
    await medir("voltou", () => vc.notificarVisitaVoltou("e1", { atividadeId: v }));
    const comentario = (id: string, x: Record<string, unknown>) => ev.notificarMensagem({ empresaId: "e1", comentarioId: `${id}-${os.id}`, osId: os.id, autorId: "uAdmin", paraUsuarioId: null, origem: "ESCRITORIO", texto: "Trazer a escada", ...x } as never);
    await medir("chat da OS", () => comentario("c1", {}));
    await medir("chat com a pessoa", () => comentario("c2", { paraUsuarioId: "uCarlos" }));
    await medir("encarregado", () => comentario("c3", { canal: "ENCARREGADO", paraUsuarioId: "uCarlos", autorId: "uRosa" }));
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: os.id, situacao: "CONFIRMADO", confirmadoEm: new Date(), ressalva: "Faltou limpar a sala", token: `tk-${os.id}` } });
    await medir("aceite", () => ev.notificarAceite("e1", os.id));
    await prisma.atividadeOs.update({ where: { id: v }, data: { status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 30 * 3_600_000) } });
    await medir("esquecida", () => ev.verificarEsquecidas("e1"));
    const retrato = await vc.retratoDasVisitas(prisma, "e1", { id: v });
    await prisma.atividadeOs.update({ where: { id: v }, data: { status: "CANCELADA" } });
    await medir("visita cancelada", () => vc.notificarVisitaCancelada("e1", retrato));
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
    await medir("OS cancelada", () => ev.notificarOsCancelada("e1", os.id, "Cliente pediu"));
    const oc = await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", data: new Date(), descricao: "Vazamento", gravidade: "ALTA", clienteId: "c1", unidadeId: "un1", tipo: "PARADO", responsaveis: ["uAdmin"] } });
    await medir("pendência", () => avisarAbertura(oc.id));
    return { por, numero: `OS-${n}` };
  }
  beforeAll(async () => { await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } }); });

  it("ligado: o aviso leva o cliente e o local, como antes", async () => {
    await exibir(true);
    const { por } = await todosOsAvisos();
    for (const [nome, l] of Object.entries(por)) {
      expect(l.length, nome).toBeGreaterThan(0);
      for (const [quem, texto] of l) expect(`${nome} ${quem} ${texto}`).toMatch(CLIENTE);
    }
    expect(por.local[0][1]).toContain("Loja Centro");
  });

  it("desligado: o colaborador recebe todos, sem o cliente nem o local, no celular e no sino; o escritório vê o cliente", async () => {
    await exibir(false);
    await prisma.pushEnvio.deleteMany({});
    const { por, numero } = await todosOsAvisos();
    for (const [nome, l] of Object.entries(por)) {
      expect(l.length, nome).toBeGreaterThan(0);
      for (const [quem, texto] of l) {
        if (["admin", "fin"].includes(quem)) expect(`${nome} ${texto}`).toMatch(CLIENTE);
        else { expect(`${nome} ${texto}`).not.toMatch(CLIENTE); expect(texto).toContain(numero); expect(texto).not.toMatch(/\| ·|\| $/); }
      }
    }
    const doSino = await prisma.pushEnvio.findMany({ where: { usuarioId: { in: ["uCarlos", "uRosa"] } }, select: { titulo: true, corpo: true } });
    expect(doSino.length).toBeGreaterThan(9);
    expect(doSino.filter((a: any) => CLIENTE.test(`${a.titulo} ${a.corpo}`))).toEqual([]);
  });

  it("a chave de uma empresa não vale na outra", async () => {
    await exibir(false);
    await prisma.ordemServico.create({ data: { id: "osE2", empresaId: "e2", numero: "OS-E2", clienteId: "cE2", criadoPorId: "uOutra", descricao: "x", status: "AGENDADA" } });
    await prisma.atividadeOs.create({ data: { id: "vE2", empresaId: "e2", ordemServicoId: "osE2", titulo: "V", status: "AGENDADA", dataAgendada: amanha(), tecnicoId: "tCarlosE2" } });
    await (await import("@/lib/push/eventos")).notificarAtribuicao("vE2", ["tCarlosE2"]);
    expect(h.enviados.map((e) => e.msg.corpo)[0]).toContain("Cliente da outra");
  });
});
