/**
 * D-54 — repetir a etapa por andar, com rotas, Prisma e PostgreSQL reais. Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-repetir-etapa-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_repetir_etapa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-01T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: empresaId === "e1" ? "Gabriela (fictícia)" : "Beto (fictício)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", impacto: "projetos/[id]/impacto", situacao: "projetos/[id]/situacao", avanco: "projetos/[id]/avanco",
  etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]", recebimento: "projetos/[id]/recebimento", modelo: "projetos/[id]/modelo", modelos: "projetos/modelos",
  repetir: "projetos/[id]/etapas/[etapaId]/repetir", modeloId: "projetos/modelos/[modeloId]", documentos: "projetos/[id]/documentos", documento: "projetos/[id]/documentos/[documentoId]",
} as const;
type Op = { id?: string; etapaId?: string; modeloId?: string; documentoId?: string; corpo?: unknown; form?: FormData; query?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = op.form
    ? { method: metodo, body: op.form }
    : { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, init as never);
  const res: Response = await (op.id === undefined && op.modeloId === undefined ? mod[metodo](req) : mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", modeloId: op.modeloId ?? "", documentoId: op.documentoId ?? "" }) }));
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null, res };
}

const corpo = (extra: Record<string, unknown> = {}) => ({
  titulo: "Climatização do edifício-sede (fictício)", clienteId: "c1", unidadeId: "u1", responsavelId: "uA", dataInicio: "2026-12-01", dataFim: "2027-03-30",
  valorFechado: 480000, ...extra,
});
const etapa = (extra: Record<string, unknown> = {}) => ({
  nome: "Instalação dos aparelhos", peso: 50, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: "eqNorte", tipoOsId: "toInst",
  quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", avancoManual: null, avancoManualMotivo: null, ...extra,
});

describe.skipIf(!URL_PG)("D-54 — repetir etapa por andar (PostgreSQL real)", () => {
  let prisma: any;
  const criar = async (extra: Record<string, unknown> = {}) => {
    const r = await chamar("projetos", "POST", { corpo: corpo(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string; numero: string };
  };
  const trilha = async (id: string) => (await prisma.projetoHistorico.findMany({ where: { projetoId: id }, orderBy: { criadoEm: "asc" }, select: { acao: true, detalhes: true, usuarioNome: true } }));
  const novaEtapa = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("etapas", "POST", { id, corpo: etapa(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.BLOB_READ_WRITE_TOKEN; // sem armazenamento: o arquivo fica no banco, pendente (o caminho da prévia e do CI)
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" },
      { id: "uInativo", empresaId: "e1", nome: "Saiu (fictício)", email: "s@x.exemplo", senha: "x", ativo: false },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
      { id: "cOutra", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "00000000000191" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "toInst", empresaId: "e1", nome: "Instalação" }, { id: "toOutra", empresaId: "e2", nome: "Instalação" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "tRita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "1", telefone: "62900000000" },
      { id: "tInativo", empresaId: "e1", nome: "Inativo (fictício)", cpf: "2", telefone: "62900000000", ativo: false },
    ] });
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte" } });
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
    await prisma.projetoModelo.deleteMany({});
    await prisma.empresaModulo.deleteMany({});
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    como();
  });

  const copias = (...andares: number[]) => ({ copias: andares.map((n) => ({ nome: `${n}º andar: infra`, dataInicio: `2027-01-${10 + n}`, dataFim: `2027-01-${10 + n}` })) });
  const lista = (id: string) => prisma.projetoEtapa.findMany({ where: { projetoId: id }, orderBy: { ordem: "asc" } });

  it("as cópias entram logo depois da etapa, com peso, equipe, tipo de OS, frequência e quantidade; sem valor nem avanço manual", async () => {
    const o = await criar();
    const e = await novaEtapa(o.id, { nome: "1º andar: infra", peso: 8, valor: 9000, avancoManual: 30, avancoManualMotivo: "conferido" });
    await novaEtapa(o.id, { nome: "Partida", peso: 10 });
    const r = await chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: copias(2, 3) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toEqual({ criadas: 2 });
    const es = await lista(o.id);
    expect(es.map((x: any) => [x.ordem, x.nome, Number(x.peso)])).toEqual([[1, "1º andar: infra", 8], [2, "2º andar: infra", 8], [3, "3º andar: infra", 8], [4, "Partida", 10]]);
    expect(es[1]).toMatchObject({ empresaId: "e1", equipeId: "eqNorte", tecnicoId: null, tipoOsId: "toInst", frequenciaOs: "DIARIA", unidadeQuantidade: "aparelhos", valor: null, avancoManual: null });
    expect([Number(es[1].quantidadePrevista), es[1].dataInicio.toISOString().slice(0, 10)]).toEqual([50, "2027-01-12"]);
    expect(Number(es[0].valor)).toBe(9000);
    expect((await trilha(o.id)).at(-1)).toMatchObject({ acao: "ETAPA_CRIADA", detalhes: "Repetição de 1º andar: infra (peso 8% cada): 2º andar: infra; 3º andar: infra" });
  });

  it("clique em dobro cria uma vez só: o segundo pedido encontra os nomes", async () => {
    const o = await criar();
    const e = await novaEtapa(o.id, { nome: "1º andar: infra", peso: 8 });
    const rs = await Promise.all([1, 2].map(() => chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: copias(2, 3) })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(rs.find((r) => r.status === 409)!.json.erro).toBe("A obra já tem a etapa 2º andar: infra.");
    expect(await lista(o.id)).toHaveLength(3);
  });

  it("recusas: equipe inativa, obra inativa, outra empresa, sem Editar, lista vazia; e os feriados da empresa na prévia", async () => {
    const o = await criar();
    const e = await novaEtapa(o.id, { nome: "1º andar: infra" });
    expect((await chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: { copias: [] } })).status).toBe(400);
    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "INATIVA" } });
    expect((await chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: copias(2) })).json.erro).toBe("A equipe está inativa.");
    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "ATIVA" } });
    so({ projetos: ["visualizar"] });
    expect((await chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: copias(2) })).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: copias(2) })).status).toBe(404);
    como();
    await prisma.feriado.createMany({ data: [{ empresaId: "e1", nome: "Aniversário da cidade", data: new Date("2026-10-24T00:00:00Z"), todoAno: true }, { empresaId: "e1", nome: "Ponte", data: new Date("2027-01-15T00:00:00Z"), todoAno: false }, { empresaId: "e2", nome: "Outro", data: new Date("2027-01-16T00:00:00Z"), todoAno: false }] });
    expect((await chamar("repetir", "GET", { id: o.id, etapaId: e })).json).toEqual({ datas: ["2027-01-15"], todoAno: ["10-24"] });
    await prisma.projeto.update({ where: { id: o.id }, data: { ativo: false } });
    expect((await chamar("repetir", "POST", { id: o.id, etapaId: e, corpo: copias(2) })).status).toBe(409);
    expect(await lista(o.id)).toHaveLength(1);
  });
});
