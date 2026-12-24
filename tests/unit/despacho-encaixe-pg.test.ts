/**
 * CLIENTE CANCELOU EM CIMA DA HORA (app/api/despacho/encaixe): quem encaixar no horário que abriu.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/despacho-encaixe-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_encaixe_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const emails = vi.hoisted(() => ({ enviados: [] as any[], resposta: { ok: true } as { ok: boolean; erro?: string } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.mock("@/lib/push/servidor", async (o) => ({ ...(await o<object>()), enviarPush: vi.fn(async () => ({ enviados: [], pulados: 0 })) }));
vi.mock("@/lib/email", async (o) => ({
  ...(await o<object>()),
  enviarEmail: vi.fn(async (_empresaId: string, p: unknown) => { emails.enviados.push(p); return emails.resposta; }),
}));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function ver(vagaId: string) {
  const mod = await import("@/app/api/despacho/encaixe/route");
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/despacho/encaixe?vagaId=${vagaId}`));
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function encaixar(corpo: object) {
  const mod = await import("@/app/api/despacho/encaixe/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/despacho/encaixe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json().catch(() => null) };
}

const DIA = "2027-03-15";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);

describe.skipIf(!URL_PG)("Encaixar no lugar da visita cancelada (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uAnaCampo", empresaId: "e1", nome: "Ana Campo", email: "tana@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uAnaE2", empresaId: "e2", nome: "Ana de outra", email: "tAna@exemplo.test ", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "tPrev", empresaId: "e1", nome: "Preventiva" }, { id: "tOut", empresaId: "e2", nome: "Preventiva" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}, empresaId = "e1") =>
      prisma.tecnico.create({ data: { id, empresaId, nome, cpf: id, telefone: "1", email: `${id}@exemplo.test`, ...(empresaId === "e1" && { competencias: { connect: [{ id: "tPrev" }] } }), ...extra } });
    await tec("tAna", "Ana Campo");
    await tec("tBia", "Bia Campo");
    await tec("tCaio", "Caio Sem Competência", { competencias: { connect: [] } });
    await tec("tFora", "Fora", {}, "e2");
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Santa Clara", cpfCnpj: "1", email: "contato@santaclara.test" },
      { id: "c2", empresaId: "e1", nome: "Obra Sem E-mail", cpfCnpj: "2", emailReceberOs: false },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra", cpfCnpj: "3" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Obra" },
      { id: "unX", empresaId: "e2", clienteId: "cX", nome: "Sede" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });


  it("mostra só as que o técnico atende e cabem; urgente e atrasada antes; encaixa no dia, na hora e no técnico da vaga", async () => {
    como();
    let n = 0;
    const visita = async (dados: object, os: Record<string, unknown> = {}) => {
      n++;
      const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${String(n).padStart(4, "0")}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uB", status: "ABERTA", descricao: "x", ...os } });
      return (await prisma.atividadeOs.create({ data: { empresaId: o.empresaId, ordemServicoId: o.id, titulo: "Visita", tipoOsId: "tPrev", duracaoMin: 60, ...dados } })).id as string;
    };
    const vaga = await visita({ status: "CANCELADA", tecnicoId: "tAna", dataAgendada: br("09:00") });
    await visita({ tecnicoId: "tAna", dataAgendada: br("11:00") }); // a próxima dela
    const atrasada = await visita({ tecnicoId: "tBia", dataAgendada: new Date("2020-01-10T12:00:00Z") });
    const semData = await visita({});
    const urgente = await visita({}, { prioridade: "URGENTE" });
    const depois = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00", "2027-03-18") });
    const longa = await visita({ duracaoMin: 240 }); // não cabe até a das 11:00
    await visita({ tecnicoId: "tBia", dataAgendada: br("09:00", "2027-03-18") }); // é de outra pessoa
    await visita({}, { status: "CANCELADA" });
    await visita({ tipoOsId: "tOut" }, { empresaId: "e2", clienteId: "cX", unidadeId: "unX" });

    const r = await ver(vaga);
    expect(r.json.vaga).toEqual({ dia: DIA, hora: "09:00", tecnico: "Ana Campo" });
    expect(r.json.opcoes.map((o: any) => o.id)).toEqual([urgente, atrasada, semData, depois]);
    expect(JSON.stringify(r.json)).not.toContain(longa);

    expect((await encaixar({ vagaId: vaga, atividadeId: semData, avisarCliente: true })).json).toMatchObject({ ok: true, hora: "09:00" });
    expect(emails.enviados).toHaveLength(0); // sem data antes: não é "remarcada"
    const d = await prisma.atividadeOs.findUnique({ where: { id: semData } });
    expect([d.tecnicoId, d.dataAgendada.toISOString()]).toEqual(["tAna", br("09:00").toISOString()]);
    // O horário já foi tomado: não encaixa outra por cima
    expect((await encaixar({ vagaId: vaga, atividadeId: urgente })).status).toBe(409);
    await prisma.atividadeOs.update({ where: { id: semData }, data: { status: "CANCELADA" } });
    expect((await encaixar({ vagaId: vaga, atividadeId: atrasada, avisarCliente: true })).json).toMatchObject({ ok: true, avisado: true });
    expect(emails.enviados).toHaveLength(1);
    expect((await prisma.atividadeOs.findUnique({ where: { id: atrasada } })).tecnicoId).toBe("tAna");

    // A que não foi cancelada não abre vaga; a que passou também não; escopo, permissão e empresa
    expect((await ver(depois)).status).toBe(404);
    const passou = await visita({ status: "CANCELADA", tecnicoId: "tAna", dataAgendada: new Date("2020-01-10T12:00:00Z") });
    expect((await ver(passou)).json).toEqual({ vaga: null, opcoes: [] });
    expect((await encaixar({ vagaId: passou, atividadeId: urgente })).status).toBe(422);
    como(montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"] }));
    expect((await ver(vaga)).status).toBe(404);
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await ver(vaga)).status).toBe(403);
    como(permissoesTotais(), "e2", "uB");
    expect((await ver(vaga)).status).toBe(404);
  });
});
