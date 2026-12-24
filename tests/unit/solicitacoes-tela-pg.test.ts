/**
 * OPERAÇÕES › SOLICITAÇÕES (Field) em PostgreSQL real: pendente, aceita e recusada (a cancelada depois de aceita não é
 * recusa), os filtros, a do link, a planilha com permissão e o isolamento entre empresas. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_sol_tela_${process.pid}`;
const h = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
const como = (permissoes: Permissoes, empresaId = "e1") => { h.sessao = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } }; };
const quem = { id: "u1", role: "ADMIN", permissoes: permissoesTotais() };
const dia = (d: number) => new Date(`2026-12-${d}T10:00:00-03:00`);

describe.skipIf(!URL_PG)("Solicitações, a tela (PostgreSQL real)", () => {
  let prisma: any;
  let s: typeof import("@/lib/solicitacoes-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    s = await import("@/lib/solicitacoes-server");
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "a@x.test" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.test" }] });
    await prisma.usuario.createMany({ data: ["1", "2"].map((n) => ({ id: `u${n}`, empresaId: `e${n}`, nome: `Ana ${n}`, email: `a${n}@x.test`, senha: "x", role: "ADMIN" })) });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Escola", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Hotel", cpfCnpj: "2" }, { id: "cx", empresaId: "e2", nome: "De outra", cpfCnpj: "3" }] });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Corretiva" } });
    const os = (n: number, status: string, extra: object = {}) => ({ id: `os${n}`, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", criadoPorId: "u1", descricao: "=Pinga água", origem: "PORTAL_CLIENTE", status, criadoEm: dia(10 + n), ...extra });
    await prisma.ordemServico.createMany({ data: [
      os(1, "AGUARDANDO_ATENDIMENTO"), os(2, "AGUARDANDO_ATENDIMENTO", { clienteId: "c2", origem: "WHATSAPP" }),
      os(3, "AGENDADA", { tipoOsId: "tp1", responsavelId: "u1" }), os(4, "CANCELADA"), os(5, "CANCELADA"), os(6, "ABERTA", { origem: "MANUAL" }),
      os(7, "AGUARDANDO_ATENDIMENTO", { empresaId: "e2", clienteId: "cx", criadoPorId: "u2" }),
    ] });
    await prisma.atividadeOs.create({ data: { id: "a3", empresaId: "e1", ordemServicoId: "os3", titulo: "Visita", dataAgendada: dia(20) } });
    await prisma.osHistorico.createMany({ data: [
      { ordemServicoId: "os4", usuarioId: "u1", acao: "Solicitação recusada", detalhes: "AGUARDANDO_ATENDIMENTO → CANCELADA — Motivo: fora da área" },
      { ordemServicoId: "os5", usuarioId: "u1", acao: "OS inativada (cancelada)", detalhes: "AGENDADA → CANCELADA" },
    ] });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  const ids = async (sp: Record<string, string> = {}) => (await s.carregarSolicitacoes("e1", sp, quem)).linhas.map((l) => l.id);

  it("abre nas pendentes, da mais nova para a mais antiga; as outras abas separam aceita de recusada", async () => {
    expect(await ids()).toEqual(["os2", "os1"]);
    expect(await ids({ situacao: "ACEITA" })).toEqual(["os5", "os3"]);
    expect(await ids({ situacao: "RECUSADA" })).toEqual(["os4"]);
    expect(await ids({ situacao: "todas" })).toEqual(["os5", "os4", "os3", "os2", "os1"]);
    const d = await s.carregarSolicitacoes("e1", { situacao: "todas" }, quem);
    expect(d.pendentes).toBe(2);
    expect(d.linhas.map((l) => l.situacao)).toEqual(["ACEITA", "RECUSADA", "ACEITA", "PENDENTE", "PENDENTE"]);
    expect(d.linhas[1].recusa).toMatchObject({ por: "Ana 1", motivo: "fora da área" });
    expect(d.linhas[2]).toMatchObject({ agendadaPara: dia(20).toISOString(), responsavel: "Ana 1", tipoOs: "Corretiva" });
    expect(d.opcoes.responsaveis.map((o) => o.value)).toEqual(["u1"]);
  });
  it("os filtros", async () => {
    expect(await ids({ clienteId: "c2" })).toEqual(["os2"]);
    expect(await ids({ numero: "os-1" })).toEqual(["os1"]);
    expect(await ids({ de: "2026-12-12", ate: "2026-12-12" })).toEqual(["os2"]);
    expect(await ids({ de: "2026-02-31" })).toEqual(["os2", "os1"]);
    expect(await ids({ situacao: "todas", tipoOsId: "tp1,tp9" })).toEqual(["os3"]);
    expect(await ids({ situacao: "todas", responsavelId: "u1" })).toEqual(["os3"]);
  });
  it("a do link abre fora do filtro, mas nunca a de outra empresa nem a OS que não é solicitação", async () => {
    const link = async (id: string) => (await s.carregarSolicitacoes("e1", { id }, quem)).doLink?.id ?? null;
    expect([await link("os3"), await link("os6"), await link("os7")]).toEqual(["os3", null, null]);
  });
  it("a planilha segue o filtro e protege fórmula; sem OS › Visualizar, 403; outra empresa não vê", async () => {
    const { GET } = await import("@/app/api/solicitacoes/export/route");
    const baixar = (q: string) => GET(new NextRequest(`http://x/api/solicitacoes/export${q}`));
    como(permissoesTotais());
    const csv = await (await baixar("?situacao=RECUSADA")).text();
    expect(csv.trim().split("\r\n")).toHaveLength(2);
    expect(csv).toContain("fora da área");
    expect(csv).toContain("\"'=Pinga água\"");
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await baixar("")).status).toBe(403);
    como(permissoesTotais(), "e2");
    const outra = await (await baixar("?situacao=todas")).text();
    expect(outra).toContain("OS-7");
    expect(outra).not.toContain("OS-1");
  });
});
