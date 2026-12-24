/**
 * "NOVA OS PARA VOCÊ" na atividade que nasce, em PostgreSQL real e pelas rotas de verdade (o serviço de push é simulado):
 * chega primeiro ao RESPONSÁVEL, depois aos adicionais, uma vez para cada pessoa. Atividade nova, OS criada com atividade,
 * solicitação aceita, visitas planejadas, troca do responsável e visita assumida por colega.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/aviso-nova-os-responsavel-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { instanteBR, partesBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_aviso_nova_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any, pendentes: [] as (() => unknown)[], push: [] as { aparelho: string; titulo: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { h.pendentes.push(fn); } }));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn(async (s: { endpoint: string }, corpo: string) => { h.push.push({ aparelho: s.endpoint.split("/").pop()!, titulo: JSON.parse(corpo).titulo }); }) } }));

async function rota(caminho: string, metodo: string, corpo: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
/** Os avisos que saíram depois da resposta, na ordem do envio: "bruno: Nova OS: OS-1" */
async function avisos() {
  while (h.pendentes.length) await h.pendentes.shift()!();
  return h.push.splice(0).map((p) => `${p.aparelho}: ${p.titulo}`);
}
const hoje = (hora: number) => { const p = partesBR(new Date()); return instanteBR(p.ano, p.mes, p.dia, hora, 0); };

describe.skipIf(!URL_PG)("Nova OS para você: primeiro o responsável, uma vez para cada pessoa (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const novaOs = async (extra: Record<string, unknown> = {}) => {
    const id = `os${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-X${n}`, clienteId: "c1", descricao: "Serviço fictício", criadoPorId: "uAna", status: "AGENDADA", ...extra } });
    return { id, numero: `OS-X${n}` };
  };
  const atividade = async (tecnicoIds: string[], extra: Record<string, unknown> = {}) => {
    const os = await novaOs();
    const r = await rota("api/ordens/[id]/atividades", "POST", { titulo: "Visita", tecnicoIds, responsavelId: tecnicoIds[0], dataAgendada: hoje(23).toISOString(), ...extra }, { id: os.id });
    expect(r.status).toBe(201);
    return { osId: os.id, numero: os.numero, id: r.json.id as string };
  };
  const trocar = async (a: { osId: string; id: string }, tecnicoIds: string[]) =>
    expect((await rota("api/ordens/[id]/atividades/[atividadeId]", "PUT", { tecnicoIds, responsavelId: tecnicoIds[0] }, { id: a.osId, atividadeId: a.id })).status).toBe(200);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    Object.assign(process.env, { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.com" });
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e1@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appAssumirVisita: true } });
    await prisma.usuario.create({ data: { id: "uAna", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    // O responsável dos testes (Bruno) é o ÚLTIMO cadastrado: sem a ordem pedida, o banco devolve os outros antes
    for (const nome of ["Davi", "Carla", "Bruno"]) {
      const email = `${nome.toLowerCase()}@ficticio.test`;
      await prisma.usuario.create({ data: { id: `u${nome}`, empresaId: "e1", nome, email, senha: "x", role: "TECNICO" } });
      await prisma.tecnico.create({ data: { id: `t${nome}`, empresaId: "e1", nome, cpf: nome, telefone: "1", email } });
      await prisma.pushSubscription.create({ data: { userId: `u${nome}`, empresaId: "e1", endpoint: `https://push.exemplo/${nome.toLowerCase()}`, p256dh: "p", auth: "a" } });
    }
    await prisma.equipe.create({ data: { id: "eq1", empresaId: "e1", nome: "Equipe 1", liderId: "tBruno", membros: { connect: [{ id: "tCarla" }, { id: "tDavi" }] } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181", unidades: { create: { id: "un1", empresaId: "e1", nome: "Matriz" } } } });
    await prisma.tipoOs.create({ data: { id: "tipo1", empresaId: "e1", nome: "Corretiva" } });
    for (const id of ["tBruno", "tCarla", "tDavi"]) await prisma.tecnico.update({ where: { id }, data: { competencias: { connect: { id: "tipo1" } } } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.pushEnvio.deleteMany({}); // mais de 5 avisos à mesma pessoa em seguida viram um resumo
    h.push.length = 0; h.pendentes.length = 0;
    h.sessao = { user: { id: "uAna", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", empresaNome: "Clima", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  it("atividade nova: o responsável primeiro, depois os adicionais", async () => {
    const a = await atividade(["tBruno", "tDavi", "tCarla"]);
    expect(await avisos()).toEqual(["bruno", "davi", "carla"].map((p) => `${p}: Nova OS: ${a.numero}`));
    // sozinho na atividade: também recebe
    const b = await atividade(["tBruno"]);
    expect(await avisos()).toEqual([`bruno: Nova OS: ${b.numero}`]);
  });

  it("OS criada com atividade: o responsável primeiro, uma vez para cada pessoa", async () => {
    const r = await rota("api/ordens", "POST", { clienteId: "c1", descricao: "Serviço fictício", execucao: { titulo: "Visita", tipoOsId: "tipo1", tecnicoIds: ["tCarla", "tBruno"], responsavelId: "tBruno", dataAgendada: hoje(22).toISOString() } });
    expect(r.status).toBe(201);
    expect(await avisos()).toEqual([`bruno: Nova OS: ${r.json.numero}`, `carla: Nova OS: ${r.json.numero}`]);
  });

  it("solicitação aceita: o responsável primeiro", async () => {
    const os = await novaOs({ origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO" });
    const r = await rota("api/solicitacoes/[id]/aceitar", "POST", { descricao: "Serviço fictício", dataHora: "2099-01-10T09:00", tecnicoIds: ["tCarla", "tBruno"], responsavelId: "tBruno" }, { id: os.id });
    expect(r.status).toBe(200);
    expect(await avisos()).toEqual([`bruno: Nova OS: ${os.numero}`, `carla: Nova OS: ${os.numero}`]);
  });

  it("visitas planejadas com outro executor: quem vai recebe; quem era só o modelo da visita, nada sobre as novas", async () => {
    const a = await atividade(["tDavi"]);
    await avisos();
    const { executarVisitas } = await import("@/lib/os/visitas-server");
    const equip = await Promise.all([1, 2].map((i) => prisma.equipamento.create({ data: { empresaId: "e1", unidadeId: "un1", nome: `Equipamento ${i}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "M1" } })));
    await prisma.atividadeEquipamento.createMany({ data: equip.map((e: any) => ({ atividadeId: a.id, equipamentoId: e.id })) });
    const r = await executarVisitas(a.osId, { empresaId: "e1", usuarioId: "uAna" } as any, { acao: "PLANEJAR", atividadeId: a.id, inicio: "2099-02-02", porDia: 1, pularFimSemana: true, executor: { tecnicoIds: ["tCarla", "tBruno"], responsavelId: "tBruno" } } as any);
    expect(r).toMatchObject({ visitas: 2, criadas: 1 });
    const saiu = await avisos();
    // Duas visitas para o Bruno e a Carla; o Davi sai só da visita em que estava
    expect(saiu.filter((x) => x.includes("Nova OS")).sort()).toEqual(["bruno", "bruno", "carla", "carla"].map((p) => `${p}: Nova OS: ${a.numero}`));
    expect(saiu.filter((x) => x.startsWith("davi") && x.includes("outro técnico"))).toHaveLength(1);
  });

  it("trocar o responsável: quem entra recebe uma vez; quem só passou de adicional a responsável, nada; quem saiu e voltou recebe de novo", async () => {
    const a = await atividade(["tBruno", "tCarla"]);
    await avisos();
    await trocar(a, ["tCarla", "tBruno"]); // já estavam os dois
    expect(await avisos()).toEqual([]);
    await trocar(a, ["tDavi", "tCarla"]);
    expect(await avisos()).toEqual([`davi: Nova OS: ${a.numero}`, `bruno: Visita passou para outro técnico: ${a.numero}`]);
    // O Bruno foi avisado de que não precisa mais ir: a volta tem de chegar a ele
    await trocar(a, ["tBruno", "tCarla"]);
    expect(await avisos()).toEqual([`bruno: Nova OS: ${a.numero}`, `davi: Visita passou para outro técnico: ${a.numero}`]);
    // Gravar de novo o mesmo não repete
    await trocar(a, ["tBruno", "tCarla"]);
    expect(await avisos()).toEqual([]);
  });

  it("visita assumida por colega: cada pessoa recebe um aviso; devolvida pelo escritório, o primeiro responsável recebe de novo", async () => {
    const { assumirVisita, devolverVisita } = await import("@/lib/tecnico/assumir-visita-server");
    const a = await atividade(["tBruno"]);
    expect(await avisos()).toEqual([`bruno: Nova OS: ${a.numero}`]);
    const carla = { empresaId: "e1", usuarioId: "uCarla", tecnicoId: "tCarla" };
    expect(await assumirVisita(carla, a.id, { deTecnicoId: "tBruno" })).toMatchObject({ ok: true });
    expect(await avisos()).toEqual([`bruno: Carla assumiu a ${a.numero}`]); // quem tocou não recebe
    expect(await devolverVisita(carla, a.id)).toMatchObject({ ok: true });
    expect(await avisos()).toEqual([`bruno: Visita de volta: ${a.numero}`]);
    expect(await assumirVisita(carla, a.id, { deTecnicoId: "tBruno" })).toMatchObject({ ok: true });
    await avisos();
    await trocar(a, ["tBruno"]);
    expect(await avisos()).toEqual([`bruno: Nova OS: ${a.numero}`, `carla: Visita passou para outro técnico: ${a.numero}`]);
  });

  it("OS aberta pelo próprio colaborador no app: ele não recebe aviso do que acabou de criar", async () => {
    const { criarOsPeloApp } = await import("@/lib/tecnico/nova-os-server");
    expect(await criarOsPeloApp({ clienteId: "c1", descricao: "Serviço fictício no local" }, { empresaId: "e1", usuarioId: "uBruno", tecnicoId: "tBruno" })).toMatchObject({ ok: true });
    expect(await avisos()).toEqual([]);
  });
});
