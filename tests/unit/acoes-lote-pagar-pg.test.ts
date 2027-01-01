/**
 * Ações em lote do Contas a Pagar, as do P7 (docs/contas-pagar/proposta.md, Parte 3) — a rota real com o Prisma real
 * num PostgreSQL real (schema descartável via `prisma db push`):
 *  - Definir como em aberto: o MESMO estorno da linha para cada pagamento que vale (riscado, com quem e o motivo; os
 *    juros saem do total); a cancelada e a sem pagamento ficam de fora; dá o mesmo que o "Estornar pagamento" da linha;
 *  - Marcar / Desmarcar como agendado: grava quando e quem; não mexe em saldo nem status; paga, cancelada e já agendada
 *    ficam de fora; o filtro "Situação do agendamento" acha as agendadas em aberto;
 *  - Alterar vencimento e/ou previsão: o vencimento (o status acompanha), a previsão (só ela) e os dois, por data e ±dias;
 *  - Alterar valor: só em aberto e sem pagamento; o saldo acompanha; o rateio vai para o valor novo, na proporção; na
 *    conta que se repete, a regra não muda;
 *  - Alterar conta: a conta de pagamento (o banco do fornecedor fica); paga fica de fora; conta de outra empresa = 400;
 *  - conta de outra empresa = ignorada; sem Fluxo de caixa = 403; "os dois" e o agendado não entram no receber.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/acoes-lote-pagar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MOTIVO_EM_ABERTO_LOTE } from "@/lib/financeiro/acoes-lote";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lote_pagar_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => ({ ok: true })) }));

const logar = (permissoes: Permissoes = permissoesTotais(), id = "u1", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function lote(corpo: unknown, lista: "receber" | "pagar" = "pagar") {
  const mod = await import(`@/app/api/contas-${lista}/lote/route`);
  const res = await mod.POST(new NextRequest(`http://localhost/api/contas-${lista}/lote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json() };
}
async function estornoDaLinha(id: string, corpo: unknown) {
  const mod = await import("@/app/api/contas-pagar/[id]/pagamentos/estornar/route");
  const res = await mod.POST(new NextRequest(`http://localhost/api/contas-pagar/${id}/pagamentos/estornar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
}
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const chave = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const brl = (s: string) => s.replace(/R\$\s?/g, "R$ ");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Ações em lote do pagar, P7 (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const cp = (dados: Record<string, unknown> = {}) => {
    const valor = Number(dados.valorTotal ?? 1000);
    return prisma.contaPagar.create({ data: {
      id: `cp${++n}`, empresaId: "e1", numero: `CP-${n}`, fornecedor: "Refrigeração Polar", descricao: "Peças", valorTotal: valor, saldoRestante: valor,
      status: "PENDENTE", dataVencimento: dia("2027-01-20"), contaBancariaId: "cb1", banco: "Banco do fornecedor", ...dados,
    } });
  };
  const pagar = (contaPagarId: string, valor: number, dados: Record<string, unknown> = {}) =>
    prisma.pagamentoContaPagar.create({ data: { contaPagarId, valor, dataPagamento: dia("2026-12-01"), contaBancariaId: "cb1", ...dados } });
  const conta = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: { orderBy: { criadoEm: "asc" } }, rateios: { orderBy: { ordem: "asc" } } } });
  const recalcular = async (id: string) => (await import("@/lib/financeiro-server")).recalcularContaPagar(id);

  beforeAll(async () => {
    // As contas vencem em 20/01/2027: "hoje" é antes disso em qualquer dia em que a suíte rode
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T15:00:00Z") });
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      import("@/app/api/contas-receber/lote/route"), import("@/app/api/contas-pagar/lote/route"),
      import("@/app/api/contas-pagar/[id]/pagamentos/estornar/route"),
    ]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cb1", empresaId: "e1", nome: "Inter PJ", banco: "Banco Inter (077)" },
      { id: "cb2", empresaId: "e1", nome: "Caixa da loja" },
      { id: "cbX", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "pecas", empresaId: "e1", nome: "Peças", tipo: "DESPESA" },
      { id: "frete", empresaId: "e1", nome: "Frete", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Obras" } });
    await prisma.contaPagarRecorrencia.create({ data: {
      id: "rec1", empresaId: "e1", favorecidoNome: "Imobiliária Exemplo", descricao: "Aluguel", valor: 1000, diaVencimento: 20, inicioAno: 2026, inicioMes: 11,
    } });
    logar();
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("Definir como pago com juros por conta: somam ao pagamento e ao total, como na linha; o estorno tira; receber e outras ações recusam", async () => {
    const atrasada = await cp({ valorTotal: 1000, dataVencimento: dia("2026-11-10") }), noPrazo = await cp({ valorTotal: 200 });
    const parcial = await cp({ valorTotal: 500 });
    await pagar(parcial.id, 100); await recalcular(parcial.id);
    const alheia = await cp({ empresaId: "e2" });
    const ids = [atrasada.id, noPrazo.id, parcial.id];
    const r = await lote({ acao: "baixar", ids: [...ids, alheia.id], data: "2026-11-11", encargos: { [atrasada.id]: 20.33, [parcial.id]: 0, [alheia.id]: 9 } });
    expect(r.status).toBe(200);
    expect(r.json.total).toBe(1620.33);
    expect(brl(r.json.feitas[0].detalhe)).toBe("R$ 1.020,33 em 11/11/2026, com R$ 20,33 de juros ou multa");
    const paga = await conta(atrasada.id);
    expect([paga.status, Number(paga.valorTotal), Number(paga.valorPago), Number(paga.saldoRestante)]).toEqual(["PAGO_TOTAL", 1020.33, 1020.33, 0]);
    expect([Number(paga.pagamentos[0].valor), Number(paga.pagamentos[0].jurosMulta)]).toEqual([1020.33, 20.33]);
    expect(Number((await conta(noPrazo.id)).valorTotal)).toBe(200);
    expect((await conta(parcial.id)).pagamentos.at(-1)).toMatchObject({ jurosMulta: null });
    expect((await conta(alheia.id)).pagamentos).toEqual([]);
    // Desfeito: o total volta ao que era
    expect((await lote({ acao: "emAberto", ids: [atrasada.id] })).status).toBe(200);
    const volta = await conta(atrasada.id);
    expect([Number(volta.valorTotal), Number(volta.saldoRestante)]).toEqual([1000, 1000]);
    expect((await lote({ acao: "agendar", ids: [atrasada.id], encargos: { [atrasada.id]: 1 } })).status).toBe(400);
    expect((await lote({ acao: "baixar", ids: [atrasada.id], data: "2026-11-11", encargos: { [atrasada.id]: -1 } })).status).toBe(400);
    expect((await lote({ acao: "baixar", ids: ["x"], data: "2026-11-11", encargos: { x: 1 } }, "receber")).status).toBe(400);
  });

  it("Definir como em aberto: estorna cada pagamento que vale, como a linha (riscado, quem, motivo; juros saem do total)", async () => {
    const duas = await cp({ valorTotal: 1000 });
    await pagar(duas.id, 300); await pagar(duas.id, 200, { dataPagamento: dia("2026-12-05") });
    // Pagou acima do saldo: 1.050 com R$ 50 de juros somados ao total
    const comJuros = await cp({ valorTotal: 1050 });
    await pagar(comJuros.id, 1050, { jurosMulta: 50 });
    const jaEstornado = await cp();
    await pagar(jaEstornado.id, 100, { estornadoEm: new Date(), motivoEstorno: "antes" });
    const cancelada = await cp({ status: "CANCELADO" });
    for (const c of [duas, comJuros, jaEstornado]) await recalcular(c.id);

    const r = await lote({ acao: "emAberto", ids: [duas.id, comJuros.id, jaEstornado.id, cancelada.id, "cpX"], motivo: "Lançado na conta errada" });
    expect(r.status).toBe(200);
    expect(r.json.feitas.map((f: any) => [f.numero, brl(f.detalhe)])).toEqual([
      [duas.numero, "Estorno de R$ 500,00: volta a faltar"], [comJuros.numero, "Estorno de R$ 1.050,00: volta a faltar"],
    ]);
    expect(r.json.total).toBe(1550);
    expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual([
      "Já está em aberto: não tem pagamento.", "Conta cancelada.", "Conta não encontrada. Atualize a página.",
    ]);
    const d = await conta(duas.id);
    expect([d.status, Number(d.valorPago), Number(d.saldoRestante)]).toEqual(["PENDENTE", 0, 1000]);
    expect(d.pagamentos.map((p: any) => [!!p.estornadoEm, p.motivoEstorno, p.estornadoPorId])).toEqual([
      [true, "Lançado na conta errada", "u1"], [true, "Lançado na conta errada", "u1"],
    ]);
    const j = await conta(comJuros.id);
    expect([j.status, Number(j.valorTotal), Number(j.saldoRestante)]).toEqual(["PENDENTE", 1000, 1000]);

    // A linha faz o mesmo: o mesmo resultado numa conta igual
    const igual = await cp({ valorTotal: 1050 });
    const pg = await pagar(igual.id, 1050, { jurosMulta: 50 });
    await recalcular(igual.id);
    expect((await estornoDaLinha(igual.id, { pagamentoId: pg.id, motivo: "Lançado na conta errada" })).status).toBe(200);
    const l = await conta(igual.id);
    expect([l.status, Number(l.valorTotal), Number(l.saldoRestante), l.pagamentos[0].estornadoPorId]).toEqual(["PENDENTE", 1000, 1000, "u1"]);

    // Sem motivo, como no Conta Azul: o estorno fica registrado com o motivo do lote
    const semMotivo = await cp(); await pagar(semMotivo.id, 1000); await recalcular(semMotivo.id);
    expect((await lote({ acao: "emAberto", ids: [semMotivo.id] })).json.resumo.feitas).toBe(1);
    const s = await conta(semMotivo.id);
    expect([s.status, s.pagamentos[0].motivoEstorno]).toEqual(["PENDENTE", MOTIVO_EM_ABERTO_LOTE]);
  });

  it("Marcar e Desmarcar como agendado: quando e quem; saldo e status ficam; o filtro acha as agendadas em aberto", async () => {
    const aberta = await cp();
    const vencida = await cp({ status: "VENCIDO", dataVencimento: dia("2026-11-01") });
    const paga = await cp({ status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 });
    const cancelada = await cp({ status: "CANCELADO" });
    const antes = new Date();
    const r = await lote({ acao: "agendar", ids: [aberta.id, vencida.id, paga.id, cancelada.id] });
    expect(r.json.feitas.map((f: any) => f.detalhe)).toEqual(["Agendada", "Agendada"]);
    expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Esta conta já foi paga. Atualize a página.", "Conta cancelada."]);
    const a = await conta(aberta.id);
    expect(a.agendadoPorId).toBe("u1");
    expect(a.agendadoEm.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1000);
    expect([a.status, Number(a.saldoRestante)]).toEqual(["PENDENTE", 1000]);
    expect((await conta(vencida.id)).status).toBe("VENCIDO");
    // De novo: já agendada fica de fora
    expect((await lote({ acao: "agendar", ids: [aberta.id] })).json.ignoradas[0].motivo).toBe("Já está agendada.");

    // O filtro da lista: agendadas em aberto (a paga que foi agendada não conta)
    await prisma.contaPagar.update({ where: { id: paga.id }, data: { agendadoEm: new Date() } });
    const { whereContasPagar } = await import("@/lib/listas/filtros");
    const ids = async (sp: Record<string, string>) => (await prisma.contaPagar.findMany({ where: { AND: [whereContasPagar("e1", sp), { id: { in: [aberta.id, vencida.id, paga.id] } }] }, orderBy: { numero: "asc" } })).map((c: any) => c.id);
    expect(await ids({ agendado: "SIM" })).toEqual([aberta.id, vencida.id].sort());
    expect(await ids({ agendado: "NAO" })).toEqual([paga.id]);

    const d = await lote({ acao: "desagendar", ids: [aberta.id, cancelada.id] });
    expect(d.json.feitas.map((f: any) => f.detalhe)).toEqual(["Desmarcada"]);
    expect(d.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Não está agendada."]);
    const de = await conta(aberta.id);
    expect([de.agendadoEm, de.agendadoPorId, de.status]).toEqual([null, null, "PENDENTE"]);

    // O agendado é só do pagar
    expect((await lote({ acao: "agendar", ids: ["x"] }, "receber")).status).toBe(400);
  });

  it("Alterar vencimento e/ou previsão: o vencimento (o status acompanha), a previsão (só ela) e os dois", async () => {
    const vencida = await cp({ status: "VENCIDO", dataVencimento: dia("2026-11-01") });
    const comPrev = await cp({ previsaoPagamento: dia("2027-01-25") });
    const semPrev = await cp();
    const paga = await cp({ status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 });

    const v = await lote({ acao: "vencimento", ids: [vencida.id, paga.id], vencimento: { modo: "data", data: "2027-02-10" } });
    expect(v.json.feitas.map((f: any) => f.detalhe)).toEqual(["Vencimento: 01/11/2026 → 10/02/2027"]);
    expect(v.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Conta paga."]);
    const ve = await conta(vencida.id);
    expect([chave(ve.dataVencimento), ve.status]).toEqual(["2027-02-10", "PENDENTE"]);

    // Só a previsão: o vencimento e o status ficam; por dias, a sem previsão fica de fora
    const p = await lote({ acao: "vencimento", ids: [comPrev.id, semPrev.id], vencimento: { modo: "dias", dias: 5, campo: "previsao" } });
    expect(p.json.feitas.map((f: any) => f.detalhe)).toEqual(["Previsão de pagamento: 25/01/2027 → 30/01/2027"]);
    expect(p.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Sem previsão: escolha uma data única."]);
    expect(chave((await conta(comPrev.id)).dataVencimento)).toBe("2027-01-20");

    // Os dois, por dias: cada data da própria conta; a previsão vazia fica vazia
    const a = await lote({ acao: "vencimento", ids: [comPrev.id, semPrev.id], vencimento: { modo: "dias", dias: 10, campo: "ambos" } });
    expect(a.json.feitas.map((f: any) => f.detalhe)).toEqual([
      "Vencimento: 20/01/2027 → 30/01/2027 · Previsão de pagamento: 30/01/2027 → 09/02/2027", "Vencimento: 20/01/2027 → 30/01/2027",
    ]);
    expect([chave((await conta(semPrev.id)).dataVencimento), (await conta(semPrev.id)).previsaoPagamento]).toEqual(["2027-01-30", null]);
    // Os dois, por data: as duas datas iguais
    await lote({ acao: "vencimento", ids: [semPrev.id], vencimento: { modo: "data", data: "2027-03-05", campo: "ambos" } });
    const s = await conta(semPrev.id);
    expect([chave(s.dataVencimento), chave(s.previsaoPagamento)]).toEqual(["2027-03-05", "2027-03-05"]);
    // Vencimento original (decisão 1, 12/12): o de antes da PRIMEIRA troca; as trocas seguintes não mexem nele; só a
    // previsão não conta como troca
    expect(chave(ve.vencimentoOriginal)).toBe("2026-11-01");
    expect(chave(s.vencimentoOriginal)).toBe("2027-01-20");
    expect((await conta(paga.id)).vencimentoOriginal).toBeNull();
    // "Os dois" é só do pagar
    expect((await lote({ acao: "vencimento", ids: ["x"], vencimento: { modo: "data", data: "2027-03-05", campo: "ambos" } }, "receber")).status).toBe(400);
  });

  it("Alterar valor: só em aberto e sem pagamento; saldo acompanha; rateio na proporção; a regra da repetição não muda", async () => {
    const aberta = await cp({ valorTotal: 800 });
    const parcial = await cp();
    await pagar(parcial.id, 100); await recalcular(parcial.id);
    const paga = await cp({ status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 });
    const doAluguel = await cp({ recorrenciaId: "rec1", refAno: 2026, refMes: 12, recorrenciaNumero: 2 });
    const comRateio = await cp({ categoriaId: "pecas" });
    const { gravarRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
    await gravarRateioPagar(prisma, { empresaId: "e1", contaId: comRateio.id, linhas: [
      { categoriaId: "pecas", valor: 600, percentual: 60, centros: [{ centroCustoId: "cc1", valor: 600, percentual: 100 }] },
      { categoriaId: "frete", valor: 400, percentual: 40, centros: [] },
    ] as any });

    const r = await lote({ acao: "valor", ids: [aberta.id, parcial.id, paga.id, doAluguel.id, comRateio.id], valor: 1500 });
    expect(r.json.feitas.map((f: any) => brl(f.detalhe))).toEqual([
      "Valor: R$ 800,00 → R$ 1.500,00", "Valor: R$ 1.000,00 → R$ 1.500,00", "Valor: R$ 1.000,00 → R$ 1.500,00",
    ]);
    expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Já tem pagamento lançado.", "Conta já paga não muda: lance um estorno ou um ajuste."]);
    const a = await conta(aberta.id);
    expect([Number(a.valorTotal), Number(a.saldoRestante), a.status]).toEqual([1500, 1500, "PENDENTE"]);
    expect(Number((await prisma.contaPagarRecorrencia.findUnique({ where: { id: "rec1" } })).valor)).toBe(1000);
    expect((await conta(comRateio.id)).rateios.map((l: any) => [l.categoriaId, Number(l.valor)])).toEqual([["pecas", 900], ["frete", 600]]);
    // Já com este valor: fica de fora
    expect((await lote({ acao: "valor", ids: [aberta.id], valor: 1500 })).json.ignoradas[0].motivo).toBe("Já tem este valor.");
    expect((await lote({ acao: "valor", ids: [aberta.id], valor: 0 })).status).toBe(400);
  });

  it("Alterar conta: a conta de pagamento (o banco do fornecedor fica); paga fica de fora; conta de outra empresa = 400", async () => {
    const aberta = await cp();
    const naCb2 = await cp({ contaBancariaId: "cb2" });
    const paga = await cp({ status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 });
    const r = await lote({ acao: "conta", ids: [aberta.id, naCb2.id, paga.id], contaBancariaId: "cb2" });
    expect(r.json.feitas.map((f: any) => f.detalhe)).toEqual(["Conta: Caixa da loja"]);
    expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Já está nesta conta.", "Conta já paga não muda: lance um estorno ou um ajuste."]);
    const a = await conta(aberta.id);
    expect([a.contaBancariaId, a.banco]).toEqual(["cb2", "Banco do fornecedor"]);
    expect((await lote({ acao: "conta", ids: [aberta.id], contaBancariaId: "cbX" })).status).toBe(400);
    expect((await lote({ acao: "conta", ids: [aberta.id] })).json.erro).toBe("Escolha a conta de pagamento.");
  });

  it("sem Financeiro › Fluxo de caixa: 403, nada muda", async () => {
    const aberta = await cp();
    const sem = permissoesTotais(); sem.financeiro.fluxoCaixa = false;
    logar(sem);
    expect((await lote({ acao: "agendar", ids: [aberta.id] })).status).toBe(403);
    logar();
    expect((await conta(aberta.id)).agendadoEm).toBeNull();
  });
});
