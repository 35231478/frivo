/**
 * Fluxo e extrato, F1 (docs/fluxo-extrato/proposta.md, Parte 1): saldo de verdade, uma regra só.
 *  - os movimentos realizados (recebimento, recebida antiga, pagamento) saem de uma lista só, a mesma do Realizado;
 *  - saldo da conta no dia = saldo inicial (quando a data dele já chegou) + o que entrou e saiu da conta desde a data
 *    até o dia; sem data, desde o primeiro movimento;
 *  - movimento sem conta (todo pagamento até o P0 do pagar, e a recebida antiga) vai para "(Em branco)", contado desde
 *    a data de saldo inicial mais antiga da empresa (pergunta 2: regra num lugar só);
 *  - conta cancelada ou excluída e estorno ficam fora, como no Realizado (antes o saldo contava, o Realizado não);
 *  - a tela de contas deixa de avisar que os pagamentos não saem e mostra o "(Em branco)" e o total.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  inicioDoEmBranco, movimentosRealizados, saldosNoDia, somaSaldos,
  type ContaParaSaldo, type PagamentoCaixa, type RecebidaAntigaCaixa, type RecebimentoCaixa,
} from "@/lib/financeiro/movimentos";
import { totaisDosMovimentos } from "@/lib/financeiro/movimentos";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

const contaR = (id: string, valor: number, extra: Partial<RecebimentoCaixa["conta"]> = {}) =>
  ({ id, numero: `CR-${id}`, descricao: "Manutenção mensal", valor, status: "A_RECEBER", excluidaEm: null, nome: "Hospital Santa Clara", ...extra });
const receb = (id: string, valor: number, data: string, banco: string | null, extra: Partial<RecebimentoCaixa> = {}): RecebimentoCaixa =>
  ({ id, valor, data: new Date(`${data}T00:00:00Z`), estornadoEm: null, contaBancariaId: banco, conta: contaR(id, valor), ...extra });
const contaP = (id: string, valorTotal: number, status = "PAGO_TOTAL") =>
  ({ id, numero: `CP-${id}`, descricao: "Gás refrigerante", valorTotal, status, nome: "Refrigeração Polar" });
const pag = (id: string, valor: number, data: string, extra: Partial<PagamentoCaixa> = {}): PagamentoCaixa =>
  ({ id, valor, dataPagamento: new Date(`${data}T00:00:00Z`), estornadoEm: null, conta: contaP(id, valor), ...extra });
const antiga = (id: string, valor: number, data: string): RecebidaAntigaCaixa =>
  ({ id, numero: `CR-A${id}`, descricao: "Instalação", valor, status: "RECEBIDO", valorRecebido: 0, dataRecebimento: new Date(`${data}T00:00:00Z`), excluidaEm: null, nome: "Mercado Bom Preço" });
const conta = (id: string, saldoInicial: number | null, em: string | null): ContaParaSaldo =>
  ({ id, saldoInicial, saldoInicialEm: em ? new Date(`${em}T00:00:00Z`) : null });

describe("F1: os movimentos realizados, uma lista só", () => {
  it("cada movimento sabe a conta: o recebimento a dele; a recebida antiga e o pagamento sem conta ficam em branco", () => {
    const ms = movimentosRealizados({
      recebimentos: [receb("1", 100, "2026-12-02", "inter")],
      antigas: [antiga("2", 50, "2026-12-01")],
      pagamentos: [pag("3", 30, "2026-12-02")],
    });
    expect(ms.map((m) => [m.id, m.origem, m.tipo, m.dia, m.valor, m.contaBancariaId])).toEqual([
      ["a-2", "RECEBIDA_ANTIGA", "ENTRADA", "2026-12-01", 50, null],
      ["r-1", "RECEBIMENTO", "ENTRADA", "2026-12-02", 100, "inter"],
      ["p-3", "PAGAMENTO", "SAIDA", "2026-12-02", 30, null],
    ]);
  });

  it("o pagamento com conta (quando o P0 gravar) já cai na conta: a regra não muda", () => {
    const ms = movimentosRealizados({ recebimentos: [], antigas: [], pagamentos: [pag("1", 30, "2026-12-02", { contaBancariaId: "itau" })] });
    expect(ms[0].contaBancariaId).toBe("itau");
  });

  it("os totais somam a mesma lista (o fluxo diário, F4, soma por dia o extrato que sai dela)", () => {
    const fontes = { recebimentos: [receb("1", 100, "2026-12-02", "inter")], antigas: [], pagamentos: [pag("3", 30, "2026-12-02")] };
    expect(totaisDosMovimentos(movimentosRealizados(fontes))).toEqual({ entradas: 100, saidas: 30, saldo: 70 });
  });
});

describe("F1: o saldo da conta", () => {
  const contas = [conta("inter", 1000, "2026-11-30"), conta("itau", 500, null)];

  it("saldo inicial na data + o que entrou e saiu desde a data até o dia; antes da data fica fora", () => {
    const ms = movimentosRealizados({
      recebimentos: [
        receb("antes", 999, "2026-11-29", "inter"), // antes do saldo inicial: já está nele
        receb("nodia", 100, "2026-11-30", "inter"), // no dia do saldo inicial: entra (como sempre foi)
        receb("depois", 200, "2026-12-05", "inter"),
        receb("futuro", 777, "2026-12-20", "inter"), // depois do dia pedido
        receb("itau", 50, "2020-01-01", "itau"), // conta sem data: desde o primeiro movimento
      ],
      antigas: [], pagamentos: [pag("p", 30, "2026-12-05", { contaBancariaId: "inter" })],
    });
    const s = saldosNoDia(contas, ms, "2026-12-10");
    expect(s.porConta.get("inter")).toBe(1270);
    expect(s.porConta.get("itau")).toBe(550);
  });

  it("antes da data do saldo inicial, ele ainda não conta", () => {
    expect(saldosNoDia([conta("inter", 1000, "2026-12-31")], [], "2026-12-10").porConta.get("inter")).toBe(0);
  });

  it("conta cancelada ou excluída e recebimento estornado ficam fora (antes o saldo contava e o Realizado não)", () => {
    const ms = movimentosRealizados({
      recebimentos: [
        receb("ok", 100, "2026-12-02", "inter"),
        { ...receb("cancelada", 900, "2026-12-02", "inter"), conta: contaR("c", 900, { status: "CANCELADO" }) },
        { ...receb("excluida", 800, "2026-12-02", "inter"), conta: contaR("x", 800, { excluidaEm: new Date("2026-12-03T12:00:00Z") }) },
        receb("estornado", 700, "2026-12-02", "inter", { estornadoEm: new Date("2026-12-03T12:00:00Z") }),
      ],
      antigas: [],
      pagamentos: [
        pag("cancelado", 600, "2026-12-02", { contaBancariaId: "inter", conta: contaP("c", 600, "CANCELADO") }),
        pag("estornado", 500, "2026-12-02", { contaBancariaId: "inter", estornadoEm: new Date("2026-12-03T12:00:00Z") }),
      ],
    });
    expect(saldosNoDia([conta("inter", 0, "2026-12-01")], ms, "2026-12-10").porConta.get("inter")).toBe(100);
  });

  it("movimento de conta que não está na lista fica fora (só as contas da empresa)", () => {
    const ms = movimentosRealizados({ recebimentos: [receb("1", 100, "2026-12-02", "de-outra-empresa")], antigas: [], pagamentos: [] });
    const s = saldosNoDia([conta("inter", 10, "2026-12-01")], ms, "2026-12-10");
    expect([s.porConta.get("inter"), s.porConta.has("de-outra-empresa"), s.emBranco]).toEqual([10, false, 0]);
  });

  it("em centavos: a soma bate sem erro de ponto flutuante", () => {
    const ms = movimentosRealizados({ recebimentos: [receb("1", 0.1, "2026-12-02", "inter"), receb("2", 0.2, "2026-12-02", "inter")], antigas: [], pagamentos: [] });
    expect(saldosNoDia([conta("inter", 0.05, "2026-12-01")], ms, "2026-12-10").porConta.get("inter")).toBe(0.35);
    expect(somaSaldos([0.1, 0.2, -0.05])).toBe(0.25);
  });
});

describe("F1: o \"(Em branco)\"", () => {
  it("começa na data de saldo inicial mais antiga da empresa; sem nenhuma data, desde o primeiro movimento", () => {
    expect(inicioDoEmBranco([conta("a", 1, "2026-11-30"), conta("b", 1, "2025-03-01"), conta("c", null, null)])).toBe("2025-03-01");
    expect(inicioDoEmBranco([conta("c", null, null)])).toBeNull();
    expect(inicioDoEmBranco([])).toBeNull();
  });

  it("soma os pagamentos e as recebidas antigas sem conta, desde o início, até o dia", () => {
    const ms = movimentosRealizados({
      recebimentos: [receb("sem-conta", 40, "2026-12-03", null)],
      antigas: [antiga("velha", 999, "2026-01-10"), antiga("a", 300, "2026-12-01")],
      pagamentos: [pag("1", 120, "2026-12-04"), pag("futuro", 5000, "2026-12-20")],
    });
    const s = saldosNoDia([conta("inter", 1000, "2026-11-30")], ms, "2026-12-10");
    expect([s.emBranco, s.inicioEmBranco, s.porConta.get("inter")]).toEqual([220, "2026-11-30", 1000]);
    // sem data de saldo inicial: tudo
    expect(saldosNoDia([conta("inter", 0, null)], ms, "2026-12-10").emBranco).toBe(1219);
  });
});

describe("F1: onde a regra é usada", () => {
  it("contas bancárias e o fluxo de caixa buscam pelo mesmo servidor de movimentos; não sobra cálculo próprio", () => {
    const contas = ler("lib/financeiro/contas-bancarias-server.ts");
    expect(contas).toMatch(/saldosDaEmpresa\(empresaId\)/);
    expect(contas).not.toMatch(/recebidoPorConta|_sum: \{ valor: true, jurosMulta: true/);
    expect(ler("lib/financeiro/fluxo-caixa-server.ts")).toMatch(/await extratoDaEmpresa\(empresaId, \{ mes, contas: contasParam \|\| undefined \}, agora, db, \{ comPedidosDeCompra: true, marcasDepois: true \}\)/);
    // Parte 6: a lista virou Contas financeiras, com a mesma função de saldo
    expect(ler("lib/financeiro/contas-financeiras-server.ts")).toMatch(/saldosDaEmpresa\(empresaId, agora\)/);
  });

  it("com o P0 do pagar, o pagamento leva a conta gravada nele", () => {
    const srv = ler("lib/financeiro/movimentos-server.ts");
    expect(srv).not.toMatch(/contaDoPagamento/);
    // As colunas do pagamento vêm da leitura direta (velocidade, 24/12; a igualdade com o Prisma: leitura-direta-pg)
    expect(srv).toMatch(/then\(\(ids\) => lerPagamentos\(empresaId, ids, db\)\)/);
    expect(ler("lib/financeiro/leitura-direta.ts")).toMatch(/pagEstorno: "p\.estornado_em", pagConta: "p\.conta_bancaria_id"/);
    expect(srv).toMatch(/contaBancariaId: p\.contaBancariaId,/);
  });

  it("a tela não avisa mais que os pagamentos não saem; mostra os lançamentos sem conta enquanto houver e o saldo de todas as contas", () => {
    const tela = ler("components/financeiro/contas-financeiras-view.tsx");
    expect(tela).not.toMatch(/ainda não saem do saldo/);
    expect(tela).toMatch(/\{emBranco !== 0 && \(/);
    // O "(Em branco)" do Conta Azul, com nome que se entende e a ⓘ do que ele junta
    expect(tela).toMatch(/export const ROTULO_SEM_CONTA = "Lançamentos sem conta";/);
    expect(tela).toMatch(/<dt className="inline-flex items-center gap-1 text-ink-muted">\{ROTULO_SEM_CONTA\}<Dica texto=\{DICA_SEM_CONTA\}/);
    expect(tela).toMatch(/formatarMoeda\(emBranco\)/);
    expect(tela).toMatch(/Saldo de todas as contas<\/dt>\s*<dd className=\{cn\("tabular-nums whitespace-nowrap font-semibold", saldoCls\(total\)\)\}>\{formatarMoeda\(total\)\}/);
    expect(ler("components/cadastros/editores/editor-conta-financeira.tsx")).not.toMatch(/mais o que entrou/);
  });
});
