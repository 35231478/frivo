/**
 * Anotação do Edione (varredura operacional, PR 3): a aba Histórico do cliente com filtro de período. As OS entram pela
 * DATA DE AGENDAMENTO (a da OS ou a de uma atividade não cancelada), não pela de criação; o resto, pela data do evento.
 * Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/cliente-historico-periodo-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { periodoInstanteBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cli_hist_periodo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const D = (iso: string) => new Date(iso);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

describe("juntarFaixas (puro)", () => {
  it("sem uma das faixas, vale a outra; com as duas, o maior início e o menor fim", async () => {
    // import tardio: o módulo carrega o Prisma, que no bloco com banco só existe depois do schema do teste
    const { juntarFaixas } = await import("@/lib/clientes/historico-server");
    const p = { gte: D("2026-12-01T03:00:00Z"), lt: D("2026-12-11T03:00:00Z") };
    expect(juntarFaixas(null, null)).toBeNull();
    expect(juntarFaixas(null, p)).toEqual(p);
    expect(juntarFaixas({ lt: D("2026-12-20T00:00:00Z") }, null)).toEqual({ lt: D("2026-12-20T00:00:00Z") });
    expect(juntarFaixas({ lt: D("2026-12-05T00:00:00Z") }, p)).toEqual({ gte: p.gte, lt: D("2026-12-05T00:00:00Z") });
    expect(juntarFaixas({ lt: D("2026-12-30T00:00:00Z") }, p)).toEqual(p);
    const instante = D("2026-12-04T12:00:00Z");
    expect(juntarFaixas({ equals: instante }, p)).toEqual({ equals: instante, ...p });
  });
});

describe.skipIf(!URL_PG)("histórico do cliente com período (PostgreSQL real)", () => {
  let prisma: any;

  async function historicoApi(q = "") {
    const mod = await import("@/app/api/clientes/[id]/historico/route");
    const res = await mod.GET(new NextRequest(`http://localhost/api/clientes/c1/historico${q}`), { params: Promise.resolve({ id: "c1" }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const ids = (j: any) => (j.eventos as { id: string }[]).map((e) => e.id).sort();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules(); // o bloco puro já carregou o Prisma sem a URL do schema do teste
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/clientes/[id]/historico/route");

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA" } });
    const os = (id: string, criadoEm: string, dataInicio?: string) =>
      prisma.ordemServico.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), descricao: "Ar pingando", criadoPorId: "u1", criadoEm: D(criadoEm), ...(dataInicio && { dataInicio: D(dataInicio) }) } });
    // criada em novembro, agendada (atividade) para 05/12 às 08:00 de Brasília
    await os("os-a", "2026-11-10T12:00:00Z");
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "os-a", titulo: "Preventiva", dataAgendada: D("2026-12-05T11:00:00Z") } });
    // criada em dezembro, mas a única atividade no período foi cancelada; a que vale é de janeiro
    await os("os-b", "2026-12-03T12:00:00Z");
    await prisma.atividadeOs.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "os-b", titulo: "Cancelada", status: "CANCELADA", dataAgendada: D("2026-12-06T12:00:00Z") },
      { empresaId: "e1", ordemServicoId: "os-b", titulo: "Corretiva", dataAgendada: D("2027-01-08T12:00:00Z") },
    ] });
    // sem atividade: vale a data da OS (10/12)
    await os("os-c", "2026-10-01T12:00:00Z", "2026-12-10T13:00:00Z");
    // uma nota dentro e outra fora do período (pela data do registro)
    await prisma.interacaoCliente.createMany({ data: [
      { id: "n-dentro", empresaId: "e1", clienteId: "c1", usuarioId: "u1", tipo: "LIGACAO", descricao: "Pediu visita", criadoEm: D("2026-12-02T12:00:00Z") },
      { id: "n-fora", empresaId: "e1", clienteId: "c1", usuarioId: "u1", tipo: "LIGACAO", descricao: "Antiga", criadoEm: D("2026-11-02T12:00:00Z") },
    ] });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem período: tudo, como antes", async () => {
    const r = await historicoApi();
    expect(r.status).toBe(200);
    expect(ids(r.json)).toEqual(["nota-n-dentro", "nota-n-fora", "os-criada-os-a", "os-criada-os-b", "os-criada-os-c"].sort());
  });

  it("com período: OS pela data de agendamento (atividade não cancelada ou a da OS); a nota pela data do registro", async () => {
    const r = await historicoApi("?periodoDe=2026-12-01&periodoAte=2026-12-10");
    expect(ids(r.json)).toEqual(["nota-n-dentro", "os-criada-os-a", "os-criada-os-c"].sort());
    const osA = r.json.eventos.find((e: any) => e.id === "os-criada-os-a");
    expect(osA.detalhe).toBe("Agendada para 05/12/2026 às 08:00 · Ar pingando");
  });

  it("só o início ou só o fim também filtram", async () => {
    expect(ids((await historicoApi("?periodoDe=2027-01-01")).json)).toEqual(["os-criada-os-b"]);
    expect(ids((await historicoApi("?periodoAte=2026-11-30")).json)).toEqual(["nota-n-fora"]);
  });

  it("o período é o dia inteiro de Brasília (lib/fuso › periodoInstanteBR)", () => {
    expect(periodoInstanteBR("2026-12-01", "2026-12-10")).toEqual({ gte: D("2026-12-01T03:00:00Z"), lt: D("2026-12-11T03:00:00Z") });
  });
});
