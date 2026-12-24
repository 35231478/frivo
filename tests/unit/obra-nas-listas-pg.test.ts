/** D-58: a obra e a etapa na Linha do tempo e nas listas, com o PostgreSQL real. Dados fictícios. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_obra_listas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-01T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
/** Quem o cronograma manda avisar (o envio em si está em avisos-uma-vez-pg) */
const avisos = vi.hoisted(() => ({ lista: [] as string[] }));
vi.mock("@/lib/push/eventos", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/eventos")>()),
  notificarOsCancelada: vi.fn(async (_e: string, os: string) => { avisos.lista.push(`cancelada ${os}`); }),
  notificarReagendamento: vi.fn(async (_e: string, a: string) => { avisos.lista.push(`reagendada ${a}`); }),
}));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const comoTecnico = () => { sessao.atual = { user: { id: "uLia", name: "Lia Souza (fictícia)", email: "lia@x.exemplo", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tLia" } }; };

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", situacao: "projetos/[id]/situacao", etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]",
  os: "projetos/[id]/os", vinculo: "projetos/[id]/os/[vinculoId]", gerar: "projetos/[id]/os/gerar", reagendar: "projetos/[id]/os/reagendar",
  cancelar: "projetos/[id]/os/cancelar", quantidade: "projetos/os/[osId]/quantidade", sync: "tecnico/sync", candidatas: "projetos/[id]/os/candidatas",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; etapaId?: string; vinculoId?: string; osId?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", vinculoId: op.vinculoId ?? "", osId: op.osId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Projetos O-1, PR B — as OS da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  const etapaDe = async (extra: Record<string, unknown> = {}) => {
    const r = await chamar("etapas", "POST", { id: obra, corpo: { nome: "Instalação dos aparelhos", peso: 60, dataInicio: "2026-12-01", dataFim: "2026-12-08", equipeId: "eqNorte", tipoOsId: "toInst", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", ...extra } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const gerar = (etapas: { id: string; frequenciaOs?: string }[], extra: Record<string, unknown> = {}) => chamar("gerar", "POST", {
    id: obra, corpo: { etapas: etapas.map((e) => ({ frequenciaOs: "DIARIA", tipoOsId: "toInst", equipeId: "eqNorte", tecnicoId: null, ...e })), incluiSabado: false, incluiDomingo: false, ...extra },
  });
  const osDaObra = async () => (await chamar("os", "GET", { id: obra })).json.os as any[];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" },
      { id: "uLia", empresaId: "e1", nome: "Lia Souza (fictícia)", email: "lia@x.exemplo", senha: "x", role: "TECNICO" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" } });
    await prisma.tipoOs.create({ data: { id: "toInst", empresaId: "e1", nome: "Instalação", exigeEquipamento: false } });
    const tec = (id: string, nome: string) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", competencias: { connect: [{ id: "toInst" }] } } });
    await tec("tLia", "Lia Souza (fictícia)"); await tec("tBeto", "Beto Lima (fictício)");
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }, { id: "tBeto" }] } } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({}); // a obra de cada teste é a OBR-1
    como();
    const r = await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-12-01", dataFim: "2027-03-30", valorFechado: 480000 } });
    obra = r.json.id;
  });

  it("a etapa vai na Linha do tempo, em Atividades, em Atividades do dia, na planilha e na lista de OS; o filtro Obra só traz as visitas dela", async () => {
    const etapa = await etapaDe({ nome: "3º andar: evaporadoras", dataInicio: "2026-12-02", dataFim: "2026-12-02" });
    expect((await gerar([{ id: etapa }], { confirmar: true })).status).toBe(201);
    const avulsa = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-9000", clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", status: "AGENDADA", descricao: "x",
      atividades: { create: { empresaId: "e1", titulo: "Visita", tipoOsId: "toInst", tecnicoId: "tLia", dataAgendada: new Date("2026-12-02T18:00:00.000Z") } } } });
    const daObra = { id: obra, numero: "OBR-1", titulo: "Sede (fictícia)", etapa: "3º andar: evaporadoras" };

    const { atividadesDoDia } = await import("@/lib/operacao/atividades-do-dia-server");
    expect((await atividadesDoDia("e1", {} as any, "2026-12-02", AGORA)).map((a) => [a.osId === avulsa.id, a.obra])).toEqual([[false, daObra], [true, null]]);

    const { carregarAtividades } = await import("@/lib/atividades/lista-server");
    const lista = async (sp: Record<string, string>, empresa = "e1") => carregarAtividades(empresa, sp, AGORA, undefined);
    const tudo = await lista({});
    expect(tudo.linhas.map((l) => l.obra?.etapa ?? null).sort()).toEqual(["3º andar: evaporadoras", null]);
    expect(tudo.opcoes.projetos).toEqual([{ value: obra, label: "OBR-1 Sede (fictícia)" }]);
    expect((await lista({ projetoId: obra })).linhas.map((l) => l.obra)).toEqual([daObra]);
    expect((await lista({ busca: "3º andar" })).total).toBe(1);
    // Outra empresa não vê a obra nem a visita, mesmo com o endereço
    const fora = await lista({ projetoId: obra }, "e2");
    expect([fora.total, fora.opcoes.projetos]).toEqual([0, []]);

    const { carregarAtividadesDoDia } = await import("@/lib/atividades/dia-server");
    const doDia = async (sp: Record<string, string>) => (await carregarAtividadesDoDia("e1", sp, "2026-12-02", AGORA, sessao.atual.user)).visitas.map((v) => v.obra ?? null);
    expect(await doDia({})).toEqual([daObra, null]);
    expect(await doDia({ projetoId: obra })).toEqual([daObra]);

    const { GET } = await import("@/app/api/atividades/export/route");
    const csv = await (await GET(new NextRequest(`http://localhost/api/atividades/export?projetoId=${obra}`))).text();
    expect(csv.split("\r\n")).toHaveLength(2);
    expect(csv).toContain('"Obra";"Etapa da obra"');
    expect(csv).toContain('"OBR-1 Sede (fictícia)";"3º andar: evaporadoras"');

    const { carregarListaOs } = await import("@/lib/os/lista-server");
    const os = await carregarListaOs("e1", { projetoId: obra } as any, AGORA);
    expect(JSON.stringify(os)).toContain('"etapa":"3º andar: evaporadoras"');
  });
});
