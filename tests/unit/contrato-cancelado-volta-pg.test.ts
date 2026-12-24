/**
 * CONTRATO CANCELADO POR ENGANO — PostgreSQL real e rota real. O Cancelado tira todas as cobranças ainda não faturadas,
 * inclusive as do mês dele e de antes. Ativado de novo num mês seguinte, essas voltam (o serviço foi prestado); as do
 * tempo em que ficou cancelado, a cancelada à mão e a do mês fechado, não. O aviso diz antes quantas voltam.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contrato_volta_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });
const D = (d: string) => new Date(`${d}T12:00:00.000Z`);

describe.skipIf(!URL_PG)("contrato cancelado por engano (PostgreSQL real)", () => {
  let prisma: any;
  const status = async (novo: string, metodo: "PATCH" | "GET" = "PATCH") => {
    const mod: any = metodo === "PATCH" ? await import("@/app/api/contratos/[id]/status/route") : await import("@/app/api/contratos/[id]/impacto/route");
    const r: Response = await mod[metodo](new NextRequest(`http://localhost/api/x?status=${novo}`, { method: metodo, ...(metodo === "PATCH" && { body: JSON.stringify({ status: novo, motivo: "Engano" }) }) }), { params: Promise.resolve({ id: "ct1" }) });
    return { http: r.status, json: await r.json() };
  };
  const situacoes = async () => Object.fromEntries((await prisma.contaReceber.findMany({ where: { contratoId: "ct1" }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] })).map((c: any) => [`${c.refAno}-${String(c.refMes).padStart(2, "0")}`, c.status]));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-20T15:00:00.000Z"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria Exemplo", cpfCnpj: "11222333000181" } });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 500, dataInicio: D("2026-01-01"), dataFim: D("2026-12-31"), diaVencimento: 10 } });
    // Janeiro cancelada à mão; fevereiro faturada (recebida); março a maio ainda não faturadas
    const conta = (mes: number, st: string, extra = {}) => prisma.contaReceber.create({ data: { id: `m${mes}`, empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: `CT-1/2026${String(mes).padStart(2, "0")}`, descricao: "Mensalidade", valor: 500, status: st, refAno: 2026, refMes: mes, dataVencimento: D(`2026-${String(mes).padStart(2, "0")}-10`), ...extra } });
    await conta(1, "CANCELADO", { canceladaEm: D("2026-02-01") });
    await prisma.contaReceberEvento.create({ data: { empresaId: "e1", contaReceberId: "m1", tipo: "CANCELADA", detalhe: "Cortesia" } });
    await conta(2, "RECEBIDO", { valorRecebido: 500 });
    await conta(3, "PREVISTO"); await conta(4, "PREVISTO"); await conta(5, "PREVISTO"); await conta(6, "PREVISTO"); await conta(7, "PREVISTO"); await conta(8, "PREVISTO");
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("ativado de novo dois meses depois: voltam as de até o mês do cancelamento e as do mês corrente em diante", async () => {
    expect((await status("CANCELADO")).http).toBe(200);
    expect(await situacoes()).toMatchObject({ "2026-01": "CANCELADO", "2026-02": "RECEBIDO", "2026-03": "CANCELADO", "2026-05": "CANCELADO", "2026-08": "CANCELADO" });
    // Abril foi conferido e fechado enquanto o contrato estava cancelado
    vi.setSystemTime(new Date("2026-07-06T15:00:00.000Z"));
    await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-04", acao: "FECHAR", usuarioId: "uA", usuarioNome: "Ana" } });
    expect((await status("ATIVO", "GET")).json.avisos.map((a: string) => a.replace(/\u00a0/g, " "))).toEqual(["Voltam 2 cobranças de antes do cancelamento (R$ 1.000,00): saem no Faturar o mês.", "Entram 6 cobranças previstas a partir de 07/2026 (R$ 3.000,00)."]);
    expect((await status("ATIVO")).http).toBe(200);
    const s = await situacoes();
    expect(s).toMatchObject({ "2026-01": "CANCELADO", "2026-02": "RECEBIDO", "2026-03": "PREVISTO", "2026-04": "CANCELADO", "2026-05": "PREVISTO", "2026-06": "CANCELADO", "2026-07": "PREVISTO", "2026-08": "PREVISTO" });
    expect(await prisma.contaReceberEvento.findMany({ where: { contaReceberId: "m3" }, orderBy: { criadoEm: "asc" }, select: { tipo: true } })).toEqual([{ tipo: "CANCELADA" }, { tipo: "REABERTA" }]);
    // Uma conta por competência
    expect(new Set((await prisma.contaReceber.findMany({ where: { contratoId: "ct1" } })).map((c: any) => c.refMes)).size).toBe(await prisma.contaReceber.count({ where: { contratoId: "ct1" } }));
  });

  it("suspenso e ativado de novo segue como era: o tempo parado não volta", async () => {
    expect((await status("SUSPENSO")).http).toBe(200);
    vi.setSystemTime(new Date("2026-09-06T15:00:00.000Z"));
    // Do mês atual em diante: setembro a dezembro
    expect((await status("ATIVO", "GET")).json.avisos.map((a: string) => a.replace(/\u00a0/g, " "))).toEqual(["Entram 4 cobranças previstas a partir de 09/2026 (R$ 2.000,00)."]);
    expect((await status("ATIVO")).http).toBe(200);
    expect(await situacoes()).toMatchObject({ "2026-07": "PREVISTO", "2026-08": "CANCELADO", "2026-09": "PREVISTO" });
  });
});
