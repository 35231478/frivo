/**
 * EMERGÊNCIA QUE FURA A FILA (app/api/despacho/livres): quem está livre e perto no dia e na hora da Nova OS.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/despacho-livres-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_livres_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function livres(q: Record<string, string>) {
  const mod = await import("@/app/api/despacho/livres/route");
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/despacho/livres?${new URLSearchParams(q)}`));
  return { status: res.status, json: await res.json().catch(() => null) };
}

const DIA = "2027-03-15";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);

describe.skipIf(!URL_PG)("Emergência — quem está livre e perto na Nova OS (PostgreSQL real)", () => {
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

  beforeEach(async () => { como(); await prisma.atividadeOs.deleteMany({}); await prisma.ordemServico.deleteMany({}); });

  it("só quem é apto; o ocupado sai enquanto houver livre; sem ninguém livre, mostra os ocupados com o motivo", async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", status: "AGENDADA", descricao: "x" } });
    const ocupar = (tecnicoId: string) => prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", tipoOsId: "tPrev", tecnicoId, dataAgendada: br("09:00"), duracaoMin: 60 } });
    const q = { quando: br("09:30").toISOString(), tipo: "tPrev", unidade: "un1", duracao: "60" };
    expect((await livres(q)).json.opcoes.map((o: any) => o.id).sort()).toEqual(["tAna", "tBia"]); // sem Caio (sem competência) nem Fora (outra empresa)
    await ocupar("tAna");
    expect((await livres(q)).json).toMatchObject({ livres: 1, opcoes: [{ id: "tBia" }] });
    await ocupar("tBia");
    const r = (await livres(q)).json;
    expect(r.livres).toBe(0);
    expect(r.opcoes).toHaveLength(2);
    expect(r.opcoes[0].texto).toContain("Ocupado: OS-0001 às 09:00");
    // "Ver só os próprios": a hora aparece, o número da OS dos outros não
    como(montarPermissoes({ ordens: ["visualizar", "criar", "verSoProprios"] } as any));
    expect((await livres(q)).json.opcoes[0].texto).toContain("Ocupado: outra visita às 09:00");
  });

  it("data inválida 400; sem permissão 403; local de outra empresa é ignorado", async () => {
    expect((await livres({ quando: "x" })).status).toBe(400);
    expect((await livres({ quando: br("09:00").toISOString(), unidade: "unX" })).status).toBe(200);
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await livres({ quando: br("09:00").toISOString() })).status).toBe(403);
  });
});
