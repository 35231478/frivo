/**
 * Caça aos fluxos, rodada 3 (FX-23, FX-24, FX-27, FX-28), com rotas reais e PostgreSQL real.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cacada-fluxos-3-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { instalarRelogio } from "./apoio/relogio-banco";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada3_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SEGREDO = "segredo-de-cron-do-teste";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const correio = vi.hoisted(() => ({ assuntos: [] as string[] }));
const quebra = vi.hoisted(() => ({ horizonte: false }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("resend", () => ({
  Resend: class { emails = { send: async (m: any) => { correio.assuntos.push(m.subject); await new Promise((r) => setTimeout(r, 20)); return { data: { id: "x" } }; } }; },
}));
vi.mock("@/lib/financeiro/conta-pagar-recorrencia-server", async (orig) => {
  const m = await orig<typeof import("@/lib/financeiro/conta-pagar-recorrencia-server")>();
  return { ...m, rolarHorizonteDeRecorrentes: async (...a: any[]) => { if (quebra.horizonte) throw new Error("banco fora"); return (m.rolarHorizonteDeRecorrentes as any)(...a); } };
});

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json", authorization: `Bearer ${SEGREDO}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Caça aos fluxos 3: rotina que falhou um dia e rodou dobrada no outro (PostgreSQL real)", () => {
  let prisma: any;
  let em: (iso: string) => Promise<void>;
  const criar = async (extra: Record<string, unknown>) => {
    const r = await chamar("contratos", "POST", {}, {
      numero: `CT-${Math.random().toString(36).slice(2, 8)}`, clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", dataInicio: "2027-01-01", diaFaturamento: 10,
      tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 0, ajusteFinsDeSemana: "MANTER", itens: [{ descricao: "Manutenção", quantidade: 1, valorUnitario: 1000 }], ...extra,
    });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    return r.json.id as string;
  };
  const rotina = () => chamar("cron/faturar-contratos", "GET");
  const mesesFaturados = async (contratoId: string) => (await prisma.medicao.findMany({ where: { contratoId }, orderBy: [{ ano: "asc" }, { mes: "asc" }] })).map((m: any) => `${m.ano}-${m.mes}`);
  const conta = (contratoId: string, mes: number) => prisma.contaReceber.findFirst({ where: { contratoId, refAno: 2027, refMes: mes } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=16`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.CRON_SECRET = SEGREDO;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL ||= "http://localhost:3000";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    em = await instalarRelogio(prisma, SCHEMA);
    await em("2027-01-04T15:00:00Z");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "a@ct.com.br", nomeRemetente: "Clima Total" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181", email: "c1@x.com" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("FX-23: dia 31 sem rotina: a rodada dobrada do dia 1º fatura o mês anterior uma vez; a chave ligada no dia 1º não", async () => {
    const dia31 = await criar({ faturamentoAutomatico: true, aprovacaoAutomatica: true, diaFaturamento: 31 });
    const manual = await criar({ diaFaturamento: 31 });
    await em("2027-02-01T10:00:00Z");
    // Ligar a chave agora (o contrato é salvo hoje) não fatura janeiro
    await prisma.contrato.update({ where: { id: manual }, data: { faturamentoAutomatico: true, aprovacaoAutomatica: true } });
    await em("2027-02-01T11:23:00Z");
    await Promise.all([rotina(), rotina()]);
    await rotina();
    expect(await mesesFaturados(dia31)).toEqual(["2027-1"]);
    expect(await mesesFaturados(manual)).toEqual([]);
    await em("2027-02-28T11:23:00Z");
    await rotina();
    expect([await mesesFaturados(dia31), await mesesFaturados(manual)]).toEqual([["2027-1", "2027-2"], ["2027-2"]]);
    await prisma.contrato.updateMany({ data: { faturamentoAutomatico: false } });
  });

  it("FX-24 e FX-28: detalhes do dia 20 sem rotina saem no dia 21, um só com a rodada dobrada, como cobrança em atraso", async () => {
    await em("2027-03-02T15:00:00Z");
    const comDia = await criar({ emailDetalhesDia: 20 });
    const c = await conta(comDia, 3);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { status: "A_RECEBER" } });
    // Outro contrato, com a cobrança liberada só depois do dia 20: não teria saído no dia
    const depois = await criar({ emailDetalhesDia: 20 });
    await em("2027-03-21T10:00:00Z");
    await prisma.contaReceber.update({ where: { id: (await conta(depois, 3)).id }, data: { status: "A_RECEBER" } });
    correio.assuntos = [];
    await em("2027-03-21T11:23:00Z");
    await Promise.all([rotina(), rotina()]);
    await rotina();
    await em("2027-03-22T11:23:00Z");
    await rotina();
    expect(correio.assuntos).toEqual([expect.stringMatching(/^Cobrança em atraso: .+ · Clima Total$/)]); // diz qual cobrança
    const logs = await prisma.emailLog.findMany({ where: { referenciaTipo: "ContaReceber" } });
    expect(logs.map((l: any) => [l.referenciaId, l.status])).toEqual([[c.id, "ENVIADO"]]);
    await prisma.contrato.updateMany({ data: { emailDetalhesDia: null } });
  });

  it("FX-27: um passo da rotina que falha não impede o faturamento; a rodada responde 500 com o nome do passo", async () => {
    await em("2027-04-01T15:00:00Z");
    const ct = await criar({ faturamentoAutomatico: true, aprovacaoAutomatica: true, diaFaturamento: 5 });
    await em("2027-04-05T11:23:00Z");
    quebra.horizonte = true;
    const r = await rotina();
    quebra.horizonte = false;
    // Com as Rotinas (#1361), a rodada que falha sai como FALHOU no registro e o nome do passo vem no erro
    expect([r.status, r.json.ok]).toEqual([500, false]);
    expect(r.json.erro).toMatch(/Passos com erro: recorrentes\b/);
    expect(await mesesFaturados(ct)).toEqual(["2027-4"]);
    expect((await rotina()).status).toBe(200);
  });
});
