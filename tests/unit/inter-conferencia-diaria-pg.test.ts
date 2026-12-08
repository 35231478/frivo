/**
 * Boleto do Inter — conferência automática diária, PostgreSQL real (o Inter é simulado):
 *  - o cron só roda com o CRON_SECRET e está no vercel.json e no middleware;
 *  - confere todas as empresas com o Inter ligado, cada uma com a própria credencial;
 *  - passa de um lote (os que seguem em aberto não são vistos duas vezes) e para no prazo;
 *  - empresa com o Inter desligado ou incompleto fica de fora; erro numa empresa não para as outras.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-conferencia-diaria-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_diaria_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const inter = vi.hoisted(() => ({
  ativo: { e1: true, e2: true, e3: false } as Record<string, boolean>,
  pagos: new Set<string>(),
  consultas: [] as string[],
  falhaEmpresa: null as string | null,
}));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async (empresaId: string) => ({ ativo: !!inter.ativo[empresaId], config: inter.ativo[empresaId] ? {} : null })),
  consultarBoletoInter: vi.fn(async (empresaId: string, cs: string) => {
    if (inter.falhaEmpresa === empresaId) throw new Error("certificado vencido");
    inter.consultas.push(`${empresaId}:${cs}`);
    return { cobranca: { situacao: inter.pagos.has(cs) ? "RECEBIDO" : "A_RECEBER", dataSituacao: "2026-11-14" } };
  }),
}));

const AGORA = new Date("2026-11-15T15:00:00.000Z");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — conferência automática diária (PostgreSQL real)", () => {
  let prisma: any;
  let conferirTodas: typeof import("@/lib/financeiro/boleto-conferir-server").conferirBoletosDeTodasEmpresas;
  let conferirEmpresa: typeof import("@/lib/financeiro/boleto-conferir-server").conferirBoletosEmAberto;

  const criarBoletos = async (empresaId: string, n: number, prefixo: string) => {
    const dados = Array.from({ length: n }, (_, i) => ({
      id: `${prefixo}-${String(i).padStart(3, "0")}`, empresaId, clienteId: `c-${empresaId}`, numero: `CR-${prefixo}-${i}`, descricao: "Mensalidade",
      valor: 100, dataVencimento: new Date("2026-11-30T00:00:00Z"), status: "A_RECEBER",
      boletoId: `${prefixo}-cs-${i}`, boletoStatus: "EMITIDO", boletoEmitidoEm: new Date(Date.UTC(2026, 10, 1, 0, i)),
    }));
    await prisma.contaReceber.createMany({ data: dados });
    return dados;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=6`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ conferirBoletosDeTodasEmpresas: conferirTodas, conferirBoletosEmAberto: conferirEmpresa } = await import("@/lib/financeiro/boleto-conferir-server"));
    await import("@/app/api/cron/conferir-boletos/route");
    for (const e of ["e1", "e2", "e3"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `1234567800019${e.slice(1)}`, email: `${e}@x.com` } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente", cpfCnpj: "11222333000181" } });
      await prisma.integracaoInter.create({ data: { empresaId: e, ativo: true, webhookSecret: `tk-${e}` } });
    }
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(async () => {
    inter.pagos = new Set(); inter.consultas = []; inter.falhaEmpresa = null;
    await prisma.contaReceberRecebimento.deleteMany({});
    await prisma.contaReceberEvento.deleteMany({});
    await prisma.contaReceber.deleteMany({});
  });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o cron exige o CRON_SECRET e está agendado e liberado no middleware", async () => {
    const { GET } = await import("@/app/api/cron/conferir-boletos/route");
    const antes = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "segredo";
    try {
      expect((await GET(new NextRequest("http://localhost/api/cron/conferir-boletos"))).status).toBe(401);
      expect((await GET(new NextRequest("http://localhost/api/cron/conferir-boletos", { headers: { authorization: "Bearer outro" } }))).status).toBe(401);
      const ok = await GET(new NextRequest("http://localhost/api/cron/conferir-boletos", { headers: { authorization: "Bearer segredo" } }));
      expect(ok.status).toBe(200);
      delete process.env.CRON_SECRET;
      expect((await GET(new NextRequest("http://localhost/api/cron/conferir-boletos", { headers: { authorization: "Bearer undefined" } }))).status).toBe(401);
    } finally {
      if (antes === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = antes;
    }
    const vercel = JSON.parse(readFileSync(path.join(RAIZ, "vercel.json"), "utf8"));
    expect(vercel.crons.map((c: { path: string }) => c.path)).toContain("/api/cron/conferir-boletos");
    expect(readFileSync(path.join(RAIZ, "middleware.ts"), "utf8")).toContain('"/api/cron/conferir-boletos"');
  });

  it("todas as empresas ligadas, cada uma com a própria credencial; desligada fica de fora", async () => {
    const a = await criarBoletos("e1", 3, "a");
    const b = await criarBoletos("e2", 2, "b");
    await criarBoletos("e3", 2, "c");
    inter.pagos.add(a[1].boletoId);
    inter.pagos.add(b[0].boletoId);

    const r = await conferirTodas();
    expect(r.e1).toMatchObject({ total: 3, pagos: 1, completo: true });
    expect(r.e2).toMatchObject({ total: 2, pagos: 1, completo: true });
    expect(r.e3).toBeUndefined();
    expect(inter.consultas.every((c) => c.startsWith("e1:a-") || c.startsWith("e2:b-"))).toBe(true);

    const pago = await prisma.contaReceber.findUnique({ where: { id: a[1].id } });
    expect(pago).toMatchObject({ status: "RECEBIDO", boletoStatus: "PAGO" });
    expect(pago.dataRecebimento.toISOString().slice(0, 10)).toBe("2026-11-14");
    // Rodar de novo não baixa duas vezes
    await conferirTodas();
    expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: a[1].id } })).toBe(1);
  });

  it("passa de um lote sem ver o mesmo boleto duas vezes, e respeita o limite", async () => {
    const lote = await criarBoletos("e1", 130, "d");
    inter.pagos.add(lote[0].boletoId);
    inter.pagos.add(lote[129].boletoId);
    const r = await conferirEmpresa("e1", { limite: 2000 });
    expect(r).toMatchObject({ total: 130, pagos: 2, erros: 0, completo: true });
    expect(new Set(inter.consultas).size).toBe(130);
    expect(inter.consultas[0]).toBe("e1:d-cs-0");

    inter.consultas = [];
    const parcial = await conferirEmpresa("e1", { limite: 50 });
    expect(parcial).toMatchObject({ total: 50, completo: false });
  });

  it("para no prazo; erro numa empresa não para as outras", async () => {
    await criarBoletos("e1", 3, "e");
    const f = await criarBoletos("e2", 2, "f");
    inter.falhaEmpresa = "e1";
    inter.pagos.add(f[1].boletoId);
    const r = await conferirTodas();
    expect(r.e1).toMatchObject({ total: 3, erros: 3 });
    expect(r.e2).toMatchObject({ total: 2, pagos: 1 });

    const semTempo = await conferirTodas(Date.now() - 1);
    expect(semTempo.e1).toEqual({ erro: "sem tempo nesta rodada" });
  });
});
