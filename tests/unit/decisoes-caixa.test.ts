/**
 * Decisões 05/12 (PR B, com dinheiro), regras puras:
 *  - D6 (F12) Fluxo de caixa em duas abas. Previsto: por vencimento (o de sempre, ajuda corrigida). Realizado: entradas e
 *    saídas pela DATA DO DINHEIRO (cada recebimento e pagamento, parcial também), no dia de Brasília; estorno e conta
 *    cancelada fora; os totais somam exatamente a lista. Aba na URL (`?aba=`).
 *  - D13 (F18) Custo de pessoal: fechar qualquer mês passado ou o atual; mês futuro recusado (a mesma regra na rota e
 *    na tela).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  abaFluxoCaixa, hrefFluxoCaixa, mesDoFluxo, montarRealizado, previstoDaConta, totaisDoRealizado,
  type PagamentoCaixa, type RecebidaAntigaCaixa, type RecebimentoCaixa,
} from "@/lib/financeiro/fluxo-caixa";
import { motivoNaoFecharMes, MSG_COMPETENCIA_INVALIDA, MSG_MES_FUTURO } from "@/lib/folha/fechamento";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const DEZEMBRO = { de: "2026-12-01", ate: "2026-12-31" };

const contaR = (id: string, valor: number, extra: Partial<RecebimentoCaixa["conta"]> = {}) =>
  ({ id, numero: `CR-${id}`, descricao: "Manutenção mensal", valor, status: "A_RECEBER", excluidaEm: null, nome: "Hospital Santa Clara", ...extra });
const receb = (id: string, valor: number, data: string, conta = contaR("1", 1000), extra: Partial<RecebimentoCaixa> = {}): RecebimentoCaixa =>
  ({ id, valor, data: new Date(data), estornadoEm: null, conta, ...extra });
const contaP = (id: string, valorTotal: number, status = "PAGO_PARCIAL") =>
  ({ id, numero: `CP-${id}`, descricao: "Gás refrigerante", valorTotal, status, nome: "Refrigeração Polar" });
const pag = (id: string, valor: number, data: string, conta = contaP("1", 500), extra: Partial<PagamentoCaixa> = {}): PagamentoCaixa =>
  ({ id, valor, dataPagamento: new Date(data), estornadoEm: null, conta, ...extra });
const antiga = (id: string, valor: number, dataRecebimento: string | null, extra: Partial<RecebidaAntigaCaixa> = {}): RecebidaAntigaCaixa =>
  ({ id, numero: `CR-A${id}`, descricao: "Instalação", valor, status: "RECEBIDO", valorRecebido: 0, dataRecebimento: dataRecebimento ? new Date(dataRecebimento) : null, excluidaEm: null, nome: "Mercado Bom Preço", ...extra });

describe("D6: a aba fica na URL", () => {
  it("só ?aba=realizado muda; o resto é o Previsto de sempre", () => {
    expect(abaFluxoCaixa("realizado")).toBe("realizado");
    for (const v of [undefined, "", "previsto", "REALIZADO", "qualquer", ["realizado"]]) expect(abaFluxoCaixa(v)).toBe("previsto");
  });
  it("o link de cada aba guarda o mês escolhido (mes=AAAA-MM, FIN-15); o Previsto fica sem aba", () => {
    expect(hrefFluxoCaixa("realizado", 12, 2026)).toBe("/financeiro/fluxo-caixa?aba=realizado&mes=2026-12");
    expect(hrefFluxoCaixa("previsto", 3, 2027)).toBe("/financeiro/fluxo-caixa?mes=2027-03");
  });
  it("FIN-15: o mês da tela vem do seletor (mes=AAAA-MM) ou dos links antigos (mes=N&ano=AAAA); fora da faixa, o atual", () => {
    const atual = { mes: 12, ano: 2026 };
    expect(mesDoFluxo({ mes: "2027-03" }, atual)).toEqual({ mes: 3, ano: 2027 });
    expect(mesDoFluxo({ mes: "3", ano: "2027" }, atual)).toEqual({ mes: 3, ano: 2027 });
    expect(mesDoFluxo({}, atual)).toEqual(atual);
    expect(mesDoFluxo({ mes: "13", ano: "2027" }, atual)).toEqual(atual);
    expect(mesDoFluxo({ mes: "2027-13" }, atual)).toEqual(atual);
    expect(mesDoFluxo({ mes: "5", ano: "1800" }, atual)).toEqual(atual);
  });
});

describe("D6: Previsto (regra do card \"Previsto no mês\", agora em lib/financeiro/fluxo-caixa)", () => {
  it("perda e saldo renegociado saem do previsto", () => {
    expect(previstoDaConta({ valor: 1000, status: "A_RECEBER" })).toBe(1000);
    expect(previstoDaConta({ valor: 1000, valorPerda: 600, status: "PERDA" })).toBe(400);
    expect(previstoDaConta({ valor: 1000, valorRecebido: 250, status: "RENEGOCIADO" })).toBe(250);
  });
  it("a página usa a regra da lib (sem cópia local) e a ajuda não fala mais em \"data em que o dinheiro se mexeu\"", () => {
    const src = ler("app/(dashboard)/financeiro/fluxo-caixa/page.tsx");
    expect(src).toMatch(/import \{[^}]*previstoDaConta[^}]*\} from "@\/lib\/financeiro\/fluxo-caixa"/);
    expect(src).not.toMatch(/const previstoDaConta =/);
    expect(src).not.toContain("dinheiro se mexeu");
    expect(src).toMatch(/const AJUDA = "Contas a receber do mês escolhido, pela data de vencimento\./);
    expect(src).toMatch(/const AJUDA_REALIZADO = "O dinheiro que entrou e saiu no mês escolhido, pela data de cada recebimento e de cada pagamento/);
    // a mesma permissão da tela nas duas abas (o teste vem antes de ler a aba)
    expect(src.indexOf('"financeiro", "fluxoCaixa"')).toBeLessThan(src.indexOf("abaFluxoCaixa(sp.aba)"));
  });
});

describe("D6: Realizado, pela data do dinheiro", () => {
  it("datas no fuso de Brasília: dia gravado vale o próprio dia; instante vale o dia em Brasília", () => {
    const r = montarRealizado({
      recebimentos: [
        receb("a", 100, "2026-12-01T00:00:00.000Z"), // dia civil 01/12: entra
        receb("b", 200, "2026-12-01T02:00:00.000Z"), // 30/11 às 23h em Brasília: fica em novembro
        receb("c", 300, "2027-01-01T02:00:00.000Z"), // 31/12 às 23h em Brasília: entra
        receb("d", 400, "2027-01-01T00:00:00.000Z"), // dia civil 01/01: fica em janeiro
      ],
      antigas: [], pagamentos: [
        pag("e", 50, "2026-12-31T00:00:00.000Z"), // dia civil 31/12: sai em dezembro
        pag("f", 70, "2026-12-01T01:00:00.000Z"), // 30/11 às 22h em Brasília: fica em novembro
      ],
    }, DEZEMBRO);
    expect(r.movimentos.map((m) => [m.id, m.dia])).toEqual([["r-a", "2026-12-01"], ["r-c", "2026-12-31"], ["p-e", "2026-12-31"]]);
    expect([r.entradas, r.saidas, r.saldo]).toEqual([400, 50, 350]);
  });

  it("pagamento e recebimento parcial entram pelo valor e pela data de cada um, marcados como parciais", () => {
    const conta = contaR("9", 1000);
    const cp = contaP("9", 800);
    const r = montarRealizado({
      recebimentos: [receb("1", 300, "2026-12-05T00:00:00.000Z", conta), receb("2", 700, "2026-12-20T00:00:00.000Z", conta), receb("3", 1000, "2026-12-21T00:00:00.000Z", contaR("10", 1000))],
      antigas: [], pagamentos: [pag("4", 200, "2026-12-06T00:00:00.000Z", cp), pag("5", 800, "2026-12-07T00:00:00.000Z", contaP("11", 800, "PAGO_TOTAL"))],
    }, DEZEMBRO);
    expect(r.movimentos.map((m) => [m.id, m.valor, m.parcial])).toEqual([
      ["r-1", 300, true], ["p-4", 200, true], ["p-5", 800, false], ["r-2", 700, true], ["r-3", 1000, false],
    ]);
    expect([r.entradas, r.saidas, r.saldo]).toEqual([2000, 1000, 1000]);
    // o link abre a conta (a receber na gaveta da lista; a pagar na ficha)
    expect(r.movimentos[0].href).toBe("/financeiro/contas-receber?conta=9");
    expect(r.movimentos[1].href).toBe("/financeiro/contas-pagar/9");
  });

  it("cancelado fora (conta a receber e a pagar), estorno fora, conta excluída fora", () => {
    const r = montarRealizado({
      recebimentos: [
        receb("ok", 100, "2026-12-10T00:00:00.000Z"),
        receb("cancelada", 999, "2026-12-10T00:00:00.000Z", contaR("c", 999, { status: "CANCELADO" })),
        receb("excluida", 888, "2026-12-10T00:00:00.000Z", contaR("x", 888, { excluidaEm: new Date("2026-12-11T12:00:00Z") })),
        receb("estornado", 777, "2026-12-10T00:00:00.000Z", contaR("e", 777), { estornadoEm: new Date("2026-12-12T12:00:00Z") }),
      ],
      antigas: [],
      pagamentos: [
        pag("ok", 40, "2026-12-10T00:00:00.000Z"),
        pag("cancelada", 666, "2026-12-10T00:00:00.000Z", contaP("c", 1000, "CANCELADO")),
        pag("estornado", 555, "2026-12-10T00:00:00.000Z", contaP("e", 1000), { estornadoEm: new Date("2026-12-12T12:00:00Z") }),
      ],
    }, DEZEMBRO);
    expect(r.movimentos.map((m) => m.id)).toEqual(["r-ok", "p-ok"]);
    expect([r.entradas, r.saidas, r.saldo]).toEqual([100, 40, 60]);
  });

  it("a recebida antiga (sem recebimento gravado) entra pelo valor e pela data de recebimento, como no painel", () => {
    const r = montarRealizado({
      recebimentos: [],
      antigas: [
        antiga("1", 450, "2026-12-03T00:00:00.000Z"),
        antiga("2", 999, "2026-12-03T00:00:00.000Z", { valorRecebido: 999 }), // já tem recebimentos: entram por eles
        antiga("3", 999, null), // sem data: não dá para pôr no caixa
        antiga("4", 999, "2026-11-30T00:00:00.000Z"), // outro mês
        antiga("5", 999, "2026-12-03T00:00:00.000Z", { status: "A_RECEBER" }),
      ],
      pagamentos: [],
    }, DEZEMBRO);
    expect(r.movimentos.map((m) => [m.id, m.valor, m.parcial])).toEqual([["a-1", 450, false]]);
  });

  it("os totais somam a lista, em centavos (sem erro de ponto flutuante); saldo negativo quando sai mais", () => {
    const r = montarRealizado({
      recebimentos: [receb("1", 0.1, "2026-12-02T00:00:00.000Z"), receb("2", 0.2, "2026-12-02T00:00:00.000Z")],
      antigas: [], pagamentos: [pag("3", 1.05, "2026-12-02T00:00:00.000Z")],
    }, DEZEMBRO);
    expect(r.entradas).toBe(0.3);
    expect(r.saldo).toBe(-0.75);
    expect(totaisDoRealizado(r.movimentos)).toEqual({ entradas: r.entradas, saidas: r.saidas, saldo: r.saldo });
    // sem período: tudo
    expect(montarRealizado({ recebimentos: [receb("1", 10, "2020-01-01T00:00:00.000Z")], antigas: [], pagamentos: [] }, null).entradas).toBe(10);
  });
});

describe("D13: fechar mês do custo de pessoal", () => {
  const ATUAL = "2026-12";
  it("mês atual e qualquer mês passado: pode", () => {
    for (const c of ["2026-12", "2026-11", "2026-01", "2025-06", "2000-01"]) expect(motivoNaoFecharMes(c, ATUAL), c).toBeNull();
  });
  it("mês futuro: recusado", () => {
    for (const c of ["2027-01", "2027-02", "2099-12"]) expect(motivoNaoFecharMes(c, ATUAL), c).toBe(MSG_MES_FUTURO);
  });
  it("competência inválida: recusada antes", () => {
    for (const c of ["12/2026", "2026-13", "2026-00", "1999-12", "abc"]) expect(motivoNaoFecharMes(c, ATUAL), c).toBe(MSG_COMPETENCIA_INVALIDA);
  });
  it("a tela usa a regra; a rota (intocada) faz a mesma conta com as mesmas frases", () => {
    expect(ler("components/folha/fechar-mes.tsx")).toContain("motivoNaoFecharMes(competencia, atual)");
    const rota = ler("app/api/folha/fechar-mes/route.ts");
    expect(rota).toContain(`refine(competenciaValida, "${MSG_COMPETENCIA_INVALIDA}")`);
    expect(rota).toContain(`if (parsed.data.competencia > competenciaDe(ano, mes)) return NextResponse.json({ erro: "${MSG_MES_FUTURO}" }`);
  });
});
