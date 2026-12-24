/**
 * Boleto pago no banco de uma conta que não cobra mais nada (cancelada ou renegociada), PostgreSQL real e o banco simulado:
 *  - a conta não muda, o boleto passa a Pago, o histórico registra e o sino avisa uma vez só;
 *  - a lista "Boleto com problema" mostra a conta, mesmo cancelada; a lista comum segue sem ela;
 *  - reaberta, a baixa do boleto entra; com o banco fora do ar, fica a marca e a conferência dá a baixa depois.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/boleto-pago-conta-encerrada-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_boleto_encerrada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const banco = vi.hoisted(() => ({ consulta: {} as Record<string, any> }));
const push = vi.hoisted(() => ({ envios: [] as any[] }));
const USUARIO = { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", tecnicoId: null };
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { ...USUARIO, permissoes: permissoesTotais() } })) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("@/lib/push/eventos", async (real) => ({ ...(await real<object>()), agendarPush: (f: () => Promise<unknown>) => { void f(); } }));
vi.mock("@/lib/push/servidor", async (real) => ({
  ...(await real<object>()), usuariosComAparelho: vi.fn(async () => ["uA"]), enviarPush: vi.fn(async (p: any) => { push.envios.push(p); return { enviados: ["uA"] }; }),
}));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  consultarBoletoInter: vi.fn(async (_e: string, cs: string) => { const r = banco.consulta[cs]; if (r instanceof Error) throw r; return r ?? { cobranca: { situacao: "A_RECEBER" } }; }),
}));

const PAGO = { cobranca: { situacao: "RECEBIDO", dataSituacao: "2026-11-12" } };
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Boleto pago de conta encerrada (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  let conferir: typeof import("@/lib/financeiro/boleto-conferir-server").conferirBoletoDaConta;
  let filtro: typeof import("@/lib/listas/filtros").whereContasReceber;

  const nova = async (status: string) => {
    const id = `cr${++n}`;
    await prisma.contaReceber.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Visita", valor: 500, dataVencimento: new Date("2026-11-30T00:00:00Z"), status,
      boletoId: `cs${n}`, boletoStatus: "EMITIDO", boletoLinhaDigitavel: "0779", boletoEmitidoEm: new Date("2026-11-01T12:00:00Z"),
    } });
    return id;
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: true, eventos: true } });
  const naLista = async (sp: Record<string, string>) => (await prisma.contaReceber.findMany({ where: filtro("e1", sp as any), select: { id: true } })).map((c: any) => c.id);
  const reabrir = async (id: string) => {
    const { POST } = await import("@/app/api/contas-receber/[id]/reabrir/route");
    const r = await POST(new NextRequest("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ conferirBoletoDaConta: conferir } = await import("@/lib/financeiro/boleto-conferir-server"));
    ({ whereContasReceber: filtro } = await import("@/lib/listas/filtros"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria Pão Quente", cpfCnpj: "11222333000181" } });
  }, 240_000);
  beforeEach(() => { push.envios = []; banco.consulta = {}; });
  afterAll(async () => { if (prisma) { await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma.$disconnect(); } });

  it.each(["CANCELADO", "RENEGOCIADO"])("conta %s: não baixa, marca, registra e avisa uma vez, mesmo com o aviso repetido", async (status) => {
    const id = await nova(status);
    banco.consulta[`cs${n}`] = PAGO;
    const [a, b] = await Promise.all([conferir("e1", id), conferir("e1", id)]);
    expect([a.mudou, b.mudou].filter(Boolean)).toHaveLength(1);
    expect((await conferir("e1", id)).mudou).toBe(false);
    const c = await conta(id);
    expect([c.status, c.boletoStatus, c.recebimentos.length, Number(c.valorRecebido)]).toEqual([status, "PAGO", 0, 0]);
    expect(c.eventos.map((e: any) => [e.tipo, e.detalhe.replace(/\s/g, " ")])).toEqual([["BOLETO_PAGO_ENCERRADA", "R$ 500,00 em 12/11/2026"]]);
    await vi.waitFor(() => expect(push.envios).toHaveLength(1));
    expect(push.envios[0]).toMatchObject({ chave: `boleto-encerrada:${id}`, mensagem: { url: `/financeiro/contas-receber?conta=${id}` } });
    expect(await naLista({ boleto: "problema", periodo: "todos" })).toContain(id);
  });

  it("já recebida à mão: não baixa de novo, registra, avisa uma vez e aparece no filtro", async () => {
    const id = await nova("A_RECEBER");
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId: id, data: new Date("2026-11-10T00:00:00Z"), formaPagamento: "PIX", origem: "MANUAL", valor: 500 }));
    banco.consulta[`cs${n}`] = PAGO;
    await Promise.all([conferir("e1", id), conferir("e1", id)]);
    expect((await conferir("e1", id)).mudou).toBe(false);
    const c = await conta(id);
    expect([c.status, c.boletoStatus, c.recebimentos.length, Number(c.valorRecebido)]).toEqual(["RECEBIDO", "PAGO", 1, 500]);
    expect(c.eventos.filter((e: any) => e.tipo === "BOLETO_PAGO_ENCERRADA").map((e: any) => e.detalhe.replace(/\s/g, " "))).toEqual(["R$ 500,00 em 12/11/2026"]);
    await vi.waitFor(() => expect(push.envios).toHaveLength(1));
    expect(push.envios[0].mensagem.titulo.replace(/\s/g, " ")).toBe("Boleto pago de conta já recebida: R$ 500,00");
    expect(push.envios[0].mensagem.corpo).toContain("veja se o cliente pagou duas vezes");
    expect(await naLista({ boleto: "problema", periodo: "todos" })).toContain(id);
  });

  it("cancelada sem pagamento no banco: segue fora da lista e sem aviso", async () => {
    const id = await nova("CANCELADO");
    banco.consulta[`cs${n}`] = { cobranca: { situacao: "CANCELADO" } };
    expect((await conferir("e1", id)).mudou).toBe(false);
    expect(await naLista({ boleto: "problema", periodo: "todos" })).not.toContain(id);
    expect(push.envios).toEqual([]);
  });

  it("a lista comum continua sem a cancelada com o boleto pago", async () => {
    const id = await nova("CANCELADO");
    banco.consulta[`cs${n}`] = PAGO;
    await conferir("e1", id);
    expect(await naLista({ periodo: "todos" })).not.toContain(id);
  });

  it("reaberta: a baixa do boleto entra na data do banco, uma vez", async () => {
    const id = await nova("CANCELADO");
    banco.consulta[`cs${n}`] = PAGO;
    await conferir("e1", id);
    expect(await reabrir(id)).toEqual({ status: 200, json: { ok: true, recebida: true } });
    const c = await conta(id);
    expect([c.status, c.boletoStatus, Number(c.valorRecebido)]).toEqual(["RECEBIDO", "PAGO", 500]);
    expect(c.recebimentos.map((r: any) => [r.origem, r.data.toISOString().slice(0, 10)])).toEqual([["BOLETO", "2026-11-12"]]);
    expect((await conferir("e1", id)).mudou).toBe(false);
  });

  it("reaberta com o banco fora do ar: fica com a marca, e a conferência dá a baixa depois; estornada, não volta sozinha", async () => {
    const id = await nova("CANCELADO"), cs = `cs${n}`;
    banco.consulta[cs] = PAGO;
    await conferir("e1", id);
    banco.consulta[cs] = new Error("fora do ar");
    expect(await reabrir(id)).toEqual({ status: 200, json: { ok: true, recebida: false } });
    expect((await conta(id)).status).toBe("A_RECEBER");
    expect(await naLista({ boleto: "problema", periodo: "todos" })).toContain(id);
    banco.consulta[cs] = PAGO;
    expect((await conferir("e1", id)).mudou).toBe(true);
    expect((await conta(id)).status).toBe("RECEBIDO");

    await prisma.contaReceberRecebimento.updateMany({ where: { contaReceberId: id }, data: { estornadoEm: new Date() } });
    await prisma.contaReceber.update({ where: { id }, data: { status: "A_RECEBER", valorRecebido: 0 } });
    expect((await conferir("e1", id)).mudou).toBe(false);
    expect((await conta(id)).recebimentos).toHaveLength(1);
  });
});
