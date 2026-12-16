/**
 * Item 3 (PMOC 12/2026) — VÁRIOS LOCAIS. Na aba "Planos de manutenção" do contrato, "Criar planos para os locais sem
 * plano" cria um rascunho por local de uma vez, sem repetir o local que já tem plano ligado ao contrato. Prova, com
 * Prisma e PostgreSQL reais: os locais sem plano que a aba recebe (planosDoContrato); o plano de OUTRO contrato no mesmo
 * local não conta; quem não cria plano não recebe a ação; o POST cria um por local, em rascunho, sem OS, e repetir não
 * duplica; depois disso a aba não oferece mais a ação.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-varios-locais-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_varios_locais_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-15T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = { doContrato: "pmocs/do-contrato" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Vários locais: um plano em rascunho por local sem plano, da aba do contrato (PostgreSQL real)", () => {
  let prisma: any;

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
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181", email: "c@x.exemplo" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" },
      { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" },
      { id: "u3", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
      { id: "u4", empresaId: "e1", clienteId: "c1", nome: "Galpão Sul" },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "toInst", empresaId: "e1", nome: "Instalação" }, { id: "toPrev", empresaId: "e1", nome: "Manutenção Preventiva" },
      { id: "toQuimica", empresaId: "e1", nome: "Limpeza química" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" }] });
    await prisma.tecnico.create({ data: { id: "tRT", empresaId: "e1", nome: "Eng. Paula Rezende (fictícia)", crea: "CREA-GO 000000", cpf: "tRT", telefone: "62900000000", tipo: "RESPONSAVEL_TECNICO" } });
    await prisma.art.create({ data: { id: "art1", empresaId: "e1", clienteId: "c1", numero: "ART-0000-FICT" } });
    await prisma.art.create({ data: { id: "artOutro", empresaId: "e1", clienteId: "c2", numero: "ART-DE-OUTRO" } });
    const eq = (id: string, unidadeId: string, nome: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome, ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("q1", "u1", "Split recepção"), eq("q2", "u1", "Split consultório"), eq("q3", "u1", "Split copa"),
      eq("q4", "u2", "Split sala de espera"), eq("q5", "u2", "Split depósito"), eq("qInativo", "u2", "Split velho", { ativo: false }),
      eq("q6", "u3", "Split Delta"), eq("q7", "u4", "Split galpão"),
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.artItem.deleteMany({});
    await prisma.contrato.deleteMany({});
    await prisma.orcamento.deleteMany({});
    como();
  });

  const contrato = { id: "kV", clienteId: "c1", recorrencia: false, unidades: [{ unidadeId: "u1" }, { unidadeId: "u2" }, { unidadeId: "u4" }], recorrenciasLocais: [] };
  const quem = (permissoes: Permissoes = permissoesTotais()) => ({ empresaId: "e1", role: "OPERADOR", permissoes });
  async function cenario() {
    await prisma.contrato.create({ data: { id: "kOutro", empresaId: "e1", clienteId: "c1", numero: "CT-2026-001", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), unidades: { create: [{ unidadeId: "u2" }] } } });
    await prisma.contrato.create({ data: {
      id: "kV", empresaId: "e1", clienteId: "c1", numero: "CT-2027-010", tipo: "MANUTENCAO_PREVENTIVA", periodicidade: "TRIMESTRAL", responsavelTecnicoId: "tRT",
      dataInicio: new Date("2027-01-01"), unidades: { create: [{ unidadeId: "u1" }, { unidadeId: "u2" }, { unidadeId: "u4" }] }, artItens: { create: [{ empresaId: "e1", artId: "art1" }] },
    } });
    // A Sede já tem plano ligado a este contrato; o Anexo tem plano, mas de OUTRO contrato (não conta)
    await prisma.pmoc.create({ data: { id: "pSede", empresaId: "e1", clienteId: "c1", unidadeId: "u1", contratoId: "kV", nome: "PMOC 2027 — Sede Centro", status: "PUBLICADO", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31") } });
    await prisma.pmoc.create({ data: { id: "pAnexoOutro", empresaId: "e1", clienteId: "c1", unidadeId: "u2", contratoId: "kOutro", nome: "PMOC Anexo (outro contrato)", status: "RASCUNHO", dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2026-12-31") } });
  }

  it("a aba recebe os locais sem plano deste contrato (o plano de outro contrato não conta); sem PMOC › Criar, nada", async () => {
    await cenario();
    const { planosDoContrato } = await import("@/lib/contratos/ficha-server");
    const p = (await planosDoContrato(quem(), contrato))!;
    expect(p.planos.map((x: any) => x.id)).toEqual(["pSede"]);
    expect(p.locaisSemPlano).toEqual({ contratoId: "kV", nomes: ["Anexo Norte", "Galpão Sul"] });
    expect((await planosDoContrato(quem(montarPermissoes({ pmoc: ["visualizar", "editar"], contratos: ["visualizar", "editar"] })), contrato))!.locaisSemPlano).toBeNull();
    expect(await planosDoContrato(quem(montarPermissoes({ contratos: ["visualizar"] })), contrato)).toBeNull();
  });

  it("criar: um rascunho por local sem plano, de uma vez, sem OS; a Sede não repete; repetir não duplica; a ação some", async () => {
    await cenario();
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: "kV" } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.criados.map((c: any) => [c.local, c.equipamentos])).toEqual([["Anexo Norte", 2], ["Galpão Sul", 1]]);
    expect(r.json.jaTinham.map((c: any) => c.local)).toEqual(["Sede Centro"]);
    const novos = await prisma.pmoc.findMany({ where: { contratoId: "kV", id: { not: "pSede" } }, orderBy: { nome: "asc" }, select: { unidadeId: true, status: true, rtNome: true, artId: true } });
    expect(novos).toEqual([
      { unidadeId: "u2", status: "RASCUNHO", rtNome: "Eng. Paula Rezende (fictícia)", artId: "art1" },
      { unidadeId: "u4", status: "RASCUNHO", rtNome: "Eng. Paula Rezende (fictícia)", artId: "art1" },
    ]);
    expect(await prisma.ordemServico.count()).toBe(0);
    const de_novo = await chamar("doContrato", "POST", { corpo: { contratoId: "kV" } });
    expect(de_novo.status).toBe(200);
    expect(de_novo.json.criados).toEqual([]);
    expect(await prisma.pmoc.count({ where: { contratoId: "kV" } })).toBe(3);
    const { planosDoContrato } = await import("@/lib/contratos/ficha-server");
    expect((await planosDoContrato(quem(), contrato))!.locaisSemPlano).toBeNull();
  });

  it("dois cliques juntos não duplicam", async () => {
    await cenario();
    await Promise.all([chamar("doContrato", "POST", { corpo: { contratoId: "kV" } }), chamar("doContrato", "POST", { corpo: { contratoId: "kV" } })]);
    expect(await prisma.pmoc.count({ where: { contratoId: "kV" } })).toBe(3);
  });
});
