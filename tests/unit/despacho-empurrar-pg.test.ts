/**
 * VISITA QUE ESTOUROU O HORÁRIO (app/api/despacho/empurrar): as horas novas das seguintes, conferidas e gravadas numa vez só.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/despacho-empurrar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_empurrar_${process.pid}`;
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

async function ver(q = "") {
  const mod = await import("@/app/api/despacho/empurrar/route");
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/despacho/empurrar${q}`));
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function gravar(corpo: object) {
  const mod = await import("@/app/api/despacho/empurrar/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/despacho/empurrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json().catch(() => null) };
}

const DIA = "2027-03-15";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);

describe.skipIf(!URL_PG)("Empurrar as seguintes da visita que estourou (PostgreSQL real)", () => {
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


  it("só quem passou do previsto; as horas novas em cadeia; grava, avisa o cliente e respeita permissão e empresa", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: br("10:40") }); // segunda, dentro do expediente
    try {
      como();
      let n = 0;
      const visita = async (dados: object, os: Record<string, unknown> = {}) => {
        n++;
        const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${String(n).padStart(4, "0")}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uB", status: "AGENDADA", descricao: "x", ...os } });
        return (await prisma.atividadeOs.create({ data: { empresaId: o.empresaId, ordemServicoId: o.id, titulo: "Visita", tipoOsId: "tPrev", tecnicoId: "tAna", duracaoMin: 60, ...dados } })).id as string;
      };
      await visita({ dataAgendada: br("09:00"), iniciadaEm: br("09:00"), status: "EM_ANDAMENTO" });
      const a = await visita({ dataAgendada: br("10:30") }), b = await visita({ dataAgendada: br("11:30") }), c = await visita({ dataAgendada: br("16:00") });
      await visita({ tecnicoId: "tBia", dataAgendada: br("10:30"), iniciadaEm: br("10:30"), status: "EM_ANDAMENTO" }); // dentro do tempo
      await visita({ tecnicoId: "tBia", dataAgendada: br("11:00") });

      const r = (await ver("?tecnicoId=tAna&termina=30")).json.atrasos;
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({ tecnico: "Ana Campo", os: "OS-0001", alemMin: 40 });
      expect(r[0].visitas.map((v: any) => [v.id, v.de, v.para])).toEqual([[a, "10:30", "11:15"], [b, "11:30", "12:15"]]); // a das 16:00 não muda
      expect((await ver()).json.atrasos.map((x: any) => x.tecnicoId)).toEqual(["tAna"]);

      const g = await gravar({ tecnicoId: "tAna", mudancas: r[0].visitas.map((v: any) => ({ id: v.id, hora: v.para })), avisarClientes: true });
      expect(g.json.itens.map((i: any) => [i.id, i.ok, i.avisado])).toEqual([[a, true, true], [b, true, true]]);
      const de = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id } })).dataAgendada.toISOString();
      expect([await de(a), await de(b), await de(c)]).toEqual([br("11:15"), br("12:15"), br("16:00")].map((d) => d.toISOString()));
      expect(emails.enviados).toHaveLength(2);

      // A visita que não é deste técnico, ou que mudou, volta com o motivo; escopo, permissão e empresa
      expect((await gravar({ tecnicoId: "tBia", mudancas: [{ id: a, hora: "13:00" }] })).json.itens[0].ok).toBe(false);
      expect((await gravar({ tecnicoId: "tAna", mudancas: [{ id: a, hora: "25:00" }] })).status).toBe(400);
      como(montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"] }));
      expect((await ver()).json.atrasos).toEqual([]);
      como(montarPermissoes({ ordens: ["visualizar"] }));
      expect((await ver()).status).toBe(403);
      como(permissoesTotais(), "e2", "uB");
      expect((await ver()).json.atrasos).toEqual([]);
      expect((await gravar({ tecnicoId: "tAna", mudancas: [{ id: a, hora: "13:00" }] })).json.itens[0].ok).toBe(false);
    } finally { vi.useRealTimers(); }
  });
});
