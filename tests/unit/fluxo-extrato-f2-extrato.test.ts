/**
 * Fluxo e extrato, F2 (docs/fluxo-extrato/proposta.md, Parte 2): o Extrato de movimentações.
 *  - uma linha por movimento: recebimento e pagamento realizados (a lista do F1) e o que falta das contas em aberto;
 *    a conta paga em parte aparece duas vezes (o pagamento e o saldo);
 *  - o saldo corre a partir do saldo do dia anterior ao período (a regra do F1) e o saldo final bate com saldosNoDia;
 *  - em aberto que não venceu soma no saldo; a vencida aparece na data dela com o selo Vencido e fica fora do saldo,
 *    como no Conta Azul (pergunta 1, conferida no print de 10/12);
 *  - as colunas são as 14 do Conta Azul (5 marcadas); a situação em aberto é "Em aberto";
 *  - "(Em branco)" é uma conta do seletor (pergunta 2); os totais deixam o saldo inicial fora;
 *  - os filtros da lista só escondem linhas: o saldo de cada uma é o da conta;
 *  - a tela, o Exportar e o Imprimir passam pela mesma função do servidor, com a permissão do Fluxo de caixa.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { movimentosRealizados, saldosNoDia, somaSaldos, type PagamentoCaixa, type RecebimentoCaixa } from "@/lib/financeiro/movimentos";
import {
  CONTA_EM_BRANCO, contasEscolhidas, entraNoSaldo, linhaPassa, linhasEmAberto, montarExtrato, ORIGENS_EXTRATO, PARAMS_FAIXA_EXTRATO,
  PARAMS_LANCAMENTO_EXTRATO, ROTULO_ORIGEM_EXTRATO, totaisDoFiltro,
  type ContaDoExtrato, type DadosDoLancamento, type PagarEmAberto, type ReceberEmAberto,
} from "@/lib/financeiro/extrato";
import { filtrosDaTela } from "@/lib/financeiro/extrato-server";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const d = (dia: string) => new Date(`${dia}T00:00:00Z`);

const receb = (id: string, valor: number, dia: string, banco: string | null, extra: Partial<RecebimentoCaixa["conta"]> = {}): RecebimentoCaixa => ({
  id, valor, data: d(dia), estornadoEm: null, contaBancariaId: banco,
  conta: { id: `c${id}`, numero: `CR-${id}`, descricao: "Manutenção mensal", valor, status: "A_RECEBER", excluidaEm: null, nome: "Hospital Santa Clara", ...extra },
});
const pag = (id: string, valor: number, dia: string, extra: Partial<PagamentoCaixa["conta"]> = {}): PagamentoCaixa => ({
  id, valor, dataPagamento: d(dia), estornadoEm: null,
  conta: { id: `p${id}`, numero: `CP-${id}`, descricao: "Gás refrigerante", valorTotal: valor, status: "PAGO_TOTAL", nome: "Refrigeração Polar", ...extra },
});
const aReceber = (id: string, valor: number, venc: string, banco: string | null, extra: Partial<ReceberEmAberto> = {}): ReceberEmAberto => ({
  id, numero: `CR-${id}`, descricao: "Contrato PMOC", nome: "Mercado Bom Preço", valor, valorRecebido: 0, status: "A_RECEBER",
  dataVencimento: d(venc), excluidaEm: null, contaBancariaId: banco, ...extra,
});
const aPagar = (id: string, valorTotal: number, saldo: number, venc: string, extra: Partial<PagarEmAberto> = {}): PagarEmAberto => ({
  id, numero: `CP-${id}`, descricao: "Aluguel do galpão", nome: "Imobiliária Centro", valorTotal, saldoRestante: saldo, status: "PENDENTE",
  dataVencimento: d(venc), ...extra,
});
const conta = (id: string, saldoInicial: number, em: string | null, ativo = true): ContaDoExtrato =>
  ({ id, nome: id === "inter" ? "Inter PJ" : "Itaú movimento", ativo, saldoInicial, saldoInicialEm: em ? d(em) : null });

const HOJE = "2026-12-10";
const DEZ = { de: "2026-12-01", ate: "2026-12-31" };
const TODAS = new Set(["inter", "itau", CONTA_EM_BRANCO]);

describe("F2: as linhas em aberto", () => {
  it("o que falta de cada conta, na data do vencimento: Em aberto; a que já venceu, Vencido e fora do saldo", () => {
    const ls = linhasEmAberto({
      receber: [
        aReceber("1", 1000, "2026-12-20", "inter", { valorRecebido: 400, parcelaNumero: 2, parcelaTotal: 3 }),
        aReceber("2", 300, "2026-12-03", "itau", { status: "ATRASADO" }),
        aReceber("3", 900, "2026-12-15", null, { status: "PREVISTO" }),
      ],
      pagar: [aPagar("4", 500, 200, HOJE, { status: "PAGO_PARCIAL" })],
    }, HOJE);
    expect(ls.map((l) => [l.id, l.tipo, l.dia, l.valor, l.situacao, l.parcial, l.contaBancariaId, l.parcela, entraNoSaldo(l)])).toEqual([
      ["ar-1", "ENTRADA", "2026-12-20", 600, "EM_ABERTO", true, "inter", "2/3", true],
      ["ar-2", "ENTRADA", "2026-12-03", 300, "VENCIDO", false, "itau", null, false],
      ["ar-3", "ENTRADA", "2026-12-15", 900, "EM_ABERTO", false, null, null, true],
      ["ap-4", "SAIDA", HOJE, 200, "EM_ABERTO", true, null, null, true],
    ]);
  });

  it("quitada, cancelada, perda, renegociada, parcelada, excluída e sem vencimento ficam fora", () => {
    const ls = linhasEmAberto({
      receber: [
        aReceber("a", 100, "2026-12-20", null, { status: "RECEBIDO" }), aReceber("b", 100, "2026-12-20", null, { status: "CANCELADO" }),
        aReceber("c", 100, "2026-12-20", null, { status: "PERDA" }), aReceber("d", 100, "2026-12-20", null, { status: "RENEGOCIADO" }),
        aReceber("e", 100, "2026-12-20", null, { status: "PARCELADO" }), aReceber("f", 100, "2026-12-20", null, { excluidaEm: d("2026-12-01") }),
        aReceber("g", 100, "2026-12-20", null, { dataVencimento: null }), aReceber("h", 100, "2026-12-20", null, { valorRecebido: 100 }),
      ],
      pagar: [
        aPagar("i", 100, 0, "2026-12-20", { status: "PAGO_TOTAL" }), aPagar("j", 100, 100, "2026-12-20", { status: "CANCELADO" }),
        aPagar("k", 100, 100, "2026-12-20", { dataVencimento: null }),
      ],
    }, HOJE);
    expect(ls).toEqual([]);
  });
});

describe("F2: o saldo do extrato", () => {
  const contas = [conta("inter", 1000, "2026-11-01"), conta("itau", 500, "2026-11-01")];
  const realizados = movimentosRealizados({
    recebimentos: [receb("nov", 200, "2026-11-20", "inter"), receb("dez", 300, "2026-12-05", "inter"), receb("itau", 50, "2026-12-06", "itau")],
    antigas: [],
    pagamentos: [pag("out", 80, "2026-11-25"), pag("dez", 120, "2026-12-07")],
  });
  const abertos = linhasEmAberto({
    receber: [aReceber("r1", 400, "2026-12-20", "inter"), aReceber("venc", 70, "2026-11-28", "itau", { status: "ATRASADO" })],
    pagar: [aPagar("p1", 250, 250, "2026-12-15")],
  }, HOJE);

  it("parte do saldo do dia anterior ao período e corre na ordem; em aberto é projetado", () => {
    const e = montarExtrato({ contas, realizados, abertos, dias: DEZ, escolhidas: TODAS });
    // 30/11: inter 1000 + 200, itau 500, (Em branco) -80 (a vencida de 28/11 não entra)
    expect(e.saldoAnterior).toBe(1620);
    expect(e.linhas.map((l) => [l.id, l.dia, l.saldo, l.realizada])).toEqual([
      ["r-dez", "2026-12-05", 1920, true],
      ["r-itau", "2026-12-06", 1970, true],
      ["p-dez", "2026-12-07", 1850, true],
      ["ap-p1", "2026-12-15", 1600, false],
      ["ar-r1", "2026-12-20", 2000, false],
    ]);
    expect(e.saldoFinal).toBe(2000);
  });

  it("o saldo final bate com saldosNoDia no último dia, contando o em aberto que não venceu no dia dele", () => {
    const e = montarExtrato({ contas, realizados, abertos, dias: DEZ, escolhidas: TODAS });
    const todos = [...realizados, ...abertos.filter(entraNoSaldo)];
    const s = saldosNoDia(contas, todos, DEZ.ate);
    expect(e.saldoFinal).toBe(somaSaldos([...s.porConta.values(), s.emBranco]));
  });

  it("os totais: receitas e despesas, em aberto e realizadas; o total é receitas menos despesas", () => {
    const { totais } = montarExtrato({ contas, realizados, abertos, dias: DEZ, escolhidas: TODAS });
    expect(totais.receitasRealizadas).toEqual({ v: 350, q: 2 });
    expect(totais.despesasRealizadas).toEqual({ v: 120, q: 1 });
    expect(totais.receitasEmAberto).toEqual({ v: 400, q: 1 });
    expect(totais.despesasEmAberto).toEqual({ v: 250, q: 1 });
    expect(totais.total).toEqual({ v: 380, q: 5 });
  });

  it("um mês passado: a vencida em aberto aparece na data dela, entra no total em aberto e não mexe no saldo", () => {
    const e = montarExtrato({ contas, realizados, abertos, dias: { de: "2026-11-01", ate: "2026-11-30" }, escolhidas: TODAS });
    expect(e.linhas.map((l) => [l.id, l.situacao, l.saldo])).toEqual([
      ["si-inter", "SALDO_INICIAL", 1000], ["si-itau", "SALDO_INICIAL", 1500], ["r-nov", "RECEBIDO", 1700], ["p-out", "PAGO", 1620], ["ar-venc", "VENCIDO", 1620],
    ]);
    expect(e.saldoAnterior).toBe(0);
    expect(e.saldoFinal).toBe(1620);
    expect(e.totais.receitasEmAberto).toEqual({ v: 70, q: 1 });
  });

  it("um mês futuro parte do saldo projetado: o realizado e o que está em aberto até lá, sem as vencidas", () => {
    const e = montarExtrato({ contas, realizados, abertos, dias: { de: "2027-01-01", ate: "2027-01-31" }, escolhidas: TODAS });
    expect(e.linhas).toEqual([]);
    expect(e.saldoAnterior).toBe(2000); // o saldo final de dezembro
  });

  it("só uma conta: o saldo e as linhas dela; o saldo inicial no período vira linha e não entra nos totais", () => {
    const e = montarExtrato({ contas, realizados, abertos, dias: { de: "2026-11-01", ate: "2026-11-30" }, escolhidas: new Set(["inter"]) });
    expect(e.linhas.map((l) => [l.id, l.saldo])).toEqual([["si-inter", 1000], ["r-nov", 1200]]);
    expect(e.totais.receitasRealizadas).toEqual({ v: 200, q: 1 });
    expect(e.totais.total.q).toBe(1);
  });

  it("só o (Em branco): os pagamentos sem conta", () => {
    const e = montarExtrato({ contas, realizados, abertos, dias: DEZ, escolhidas: new Set([CONTA_EM_BRANCO]) });
    expect(e.saldoAnterior).toBe(-80);
    expect(e.linhas.map((l) => [l.id, l.saldo])).toEqual([["p-dez", -200], ["ap-p1", -450]]);
  });

  it("movimento de antes da data do saldo inicial aparece, mas não mexe no saldo (ele já está no saldo inicial)", () => {
    const cs = [conta("inter", 1000, "2026-12-10")];
    const ms = movimentosRealizados({ recebimentos: [receb("a", 300, "2026-12-05", "inter")], antigas: [], pagamentos: [] });
    const e = montarExtrato({ contas: cs, realizados: ms, abertos: [], dias: DEZ, escolhidas: new Set(["inter"]) });
    expect(e.linhas.map((l) => [l.id, l.saldo])).toEqual([["r-a", 0], ["si-inter", 1000]]);
  });
});

describe("F2: filtros da lista e seletor de conta", () => {
  const contas = [conta("inter", 0, null), conta("itau", 0, null)];
  const realizados = movimentosRealizados({ recebimentos: [receb("1", 100, "2026-12-02", "inter", { categoriaId: "cat-a", centroCustoId: "cc" })], antigas: [], pagamentos: [pag("2", 40, "2026-12-03", { categoriaId: "cat-b" })] });
  const abertos = linhasEmAberto({ receber: [aReceber("3", 60, "2026-12-20", "itau")], pagar: [] }, HOJE);
  const e = montarExtrato({ contas, realizados, abertos, dias: DEZ, escolhidas: TODAS });
  const ids = (f: Parameters<typeof linhaPassa>[1]) => e.linhas.filter((l) => linhaPassa(l, f)).map((l) => `${l.id}:${l.saldo}`);

  it("os cards acompanham a busca e os Mais filtros, menos o próprio card (clicar num card não zera os outros)", () => {
    const resumo = (f: Parameters<typeof totaisDoFiltro>[1]) => {
      const t = totaisDoFiltro(e.linhas, f);
      return [t.receitasEmAberto.v, t.receitasRealizadas.v, t.despesasEmAberto.v, t.despesasRealizadas.v, t.total.v, t.total.q];
    };
    // Sem filtro: os totais do período (os mesmos do montarExtrato)
    expect(resumo({})).toEqual([60, 100, 0, 40, 120, 3]);
    expect(totaisDoFiltro(e.linhas, {})).toEqual(e.totais);
    expect(resumo({ tipo: "DESPESA" })).toEqual([0, 0, 0, 40, -40, 1]);
    expect(resumo({ categoria: "cat-a" })).toEqual([0, 100, 0, 0, 100, 1]);
    expect(resumo({ busca: "polar" })).toEqual([0, 0, 0, 40, -40, 1]);
    expect(resumo({ pagoMin: "50" })).toEqual([0, 100, 0, 0, 100, 1]);
    expect(resumo({ situacao: "EM_ABERTO" })).toEqual([60, 0, 0, 0, 60, 1]);
    // O card escolhido filtra a lista, mas os cards continuam todos com valor
    expect(resumo({ card: "RECEITAS_ABERTO" })).toEqual([60, 100, 0, 40, 120, 3]);
    expect(resumo({ card: "RECEITAS_ABERTO", tipo: "RECEITA" })).toEqual([60, 100, 0, 0, 160, 2]);
  });

  it("os filtros escondem linhas, e o saldo de cada uma continua o da conta", () => {
    expect(ids({})).toEqual(["r-1:100", "p-2:60", "ar-3:120"]);
    expect(ids({ tipo: "DESPESA" })).toEqual(["p-2:60"]);
    expect(ids({ card: "RECEITAS_ABERTO" })).toEqual(["ar-3:120"]);
    expect(ids({ card: "RECEITAS_REALIZADAS" })).toEqual(["r-1:100"]);
    expect(ids({ situacao: "EM_ABERTO" })).toEqual(["ar-3:120"]);
    expect(ids({ pessoa: "Refrigeração Polar" })).toEqual(["p-2:60"]);
    expect(ids({ categoria: "cat-b" })).toEqual(["p-2:60"]);
    expect(ids({ centro: "cc" })).toEqual(["r-1:100"]);
    expect(ids({ busca: "polar" })).toEqual(["p-2:60"]);
    expect(ids({ busca: "manutencao" })).toEqual(["r-1:100"]);
  });

  it("Mais filtros do CA: Baixa (só as realizadas, pelo dia), Valor em aberto e Valor pago/recebido (de / até)", () => {
    // Baixa: o dia em que entrou ou saiu; a em aberto não tem baixa
    expect(ids({ baixaDe: "2026-12-03" })).toEqual(["p-2:60"]);
    expect(ids({ baixaAte: "2026-12-02" })).toEqual(["r-1:100"]);
    expect(ids({ baixaDe: "2026-12-02", baixaAte: "2026-12-03" })).toEqual(["r-1:100", "p-2:60"]);
    expect(ids({ baixaDe: "2026-12-20", baixaAte: "2026-12-20" })).toEqual([]);
    // Valor em aberto: só as em aberto, pelo que falta (os limites entram)
    expect(ids({ abertoMin: "60" })).toEqual(["ar-3:120"]);
    expect(ids({ abertoMax: "59,99" })).toEqual([]);
    // Valor pago/recebido: só as realizadas, pelo que entrou ou saiu; "1.000,00" e "1000" valem
    expect(ids({ pagoMin: "50" })).toEqual(["r-1:100"]);
    expect(ids({ pagoMax: "40" })).toEqual(["p-2:60"]);
    expect(ids({ pagoMin: "40", pagoMax: "100" })).toEqual(["r-1:100", "p-2:60"]);
    expect(ids({ pagoMax: "1.000,00" })).toEqual(["r-1:100", "p-2:60"]);
    // Vazio ou inválido não limita, mas o filtro escolhido ainda separa realizada de em aberto
    expect(ids({ pagoMin: "", pagoMax: "" })).toEqual(["r-1:100", "p-2:60", "ar-3:120"]);
    expect(ids({ abertoMin: "abc" })).toEqual(["ar-3:120"]);
  });

  it("Mais filtros do CA: a transferência e o saldo inicial ficam de fora da Baixa e dos valores", () => {
    const linha = (extra: Record<string, unknown>) => ({ id: "x", tipo: "SAIDA", dia: "2026-12-05", valor: 50, realizada: true, situacao: "TRANSFERIDO", numero: "", descricao: "", nome: "", ...extra }) as unknown as Parameters<typeof linhaPassa>[0];
    expect(linhaPassa(linha({ origem: "TRANSFERENCIA" }), { baixaDe: "2026-12-01" })).toBe(false);
    expect(linhaPassa(linha({ origem: "TRANSFERENCIA" }), { pagoMin: "10" })).toBe(false);
    expect(linhaPassa(linha({ origem: "SALDO_INICIAL" }), { pagoMin: "10" })).toBe(false);
    expect(linhaPassa(linha({ origem: "TRANSFERENCIA" }), {})).toBe(true);
  });

  it("Mais filtros do CA: a URL, a tela e as duas páginas que mostram o extrato levam todos os parâmetros", () => {
    const tela = ler("components/financeiro/extrato-view.tsx");
    for (const r of ['label: "Baixa"', 'label: "Valor em aberto"', 'label: "Valor pago/recebido"']) expect(tela).toContain(r);
    // Os 16 do CA, na ordem alfabética como os dele (o Vencimento original desde a decisão 1 do Edione, 12/12)
    const ordem = [...tela.matchAll(/\{ id: "[a-z]+", label: "([^"]+)"/g)].map((m) => m[1]);
    expect(ordem).toEqual([
      "Baixa", "Categoria", "Centro de custo", "Cliente/Fornecedor", "Data de cadastro", "Forma de pagamento", "Origem do lançamento",
      "Previsão de pagamento/recebimento", "Recorrência", "Situação", "Situação da conciliação", "Situação do agendamento", "Tipo",
      "Valor em aberto", "Valor pago/recebido", "Vencimento original",
    ]);
    const servidor = ler("lib/financeiro/extrato-server.ts");
    expect(servidor).toMatch(/\.\.\.PARAMS_FAIXA_EXTRATO, \.\.\.PARAMS_LANCAMENTO_EXTRATO\]/);
    // As duas páginas recebem os filtros pela mesma lista da URL (PARAMS_FILTRO_EXTRATO) e marcam as linhas que mostram
    for (const f of ["app/(dashboard)/financeiro/extrato/page.tsx", "app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx"]) {
      expect(ler(f), f).toContain("filtros={filtrosDaTela(sp)}");
      // as duas marcas juntas (na conta, com as outras leituras da página)
      expect(ler(f), f).toMatch(/await Promise\.all\(\[[^;]*\bmarcarDadosDoLancamento\(empresaId, linhas\), e\.marcadas \? undefined : marcarLinhas\(empresaId, linhas, e\.filtros\),?\s*\]\);/);
      expect(ler(f), f).toContain("lancamento: l.lancamento");
    }
    const sp = Object.fromEntries([...PARAMS_FAIXA_EXTRATO, ...PARAMS_LANCAMENTO_EXTRATO].map((k) => [k, `v-${k}`]));
    expect(filtrosDaTela(sp)).toMatchObject(sp);
    expect(filtrosDaTela({}).forma).toBe("");
  });

  it("Mais filtros do CA: Forma, Origem, Previsão, Recorrência, Agendamento e Data de cadastro olham a conta da linha", () => {
    const dados = (extra: Partial<DadosDoLancamento> = {}): DadosDoLancamento =>
      ({ forma: null, recorrente: false, origem: "MANUAL", cadastro: "2026-11-20", previsao: null, vencimentoOriginal: null, agendado: false, ...extra });
    const marcadas = e.linhas.map((l) => ({
      ...l,
      lancamento: l.id === "r-1" ? dados({ forma: "PIX", origem: "CONTRATO", cadastro: "2026-11-01", previsao: "2026-12-02", vencimentoOriginal: "2026-11-25" })
        : l.id === "p-2" ? dados({ forma: "BOLETO", recorrente: true, origem: "REPETICAO", cadastro: "2026-12-01", vencimentoOriginal: "2026-12-10" })
        : l.id === "ar-3" ? dados({ origem: "MEDICAO", cadastro: "2026-12-05", previsao: "2026-12-22" })
        : undefined,
    }));
    const so = (f: Parameters<typeof linhaPassa>[1]) => marcadas.filter((l) => linhaPassa(l, f)).map((l) => l.id);
    expect(so({ forma: "PIX" })).toEqual(["r-1"]);
    expect(so({ forma: "CHEQUE" })).toEqual([]);
    expect(so({ origem: "REPETICAO" })).toEqual(["p-2"]);
    expect(so({ origem: "MEDICAO" })).toEqual(["ar-3"]);
    // Previsão: só as contas com previsão gravada, de / até com os limites
    expect(so({ prevDe: "2026-12-01" })).toEqual(["r-1", "ar-3"]);
    expect(so({ prevAte: "2026-12-02" })).toEqual(["r-1"]);
    expect(so({ recorrencia: "SIM" })).toEqual(["p-2"]);
    expect(so({ recorrencia: "NAO" })).toEqual(["r-1", "ar-3"]);
    expect(so({ cadDe: "2026-12-01", cadAte: "2026-12-01" })).toEqual(["p-2"]);
    expect(so({ cadAte: "2026-11-30" })).toEqual(["r-1"]);
    // Vencimento original: o dia de antes da primeira troca (ou o próprio vencimento); sem vencimento, não passa
    expect(so({ vencOrigDe: "2026-12-01" })).toEqual(["p-2"]);
    expect(so({ vencOrigAte: "2026-11-30" })).toEqual(["r-1"]);
    expect(so({ vencOrigDe: "2026-11-01", vencOrigAte: "2026-12-31" })).toEqual(["r-1", "p-2"]);
    // Agendado: só a despesa em aberto marcada como agendada
    expect(so({ agendamento: "AGENDADO" })).toEqual([]);
    expect(so({ agendamento: "NAO_AGENDADO" })).toEqual(["r-1", "p-2", "ar-3"]);
    const agendada = { ...marcadas[1], id: "ap-9", origem: "PAGAR" as const, realizada: false, lancamento: dados({ agendado: true }) };
    expect(linhaPassa(agendada, { agendamento: "AGENDADO" })).toBe(true);
    // Juntos, somam (E); a linha sem os dados (transferência, saldo inicial) não passa em nenhum deles
    expect(so({ forma: "PIX", recorrencia: "SIM" })).toEqual([]);
    const transf = { ...marcadas[0], id: "ts-1", origem: "TRANSFERENCIA" as const, lancamento: undefined };
    expect(linhaPassa(transf, { recorrencia: "NAO" })).toBe(false);
    expect(linhaPassa(transf, {})).toBe(true);
  });

  it("Origem do lançamento: as do receber e as do pagar, sem repetir Lançamento manual e Repetição", () => {
    expect(ORIGENS_EXTRATO.filter((o) => o === "MANUAL" || o === "REPETICAO")).toEqual(["MANUAL", "REPETICAO"]);
    expect(ORIGENS_EXTRATO).toEqual(expect.arrayContaining(["CONTRATO", "MEDICAO", "OS_ORCAMENTO", "RENEGOCIACAO", "OBRA", "NF", "PEDIDO", "DESPESA_CAMPO", "VEICULO", "COMISSAO"]));
    expect(ORIGENS_EXTRATO).toHaveLength(12);
    for (const o of ORIGENS_EXTRATO) expect(ROTULO_ORIGEM_EXTRATO[o]).toBeTruthy();
  });

  it("Colunas: as 14 do CA, na ordem dele (Origem, Recorrência e Forma de pagamento desmarcadas)", () => {
    const tela = ler("components/financeiro/extrato-view.tsx");
    const bloco = tela.slice(tela.indexOf("// As 14 do Conta Azul"), tela.indexOf('{ id: "acoes"'));
    const titulos = [...bloco.matchAll(/titulo: "([^"]+)"/g)].map((m) => m[1]).filter((t) => t !== "Selecionar a página");
    expect(titulos).toEqual([
      "Data", "Resumo do lançamento", "Situação", "Valor (R$)", "Saldo (R$)", "Origem do lançamento", "Descrição", "Cliente/Fornecedor",
      "Recorrência", "Categoria", "Centro de custo", "Tipo", "Forma de pagamento", "Código de referência",
    ]);
    for (const id of ["origem", "recorrencia", "forma"]) expect(bloco).toMatch(new RegExp(`\\{ id: "${id}", [^}]*oculta: true`));
  });

  it("sem o parâmetro, todas as contas (a inativada também) e o (Em branco); a de fora não entra", () => {
    const cs = [conta("inter", 0, null), conta("itau", 0, null, false)];
    expect([...contasEscolhidas(undefined, cs)]).toEqual(["inter", "itau", CONTA_EM_BRANCO]);
    expect([...contasEscolhidas("itau,inter,outra-empresa", cs)]).toEqual(["inter"]);
    expect([...contasEscolhidas("nenhuma", cs)]).toEqual([]);
    // Caçada FI4-4: a inativa pedida SOZINHA (Exportar/Imprimir da aba Movimentações dela) entra; a de fora, não
    expect([...contasEscolhidas("itau", cs)]).toEqual(["itau"]);
    expect([...contasEscolhidas("outra-empresa", cs)]).toEqual([]);
  });
});

describe("F2: a tela, o Exportar e o Imprimir", () => {
  const pagina = ler("app/(dashboard)/financeiro/extrato/page.tsx");
  const exportar = ler("app/api/financeiro/extrato/exportar/route.ts");
  const imprimir = ler("app/(dashboard)/financeiro/extrato/imprimir/page.tsx");
  const servidor = ler("lib/financeiro/extrato-server.ts");
  const tela = ler("components/financeiro/extrato-view.tsx");

  it("os três com a permissão do Fluxo de caixa (pergunta 6) e a mesma função do servidor", () => {
    for (const f of [pagina, imprimir]) {
      expect(f).toContain('exigirModuloNaPagina("financeiro")');
      expect(f).toContain('"financeiro", "fluxoCaixa"');
      expect(f).toMatch(/extratoDaEmpresa\(empresaId, sp[,)]/);
    }
    expect(exportar).toContain('exigirPermissao("financeiro", "fluxoCaixa")');
    expect(exportar).toMatch(/extratoDaEmpresa\(empresaId, sp[,)]/);
  });

  it("o servidor busca só da empresa", () => {
    expect(servidor).toContain("db.contaBancaria.findMany({\n    where: { empresaId }");
    expect(servidor).toMatch(/db\.contaReceber\.findMany\(\{[\s\S]*?where: \{ empresaId,/);
    expect(servidor).toMatch(/db\.contaPagar\.findMany\(\{\s*where: \{ empresaId,/);
    expect(servidor).toContain("fontesDoRealizado(empresaId,");
  });

  it("título Extrato, Nova com Receita (Alt+R) e Despesa (Alt+D), Exportar, Imprimir, os cinco totais e o seletor de conta", () => {
    expect(tela).toContain('<h1 className="page-title">Extrato</h1>');
    // O Nova ▾ é o mesmo do fluxo de caixa (F4): components/financeiro/menu-novo-lancamento
    expect(tela).toContain("<MenuNovoLancamento podeReceber={p.podeReceber}");
    const nova = ler("components/financeiro/menu-novo-lancamento.tsx");
    expect(nova).toContain("Alt+R");
    expect(nova).toContain("Alt+D");
    expect(nova).toContain("/financeiro/contas-receber/nova");
    expect(nova).toContain("/financeiro/contas-pagar/nova");
    for (const t of ["Receitas em aberto", "Receitas realizadas", "Despesas em aberto", "Despesas realizadas", "Total do período"]) expect(tela).toContain(t);
    expect(tela).toContain("<SeletorContas");
    expect(tela).toContain('tela="extrato"');
    // As 14 colunas do Conta Azul (5 marcadas); a conta não é coluna do extrato. A seleção (F5) e Ações (F3) são de serviço
    const ids = [...tela.matchAll(/\{ id: "(\w+)", titulo: "([^"]+)"/g)].map((m) => m[2]);
    expect(ids).toEqual([
      "Selecionar a página", "Data", "Resumo do lançamento", "Situação", "Valor (R$)", "Saldo (R$)", "Origem do lançamento", "Descrição",
      "Cliente/Fornecedor", "Recorrência", "Categoria", "Centro de custo", "Tipo", "Forma de pagamento", "Código de referência", "Ações",
    ]);
    expect(tela).toContain('{ id: "acoes", titulo: "Ações", semTitulo: true, fixa: true');
    expect(ler("components/financeiro/seletor-contas.tsx")).toContain("(Em branco)");
  });

  it("o menu leva ao extrato com a mesma ação da página, e a página está na lista do painel", () => {
    expect(ler("components/layout/sidebar.tsx")).toContain('{ href: "/financeiro/extrato", icone: ScrollText, label: "Extrato de movimentações", modulo: "financeiro", acao: "fluxoCaixa" }');
    expect(ler("lib/navegacao/paginas-painel.ts")).toContain('"/financeiro/extrato"');
  });
});
