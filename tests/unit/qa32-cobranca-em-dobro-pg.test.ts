/**
 * QA-32 (Crítico): "Gerar medições do mês" cobrava de novo a mensalidade de um contrato cuja conta da competência já
 * existia SEM medição. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - previsão recebida adiantada ("Informar recebimento" na previsão): o contrato não entra de novo; a resposta diz
 *    "Já cobrado" com a conta; nenhuma medição nasce e a conta continua a mesma, com o mesmo valor;
 *  - conta lançada à mão para a competência (em aberto, sem medição): o mesmo;
 *  - cliente com 2 contratos, um já cobrado: a medição sai só com o outro, no valor dele;
 *  - a previsão ainda PREVISTA continua sendo cobrada pela medição (o caminho de sempre);
 *  - a conta ligada a uma medição CANCELADA, já recebida, também segura a competência;
 *  - a rotina automática (faturamento de contratos) não cria a medição e encerra dizendo a conta.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/qa32-cobranca-em-dobro-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { comContaDaBaixa } from "../util/conta-da-baixa";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qa32_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  corpo = await comContaDaBaixa(rota, metodo, corpo, sessao.atual?.user?.empresaId, params); // pergunta 7: baixa sempre com conta
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 90_000 });
const em = (iso: string) => vi.setSystemTime(new Date(iso));

describe.skipIf(!URL_PG)("QA-32: a mensalidade já lançada numa conta não entra de novo na medição (PostgreSQL real)", () => {
  let prisma: any;
  let rodar: (o?: { agora?: Date; empresaId?: string }) => Promise<any>;
  let seq = 0;

  const criar = async (dados: Record<string, unknown>) => {
    const numero = `CT-${40 + ++seq}`;
    const r = await chamar("contratos", "POST", {}, {
      numero, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1500, dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 5, ...dados,
    });
    expect(r.status).toBe(201);
    return { id: r.json.id as string, numero };
  };
  const conta = (contratoId: string, ano: number, mes: number) => prisma.contaReceber.findFirst({ where: { contratoId, refAno: ano, refMes: mes, status: { not: "CANCELADO" } } });
  const contasDa = (contratoId: string, ano: number, mes: number) => prisma.contaReceber.findMany({ where: { contratoId, refAno: ano, refMes: mes } });
  const medicoesDoCliente = (clienteId: string, ano: number, mes: number) =>
    prisma.medicao.findMany({ where: { clienteId, ano, mes, status: { not: "CANCELADA" } }, include: { itens: true } });
  const gerar = (mes: number, ano: number) => chamar("medicoes/gerar-mes", "POST", {}, { mes, ano });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ rodarFaturamentoContratos: rodar } = await import("@/lib/faturamento/rotina-contratos-server"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: Array.from({ length: 6 }, (_, i) => ({
      id: `c${i + 1}`, empresaId: "e1", nome: `Cliente ${i + 1}`, cpfCnpj: `${String(i + 10).padStart(2, "0")}.111.111/0001-11`, diaFaturamento: 1,
    })) });
    vi.useFakeTimers({ toFake: ["Date"] });
    em("2026-12-08T15:00:00.000Z");
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("previsão recebida adiantada: janeiro não entra de novo; a resposta diz Já cobrado com a conta; a conta fica como está", async () => {
    const ct = await criar({ clienteId: "c1" });
    const jan = await conta(ct.id, 2027, 1);
    expect(jan.status).toBe("PREVISTO");
    // O cliente pagou adiantado: "Informar recebimento" direto na previsão (sem medição)
    expect((await chamar("contas-receber/[id]/recebimentos", "POST", { id: jan.id }, { data: "2026-12-08" })).status).toBe(201);
    expect((await conta(ct.id, 2027, 1)).status).toBe("RECEBIDO");

    const r = await gerar(1, 2027);
    expect(r.status).toBe(200);
    expect(r.json.criadas).toBe(0);
    expect(r.json.jaCobrados).toEqual([{ contrato: ct.numero, conta: { id: jan.id, numero: jan.numero } }]);
    expect(await medicoesDoCliente("c1", 2027, 1)).toHaveLength(0);
    const depois = await contasDa(ct.id, 2027, 1);
    expect(depois.map((c: any) => [c.id, c.status, Number(c.valor), c.medicaoId])).toEqual([[jan.id, "RECEBIDO", 1500, null]]);
    // Gerar de novo: continua sem medição
    expect((await gerar(1, 2027)).json.criadas).toBe(0);
    expect(await medicoesDoCliente("c1", 2027, 1)).toHaveLength(0);
  });

  it("conta lançada à mão para a competência (em aberto, sem medição): o contrato não entra de novo", async () => {
    const ct = await criar({ clienteId: "c2" });
    // Dezembro lançado à mão (como o CR-942 do QA): a previsão de dezembro virou a conta em aberto, sem medição
    const dez = await conta(ct.id, 2026, 12);
    await prisma.contaReceber.update({ where: { id: dez.id }, data: { status: "A_RECEBER" } });
    const r = await gerar(12, 2026);
    expect(r.json.jaCobrados).toContainEqual({ contrato: ct.numero, conta: { id: dez.id, numero: dez.numero } });
    expect(await medicoesDoCliente("c2", 2026, 12)).toHaveLength(0);
    expect((await contasDa(ct.id, 2026, 12)).map((c: any) => [c.status, Number(c.valor), c.medicaoId])).toEqual([["A_RECEBER", 1500, null]]);
  });

  it("conta da competência gravada sem previsão (contrato antigo, sem a previsão do mês): também segura", async () => {
    const ct = await criar({ clienteId: "c3" });
    // Sem a previsão de março (contrato de antes das previsões); a conta lançada à mão no lugar, ligada ao contrato e ao mês
    await prisma.contaReceber.deleteMany({ where: { contratoId: ct.id, refAno: 2027, refMes: 3 } });
    const avulsa = await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c3", contratoId: ct.id, refAno: 2027, refMes: 3, numero: "CR-942", descricao: "Mensalidade de março",
      valor: 1500, status: "A_RECEBER", dataVencimento: new Date("2027-03-05T00:00:00Z"),
    } });
    const r = await gerar(3, 2027);
    expect(r.json.jaCobrados).toContainEqual({ contrato: ct.numero, conta: { id: avulsa.id, numero: "CR-942" } });
    expect(await medicoesDoCliente("c3", 2027, 3)).toHaveLength(0);
  });

  it("cliente com 2 contratos, um já cobrado: a medição sai só com o outro, no valor dele; a previsão PREVISTA segue cobrada pela medição", async () => {
    const pago = await criar({ clienteId: "c4" });
    const outro = await criar({ clienteId: "c4", valorMensal: 2100 });
    const fev = await conta(pago.id, 2027, 2);
    expect((await chamar("contas-receber/[id]/recebimentos", "POST", { id: fev.id }, { data: "2026-12-08" })).status).toBe(201);

    const r = await gerar(2, 2027);
    expect(r.json.jaCobrados).toEqual([{ contrato: pago.numero, conta: { id: fev.id, numero: fev.numero } }]);
    const medsC4 = await medicoesDoCliente("c4", 2027, 2);
    expect(medsC4).toHaveLength(1);
    const [m] = medsC4;
    expect([Number(m.valorTotal), m.itens.length, m.contratoId]).toEqual([2100, 1, outro.id]);
    // A previsão do outro contrato foi ligada à medição; a do já cobrado ficou como estava
    expect((await conta(outro.id, 2027, 2)).medicaoId).toBe(m.id);
    expect((await contasDa(pago.id, 2027, 2)).map((c: any) => [c.status, c.medicaoId])).toEqual([["RECEBIDO", null]]);
  });

  it("conta recebida que ficou de uma medição cancelada: a competência continua cobrada", async () => {
    const ct = await criar({ clienteId: "c5" });
    await gerar(4, 2027);
    const medsC5 = await medicoesDoCliente("c5", 2027, 4);
    expect(medsC5).toHaveLength(1);
    const [m] = medsC5;
    const abr = await conta(ct.id, 2027, 4);
    expect(abr.medicaoId).toBe(m.id);
    // O dinheiro entrou e a medição foi cancelada depois (a conta ficou recebida, presa à medição cancelada)
    await prisma.contaReceber.update({ where: { id: abr.id }, data: { status: "RECEBIDO", dataRecebimento: new Date("2027-04-05T00:00:00Z") } });
    await prisma.medicao.update({ where: { id: m.id }, data: { status: "CANCELADA" } });
    const r2 = await gerar(4, 2027);
    expect(await medicoesDoCliente("c5", 2027, 4)).toHaveLength(0);
    expect(r2.json.jaCobrados).toContainEqual({ contrato: ct.numero, conta: { id: abr.id, numero: abr.numero } });
  });

  it("rotina automática: não cria a medição da competência já recebida e encerra dizendo a conta", async () => {
    const ct = await criar({ clienteId: "c6", diaFaturamento: 10, faturamentoAutomatico: true });
    const jan = await conta(ct.id, 2027, 1);
    expect((await chamar("contas-receber/[id]/recebimentos", "POST", { id: jan.id }, { data: "2026-12-08" })).status).toBe(201);
    em("2027-01-10T11:23:00.000Z");
    await rodar({ empresaId: "e1" });
    const ex = await prisma.faturamentoContratoExecucao.findUnique({ where: { contratoId_refAno_refMes: { contratoId: ct.id, refAno: 2027, refMes: 1 } } });
    expect([ex.situacao, ex.erro, ex.medicaoId]).toEqual(["CANCELADA", `Já cobrado na conta ${jan.numero}.`, null]);
    expect(await prisma.medicao.count({ where: { contratoId: ct.id } })).toBe(0);
    em("2026-12-08T15:00:00.000Z");
  });
});
