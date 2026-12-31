/**
 * O HORÁRIO DO ACEITE, com PostgreSQL real: dois chamados aceitos ao mesmo tempo não ocupam a mesma hora do mesmo colaborador.
 *  - em paralelo, um grava e o outro recebe 409 com o código CONFLITO, e continua pendente;
 *  - o choque que a pessoa viu na tela não barra o encaixe; o que ninguém viu barra;
 *  - colaboradores, horas ou dias diferentes passam os dois; a visita em dupla conta para cada um;
 *  - aceite e visita movida na Linha do tempo usam a mesma trava.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chamado-aceite-trava-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_aceite_trava_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const push = vi.hoisted(() => ({ agendar: vi.fn() }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: push.agendar }));
vi.setConfig({ testTimeout: 60_000 });

const DIA = "2027-01-12";
describe.skipIf(!URL_PG)("Trava de horário no aceite da solicitação (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.tecnico.createMany({ data: [{ id: "t1", empresaId: "e1", nome: "Caio", cpf: "1", telefone: "1" }, { id: "t2", empresaId: "e1", nome: "Davi", cpf: "2", telefone: "2" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.ordemServico.deleteMany({}); push.agendar.mockClear();
  });

  const chamado = async () => {
    const id = `s${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `CH-${n}`, clienteId: "c1", criadoPorId: "uA", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", descricao: "Aparelho pingando" } });
    return id;
  };
  const aceitar = async (id: string, hora: string, x: Record<string, unknown> = {}) => {
    const { POST } = await import("@/app/api/solicitacoes/[id]/aceitar/route");
    const r = await POST(new NextRequest(`http://localhost/api/solicitacoes/${id}/aceitar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataHora: `${DIA}T${hora}`, descricao: "Aparelho pingando", tecnicoIds: ["t1"], ...x }) }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };
  const noDia = () => prisma.atividadeOs.findMany({ select: { ordemServicoId: true, tecnicoId: true, dataAgendada: true }, orderBy: { dataAgendada: "asc" } });

  it("oito pares ao mesmo tempo: sempre um só fica com o horário, e o outro segue pendente", async () => {
    for (let i = 0; i < 8; i++) {
      const a = await chamado(), b = await chamado(), hora = `${String(8 + i).padStart(2, "0")}:00`;
      push.agendar.mockClear();
      const rs = await Promise.all([aceitar(a, hora), aceitar(b, hora)]);
      expect(rs.map((r) => r.status).sort(), hora).toEqual([200, 409]);
      const perdeu = rs.find((r) => r.status === 409)!;
      expect(perdeu.json.codigo).toBe("CONFLITO");
      expect(perdeu.json.erro).toMatch(new RegExp(`^Conflito de horário: OS CH-\\d+ às ${hora}\\.$`));
      const os = await prisma.ordemServico.findMany({ where: { id: { in: [a, b] } }, select: { status: true, _count: { select: { atividades: true } } } });
      expect(os.map((o: any) => `${o.status}:${o._count.atividades}`).sort()).toEqual(["AGENDADA:1", "AGUARDANDO_ATENDIMENTO:0"]);
      // Só quem ficou com a visita avisa o colaborador
      expect(push.agendar).toHaveBeenCalledTimes(1);
    }
    expect(await noDia()).toHaveLength(8);
  });

  it("horas que se cruzam também disputam; a hora seguinte, outro colaborador e a dupla", async () => {
    const [a, b, c, d, e] = [await chamado(), await chamado(), await chamado(), await chamado(), await chamado()];
    expect((await Promise.all([aceitar(a, "08:00"), aceitar(b, "08:30")])).map((r) => r.status).sort()).toEqual([200, 409]);
    const livre = (await prisma.ordemServico.findFirst({ where: { id: { in: [a, b] }, status: "AGUARDANDO_ATENDIMENTO" }, select: { id: true } }))!.id;
    expect((await aceitar(livre, "10:00")).status).toBe(200);
    expect((await Promise.all([aceitar(c, "14:00"), aceitar(d, "14:00", { tecnicoIds: ["t2"] })])).map((r) => r.status)).toEqual([200, 200]);
    // Davi entra como acompanhante: a hora dele também conta
    expect((await aceitar(e, "14:30", { tecnicoIds: ["t2", "t1"] })).json.codigo).toBe("CONFLITO");
    expect((await aceitar(e, "16:00", { tecnicoIds: ["t2", "t1"] })).status).toBe(200);
  });

  it("o encaixe visto na tela passa; o choque que apareceu depois barra", async () => {
    const [a, b, c] = [await chamado(), await chamado(), await chamado()];
    expect((await aceitar(a, "09:00")).status).toBe(200);
    const { GET } = await import("@/app/api/calendario/conflitos/route");
    const ver = async () => (await GET(new NextRequest(`http://localhost/api/calendario/conflitos?${new URLSearchParams({ quando: `${DIA}T12:00:00.000Z`, tecnicos: "t1", duracao: "" })}`))).json();
    const visto = await ver();
    expect(visto).toMatchObject({ conflitos: ["OS CH-" + a.slice(1) + " às 09:00 (Caio)"] });
    expect(visto.ids).toHaveLength(1);
    const r = await aceitar(b, "09:00");
    expect(r).toMatchObject({ status: 409, json: { codigo: "CONFLITO", ids: visto.ids } });
    expect((await aceitar(b, "09:00", { conflitosVistos: visto.ids })).status).toBe(200);
    expect((await aceitar(c, "09:00", { conflitosVistos: visto.ids })).status).toBe(409);
    expect((await prisma.osHistorico.findFirst({ where: { ordemServicoId: b, acao: "Solicitação aceita" } })).detalhes).toContain("com conflito de horário confirmado");
  });

  it("aceite e visita movida para a mesma hora, ao mesmo tempo: um só grava", async () => {
    const { moverAtividade } = await import("@/lib/despacho/mover-server");
    for (let i = 0; i < 5; i++) {
      const a = await chamado(), b = await chamado(), hora = `${String(9 + i).padStart(2, "0")}:00`;
      expect((await aceitar(a, "19:00", { conflitosVistos: (await prisma.atividadeOs.findMany({ select: { id: true } })).map((x: any) => x.id) })).status).toBe(200);
      const at = (await prisma.atividadeOs.findFirst({ where: { ordemServicoId: a } })).id;
      const [m, r] = await Promise.all([moverAtividade({ empresaId: "e1", usuarioId: "uA" }, { atividadeId: at, dia: DIA, hora, origem: "na Linha do tempo" }), aceitar(b, hora)]);
      expect([m.ok, r.status === 200].filter(Boolean), hora).toHaveLength(1);
    }
  });
});
