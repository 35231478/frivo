// @vitest-environment node
/**
 * Trocar técnico fora da lista de Atividades (PostgreSQL real): na janela da demissão e na lista de OS sem técnico.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/trocar-tecnico-abertas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { SEM_TECNICO_ATIVO } from "@/lib/despacho/regras";
import { whereOsSemTecnico } from "@/lib/os/sem-tecnico";
import { chamar, prepararBanco } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_trocar_abertas_${process.pid}`;
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));

const br = (hora: string, dia = "2027-03-15") => new Date(`${dia}T${hora}:00.000-03:00`);

describe.skipIf(!URL_PG)("trocar técnico das visitas abertas (PostgreSQL real)", () => {
  let prisma: any;
  const como = (permissoes: Permissoes = permissoesTotais()) => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } }; };
  async function os(id: string, visitas: Record<string, unknown>[], empresaId = "e1") {
    const x = empresaId === "e1" ? "1" : "2";
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${id}`, clienteId: `c${x}`, unidadeId: `l${x}`, descricao: "x", status: "AGENDADA", criadoPorId: empresaId === "e1" ? "uA" : "uB",
      atividades: { create: visitas.map((v, i) => ({ id: `${id}-${i + 1}`, empresaId, titulo: "Visita", tipoOsId: `tipo${x}`, ...v })) } } });
  }

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Exemplo", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" }] });
    for (const x of ["1", "2"]) {
      await prisma.tipoOs.create({ data: { id: `tipo${x}`, empresaId: `e${x}`, nome: "Preventiva" } });
      await prisma.cliente.create({ data: { id: `c${x}`, empresaId: `e${x}`, nome: "Cliente Exemplo", cpfCnpj: x } });
      await prisma.unidade.create({ data: { id: `l${x}`, empresaId: `e${x}`, clienteId: `c${x}`, nome: "Principal" } });
    }
    for (const [id, nome, ativo] of [["rui", "Rui", true], ["bia", "Bia", true], ["leo", "Léo", false]] as const) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "1", email: `${id}@x.com`, ativo, competencias: { connect: [{ id: "tipo1" }] } } });
    }
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(async () => { como(); await prisma.ordemServico.deleteMany({}); });
  const responsavel = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { tecnicoId: true } })).tecnicoId;

  it("demissão: conta e lista as visitas marcadas de quem sai, e a troca zera a contagem", async () => {
    await os("1", [{ tecnicoId: "rui", dataAgendada: br("09:00") }]);
    await os("2", [{ tecnicoId: "bia", dataAgendada: br("10:00"), tecnicosEquipe: { create: [{ tecnicoId: "rui" }] } }]);
    await os("3", [{ tecnicoId: "rui", dataAgendada: br("08:00"), status: "EM_ANDAMENTO" }]);
    await os("4", [{ tecnicoId: "rui", dataAgendada: br("08:00"), status: "CONCLUIDA" }]);
    const impacto = async () => (await chamar("tecnicos/[id]/impacto", "GET", { id: "rui" })).json.visitasAbertas;
    expect(await impacto()).toBe(2);
    const r = await chamar("despacho/abertas", "POST", {}, { tecnicoId: "rui" });
    expect(r.json.linhas.map((l: any) => l.id)).toEqual(["1-1", "2-1"]);
    expect(r.json.emAndamento).toEqual(["OS-3"]);
    expect(r.json.colaboradores).toEqual([{ value: "bia", label: "Bia" }]);
    const t = await chamar("atividades/lote", "POST", {}, { acao: "trocar-tecnico", ids: ["1-1"], de: "rui", para: "bia" });
    expect(t.json.itens[0].ok).toBe(true);
    expect(await impacto()).toBe(1);
  });

  it("OS sem técnico: a visita sem ninguém e a de quem já saiu recebem o novo; a que tem técnico ativo fica; a sem data volta para agendar", async () => {
    await os("1", [{ dataAgendada: br("09:00") }]);
    await os("2", [{ tecnicoId: "leo", dataAgendada: br("11:00") }, { tecnicoId: "rui", dataAgendada: br("14:00") }]);
    await os("3", []);
    await os("9", [{ dataAgendada: br("09:00") }], "e2");
    const r = await chamar("despacho/abertas", "POST", {}, { osIds: ["1", "2", "3", "9"] });
    expect(r.json.linhas.map((l: any) => l.id)).toEqual(["1-1", "2-1"]);
    expect(r.json.semData).toEqual(["OS-3"]);
    const q = await chamar("despacho/quem-pode", "POST", {}, { ids: ["1-1", "2-1", "2-2"], exceto: SEM_TECNICO_ATIVO });
    expect(q.json.itens.map((i: any) => [i.id, i.opcoes.map((o: any) => o.id).sort()])).toEqual([["1-1", ["bia", "rui"]], ["2-1", ["bia", "rui"]]]);

    const t = await chamar("atividades/lote", "POST", {}, { acao: "trocar-tecnico", ids: ["1-1", "2-1", "2-2", "9-1"], de: SEM_TECNICO_ATIVO, para: "bia" });
    expect(t.json.itens.map((i: any) => [i.id, i.ok, i.motivo])).toEqual([["1-1", true, undefined], ["2-1", true, undefined], ["2-2", false, "A visita já tem técnico."], ["9-1", false, "Atividade não encontrada. Atualize a página."]]);
    expect([await responsavel("1-1"), await responsavel("2-1"), await responsavel("2-2"), await responsavel("9-1")]).toEqual(["bia", "bia", "rui", null]);
    const ficam = await prisma.ordemServico.findMany({ where: { empresaId: "e1", ...whereOsSemTecnico(br("08:00")) }, select: { id: true } });
    expect(ficam).toEqual([{ id: "3" }]);
  });

  it("sem OS › editar, a leitura é recusada; com Ver só os próprios, a OS de outra pessoa não aparece", async () => {
    await os("1", [{ dataAgendada: br("09:00") }]);
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await chamar("despacho/abertas", "POST", {}, { osIds: ["1"] })).status).toBe(403);
    como(montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"] } as any));
    await prisma.usuario.create({ data: { id: "uC", empresaId: "e1", nome: "Caio", email: "c@x.com", senha: "x" } });
    sessao.atual.user.id = "uC";
    expect((await chamar("despacho/abertas", "POST", {}, { osIds: ["1"] })).json.linhas).toEqual([]);
  });
});
