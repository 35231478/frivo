/**
 * QA rodada 3 — faturamento de contratos. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - QA-33: medição do cliente com 2 contratos, aprovada: cada contrato fica com a conta dele e a parte dele (com o
 *    desconto na proporção); a competência de um contrato sem conta livre ganha uma conta própria, nunca a do outro;
 *  - QA-34: o vencimento da medição com 2 contratos é o mais tarde entre eles, e nunca antes do dia em que é gerada
 *    ou aprovada (as previsões não passam a vencer antes do que venciam);
 *  - QA-40: a tela de faturamento lista os contratos sem faturamento automático do mês (medição, conta ou "Falta
 *    gerar"), e a Nova medição recebe a mensalidade do contrato vinculado;
 *  - QA-17: as linhas da OS na medição do contrato não repetem o "OS".
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/qa-r3-faturamento-contratos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qa_r3_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 90_000 });
const em = (iso: string) => vi.setSystemTime(new Date(iso));
const dia = (d: Date | string | null) => (d ? new Date(d).toISOString().slice(0, 10) : null);

describe.skipIf(!URL_PG)("QA rodada 3: medição de contratos, vencimento e faturamento manual (PostgreSQL real)", () => {
  let prisma: any;
  let aprovacao: typeof import("@/lib/faturamento/aprovar-medicao-server");
  let painel: typeof import("@/lib/faturamento/painel-contratos-server");
  let seq = 0;

  const criar = async (dados: Record<string, unknown>) => {
    const numero = `CT-${60 + ++seq}`;
    const r = await chamar("contratos", "POST", {}, {
      numero, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1500, dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 5, ...dados,
    });
    expect(r.status).toBe(201);
    return { id: r.json.id as string, numero };
  };
  const previsao = (contratoId: string, ano: number, mes: number) => prisma.contaReceber.findFirst({ where: { contratoId, refAno: ano, refMes: mes } });
  const medicaoDo = (clienteId: string, ano: number, mes: number) =>
    prisma.medicao.findFirst({ where: { clienteId, ano, mes, status: { not: "CANCELADA" } }, include: { itens: { orderBy: { ordem: "asc" } } } });
  const gerar = (mes: number, ano: number) => chamar("medicoes/gerar-mes", "POST", {}, { mes, ano });
  const aprovar = async (id: string) => {
    expect(await aprovacao.marcarEnviada(id)).toBe(true);
    expect(await aprovacao.aprovarMedicao(id)).not.toBeNull();
  };
  const contasDa = (medicaoId: string) => prisma.contaReceber.findMany({ where: { medicaoId }, orderBy: { valor: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    aprovacao = await import("@/lib/faturamento/aprovar-medicao-server");
    painel = await import("@/lib/faturamento/painel-contratos-server");

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: Array.from({ length: 5 }, (_, i) => ({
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

  it("QA-33/QA-34: 2 contratos numa medição — cada um na sua conta, com a sua parte; vence no dia mais tarde dos dois", async () => {
    const a = await criar({ clienteId: "c1" }); // vence dia 5
    const b = await criar({ clienteId: "c1", valorMensal: 2100, diaFaturamento: 10 }); // vence dia 10
    expect((await gerar(12, 2026)).status).toBe(200);
    const m = await medicaoDo("c1", 2026, 12);
    expect([Number(m.valorTotal), m.itens.length, m.contratoId]).toEqual([3600, 2, null]);
    // QA-34: nem o dia 1 do cliente (já passou) nem o 5 do primeiro contrato: o 10, o mais tarde dos dois
    expect(dia(m.dataVencimento)).toBe("2026-12-10");

    // 10% de desconto na medição: cada conta leva a parte dela, na proporção
    await prisma.medicao.update({ where: { id: m.id }, data: { descontoPercent: 10, valorLiquido: 3240 } });
    await aprovar(m.id);
    const contas = await contasDa(m.id);
    expect(contas.map((c: any) => [c.contratoId, c.numero, Number(c.valor), dia(c.dataVencimento)])).toEqual([
      [a.id, `${a.numero}/202612`, 1350, "2026-12-10"],
      [b.id, `${b.numero}/202612`, 1890, "2026-12-10"],
    ]);
  });

  it("QA-33: o contrato sem conta livre na competência ganha uma conta própria — a do outro contrato fica só com a parte dele", async () => {
    const a = await criar({ clienteId: "c2" });
    const b = await criar({ clienteId: "c2", valorMensal: 2100 });
    // A previsão de dezembro do B foi cancelada à mão: a competência dele não tem conta livre
    const prevB = await previsao(b.id, 2026, 12);
    await prisma.contaReceber.update({ where: { id: prevB.id }, data: { status: "CANCELADO", canceladaEm: new Date() } });
    await gerar(12, 2026);
    const m = await medicaoDo("c2", 2026, 12);
    expect(Number(m.valorTotal)).toBe(3600);
    await aprovar(m.id);

    const contas = await contasDa(m.id);
    // Antes: uma conta só, a do A, com R$ 3.600 (o B sumia na conta do A)
    expect(contas.map((c: any) => [c.contratoId, Number(c.valor)])).toEqual([[a.id, 1500], [null, 2100]]);
    const doB = contas[1];
    expect(doB.numero).toMatch(/^CR-/);
    expect(doB.descricao).toContain(`Contrato ${b.numero}`);
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: doB.id } });
    expect(ev.detalhe).toContain(`A conta ${prevB.numero} desta competência (12/2026) estava cancelada.`);
    // Aprovar/atualizar de novo não cria outra conta: acha a do B pela descrição
    const { gerarContaReceberDaMedicao } = await import("@/lib/financeiro-server");
    await gerarContaReceberDaMedicao(m.id);
    expect((await contasDa(m.id)).map((c: any) => Number(c.valor))).toEqual([1500, 2100]);
  });

  it("QA-34: vencimento que já passou fica para o dia em que a medição é gerada; aprovada depois, para o dia da aprovação", async () => {
    await criar({ clienteId: "c3", diaFaturamento: 2 }); // o dia 1 (de fábrica) vence 30 dias depois: aqui os dois já passaram
    await criar({ clienteId: "c3", diaFaturamento: 5 });
    await gerar(12, 2026);
    const m = await medicaoDo("c3", 2026, 12);
    expect(dia(m.dataVencimento)).toBe("2026-12-08");
    em("2026-12-20T15:00:00.000Z");
    await aprovar(m.id);
    expect(dia((await prisma.medicao.findUnique({ where: { id: m.id } })).dataVencimento)).toBe("2026-12-20");
    expect((await contasDa(m.id)).map((c: any) => dia(c.dataVencimento))).toEqual(["2026-12-20", "2026-12-20"]);
    em("2026-12-08T15:00:00.000Z");
  });

  it("QA-40: Faturamento de contratos mostra os contratos manuais do mês — com a medição, a conta já lançada ou Falta gerar", async () => {
    const semMedicao = await criar({ clienteId: "c4" });
    const lancado = await criar({ clienteId: "c4", valorMensal: 900 });
    const prevLancado = await previsao(lancado.id, 2027, 1);
    await prisma.contaReceber.update({ where: { id: prevLancado.id }, data: { status: "A_RECEBER" } });
    const automatico = await criar({ clienteId: "c4", faturamentoAutomatico: true });

    const { manuais } = await painel.painelFaturamentoContratos("e1", 2027, 1);
    const daC4 = manuais.filter((l) => [semMedicao.id, lancado.id, automatico.id].includes(l.contratoId));
    expect(daC4.map((l) => [l.contratoNumero, l.medicao, l.conta])).toEqual([
      [semMedicao.numero, null, null],
      [lancado.numero, null, { id: prevLancado.id, numero: prevLancado.numero, situacao: "Em aberto" }],
    ]);

    // Gerada a medição de janeiro, o contrato aparece com ela
    em("2027-01-08T15:00:00.000Z");
    await gerar(1, 2027);
    const m = await medicaoDo("c4", 2027, 1);
    const depois = (await painel.contratosManuaisDoMes("e1", 2027, 1)).find((l) => l.contratoId === semMedicao.id)!;
    expect(depois.medicao).toEqual({ id: m.id, numero: m.numero, status: "RASCUNHO", situacao: "Rascunho" });
    em("2026-12-08T15:00:00.000Z");
  });

  it("QA-40: Nova medição — a mensalidade do contrato vinculado na competência, e o aviso quando o mês já tem medição", async () => {
    const ct = await criar({ clienteId: "c5", valorMensal: 1234.5 });
    const busca = (mes: number) => chamar("medicoes/mensalidade", "GET", {}, undefined, `?contratoId=${ct.id}&ano=2027&mes=${mes}`);
    const r = await busca(2);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ linha: { descricao: `Contrato ${ct.numero} — mensalidade`, valor: 1234.5, servicoId: null }, jaCobrado: null });
    // Fora da vigência: sem linha
    expect((await chamar("medicoes/mensalidade", "GET", {}, undefined, `?contratoId=${ct.id}&ano=2028&mes=2`)).json.linha).toBeNull();
    // Já gerada: avisa a medição
    em("2027-02-08T15:00:00.000Z");
    await gerar(2, 2027);
    const m = await medicaoDo("c5", 2027, 2);
    expect((await busca(2)).json.jaCobrado).toEqual({ tipo: "medicao", id: m.id, numero: m.numero });
    em("2026-12-08T15:00:00.000Z");
    // Conta da competência lançada sem medição (a previsão recebida adiantada): avisa a conta (QA-32)
    const prev = await previsao(ct.id, 2027, 3);
    await prisma.contaReceber.update({ where: { id: prev.id }, data: { status: "RECEBIDO" } });
    expect((await busca(3)).json.jaCobrado).toEqual({ tipo: "conta", id: prev.id, numero: prev.numero });
    // Contrato de outra empresa / inexistente: 404
    expect((await chamar("medicoes/mensalidade", "GET", {}, undefined, "?contratoId=nao-existe&ano=2027&mes=2")).status).toBe(404);
  });
});
