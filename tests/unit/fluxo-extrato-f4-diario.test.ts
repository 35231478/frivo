/**
 * Fluxo e extrato, F4 (docs/fluxo-extrato/proposta.md, Parte 4.1): o fluxo de caixa diário, no lugar das abas Previsto
 * e Realizado. Regras puras (lib/financeiro/fluxo-diario), que somam por dia o extrato (uma conta só):
 *  - até ontem, o realizado; de hoje em diante, também o que está em aberto; a vencida em aberto fica fora;
 *  - recebimentos, pagamentos e as transferências (entrada e saída) em colunas próprias;
 *  - o saldo final de cada dia = o do dia anterior + as colunas (+ o saldo inicial de conta que começa no dia);
 *  - o saldo final do mês é o do extrato do mês; com uma conta, só o lado dela;
 *  - os links antigos abrem o mesmo mês; o dia abre o extrato daquele dia com o mesmo filtro de conta;
 *  - um eixo só, com o zero, que cabe as entradas, as saídas e o saldo.
 */
import { gerarCsv } from "@/lib/folha/planilha";
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { movimentosRealizados, type PagamentoCaixa, type RecebimentoCaixa, type TransferenciaCaixa } from "@/lib/financeiro/movimentos";
import { linhasEmAberto, montarExtrato, type ContaDoExtrato, type PagarEmAberto, type ReceberEmAberto } from "@/lib/financeiro/extrato";
import { tabelaFluxoDiario } from "@/lib/financeiro/fluxo-exportar";
import {
  colunaDaLinha, escalaComSinal, escalaDoFluxo, hrefDiaNoExtrato, hrefFluxoDiario, mesDoFluxo, montarFluxoDiario, nomesDasContas,
} from "@/lib/financeiro/fluxo-diario";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const DEZ = { de: "2026-12-01", ate: "2026-12-31" };
const HOJE = "2026-12-10";
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

const contas: ContaDoExtrato[] = [
  { id: "inter", nome: "Inter PJ", ativo: true, saldoInicial: 1000, saldoInicialEm: d("2026-11-30") },
  { id: "itau", nome: "Itaú", ativo: true, saldoInicial: 500, saldoInicialEm: d("2026-12-08") },
];
const receb = (id: string, valor: number, data: string, banco: string | null): RecebimentoCaixa =>
  ({ id, valor, data: d(data), estornadoEm: null, contaBancariaId: banco, conta: { id, numero: `CR-${id}`, descricao: "Manutenção", valor, status: "RECEBIDO", nome: "Hospital" } });
const pag = (id: string, valor: number, data: string, banco: string | null): PagamentoCaixa =>
  ({ id, valor, dataPagamento: d(data), estornadoEm: null, contaBancariaId: banco, conta: { id, numero: `CP-${id}`, descricao: "Gás", valorTotal: valor, status: "PAGO_TOTAL", nome: "Polar" } });
const transf = (id: string, de: string, para: string, valor: number, data: string): TransferenciaCaixa =>
  ({ id, valor, data: d(data), descricao: "Reforço de caixa", contaOrigemId: de, contaDestinoId: para, origemNome: de, destinoNome: para });
const aReceber = (id: string, valor: number, venc: string, banco: string | null): ReceberEmAberto =>
  ({ id, numero: `CR-${id}`, descricao: "Contrato", nome: "Escola", valor, valorRecebido: 0, status: "A_RECEBER", dataVencimento: d(venc), contaBancariaId: banco });
const aPagar = (id: string, valor: number, venc: string): PagarEmAberto =>
  ({ id, numero: `CP-${id}`, descricao: "Aluguel", nome: "Imobiliária", valorTotal: valor, saldoRestante: valor, status: "PENDENTE", dataVencimento: d(venc), contaBancariaId: null });

const realizados = movimentosRealizados({
  recebimentos: [receb("r1", 300, "2026-12-02", "inter"), receb("r2", 50, "2026-12-10", "inter")],
  antigas: [],
  pagamentos: [pag("p1", 120, "2026-12-03", null)],
  transferencias: [transf("t1", "inter", "itau", 200, "2026-12-09")],
});
const abertos = linhasEmAberto({
  receber: [aReceber("a1", 400, "2026-12-05", "inter"), aReceber("a2", 700, "2026-12-10", "inter"), aReceber("a3", 900, "2026-12-20", "inter")],
  pagar: [aPagar("b1", 250, "2026-12-15")],
}, HOJE);
const TODAS = new Set(["inter", "itau", "branco"]);
const extrato = (escolhidas: Set<string> = TODAS) => montarExtrato({ contas, realizados, abertos, dias: DEZ, escolhidas });
const fluxo = (escolhidas: Set<string> = TODAS) => montarFluxoDiario(extrato(escolhidas), DEZ, HOJE);
const dia = (f: ReturnType<typeof fluxo>, iso: string) => f.dias.find((x) => x.dia === iso)!;

describe("F4: cada dia do mês", () => {
  it("um dia por linha, de 01 a 31; hoje marcado; os dias seguintes, previstos", () => {
    const f = fluxo();
    expect(f.dias.map((x) => x.dia)).toHaveLength(31);
    expect([f.dias[0].dia, f.dias[30].dia]).toEqual(["2026-12-01", "2026-12-31"]);
    expect(f.dias.filter((x) => x.ehHoje).map((x) => x.dia)).toEqual([HOJE]);
    expect(dia(f, "2026-12-11").futuro).toBe(true);
    expect(dia(f, HOJE).futuro).toBe(false);
  });

  it("a conta que começa no mês: o saldo inicial aparece, e anterior + inicial + colunas = saldo final", () => {
    const f = fluxo();
    expect([f.saldoAnterior, f.saldoInicial]).toEqual([1000, 500]); // o Itaú começa em 08/12
    const t = f.totais;
    expect(f.saldoAnterior + f.saldoInicial + t.recebimentos - t.pagamentos + t.transferenciasEntrada - t.transferenciasSaida).toBe(f.saldoFinal);
    expect(fluxo(new Set(["inter"])).saldoInicial).toBe(0);
    const linhas = tabelaFluxoDiario({ ...f, mes: "2026-12", periodo: { rotulo: "Dezembro de 2026" }, contas, escolhidas: new Set(["inter", "itau"]) } as never).secoes[0].linhas;
    expect(linhas[1].celulas).toEqual(["Saldo inicial", null, null, null, null, 500]);
  });

  it("até ontem, o realizado; hoje, o realizado e o que vence hoje; depois, o previsto; a vencida em aberto fica fora", () => {
    const f = fluxo();
    expect(dia(f, "2026-12-02").recebimentos).toBe(300);
    expect(dia(f, "2026-12-03").pagamentos).toBe(120);
    expect(dia(f, "2026-12-05").recebimentos).toBe(0); // a1 venceu e está em aberto
    expect(dia(f, HOJE).recebimentos).toBe(750); // 50 recebido + 700 que vence hoje
    expect(dia(f, "2026-12-15").pagamentos).toBe(250);
    expect(dia(f, "2026-12-20").recebimentos).toBe(900);
    expect(f.totais).toEqual({ recebimentos: 1950, pagamentos: 370, transferenciasEntrada: 200, transferenciasSaida: 200 });
  });

  it("o saldo final de cada dia é o do dia anterior mais as colunas; o saldo inicial que começa no mês entra no dia dele", () => {
    const f = fluxo();
    let anterior = f.saldoAnterior;
    for (const x of f.dias) {
      const inicial = x.dia === "2026-12-08" ? 500 : 0; // o Itaú começa em 08/12
      const esperado = Math.round((anterior + x.recebimentos - x.pagamentos + x.transferenciasEntrada - x.transferenciasSaida + inicial) * 100) / 100;
      expect(x.saldoFinal, x.dia).toBe(esperado);
      anterior = x.saldoFinal;
    }
    expect(f.saldoAnterior).toBe(1000);
    // o saldo final do mês é o do extrato do mês (uma conta só)
    expect(f.saldoFinal).toBe(extrato().saldoFinal);
    expect(f.saldoFinal).toBe(1000 + 500 + 1950 - 370);
  });

  it("com uma conta: só o lado dela da transferência; o pagamento sem conta fica no \"(Em branco)\"", () => {
    const itau = fluxo(new Set(["itau"]));
    expect(itau.totais).toEqual({ recebimentos: 0, pagamentos: 0, transferenciasEntrada: 200, transferenciasSaida: 0 });
    expect(itau.saldoAnterior).toBe(0);
    expect(itau.saldoFinal).toBe(700);
    const branco = fluxo(new Set(["branco"]));
    expect([branco.totais.pagamentos, branco.totais.recebimentos]).toEqual([370, 0]);
  });

  it("mês sem nenhum movimento: vazio, e o saldo atravessa o mês", () => {
    const vazio = montarFluxoDiario(montarExtrato({ contas, realizados: [], abertos: [], dias: { de: "2027-02-01", ate: "2027-02-28" }, escolhidas: TODAS }), { de: "2027-02-01", ate: "2027-02-28" }, HOJE);
    expect(vazio.vazio).toBe(true);
    expect(vazio.dias).toHaveLength(28);
    expect(vazio.dias.every((x) => x.saldoFinal === 1500)).toBe(true);
    expect(fluxo().vazio).toBe(false);
  });

  it("a coluna de cada linha: transferência nas colunas dela; o saldo inicial sem coluna", () => {
    expect(colunaDaLinha({ origem: "RECEBIMENTO", tipo: "ENTRADA" })).toBe("recebimentos");
    expect(colunaDaLinha({ origem: "PAGAR", tipo: "SAIDA" })).toBe("pagamentos");
    expect(colunaDaLinha({ origem: "TRANSFERENCIA", tipo: "ENTRADA" })).toBe("transferenciasEntrada");
    expect(colunaDaLinha({ origem: "TRANSFERENCIA", tipo: "SAIDA" })).toBe("transferenciasSaida");
    expect(colunaDaLinha({ origem: "SALDO_INICIAL", tipo: "ENTRADA" })).toBeNull();
  });
});

describe("F4: endereços", () => {
  it("o mês vem do seletor ou dos links antigos (mes=N&ano=AAAA); fora da faixa, o atual", () => {
    expect(mesDoFluxo({ mes: "2027-03" }, "2026-12")).toBe("2027-03");
    expect(mesDoFluxo({ mes: "3", ano: "2027" }, "2026-12")).toBe("2027-03");
    expect(mesDoFluxo({ mes: "7" }, "2026-12")).toBe("2026-07");
    expect(mesDoFluxo({ mes: "abc" }, "2026-12")).toBe("2026-12");
  });
  it("o mês com as contas; o dia abre o extrato daquele dia com o mesmo filtro de conta", () => {
    expect(hrefFluxoDiario("2026-12", "inter,branco")).toBe("/financeiro/fluxo-caixa?mes=2026-12&contas=inter%2Cbranco");
    expect(hrefFluxoDiario("2026-12", null)).toBe("/financeiro/fluxo-caixa?mes=2026-12");
    expect(hrefDiaNoExtrato("2026-12-05", "")).toBe("/financeiro/extrato?periodo=hoje&ref=2026-12-05");
    expect(hrefDiaNoExtrato("2026-12-05", "itau")).toBe("/financeiro/extrato?periodo=hoje&ref=2026-12-05&contas=itau");
  });
  it("o nome das contas no PDF e na planilha", () => {
    expect(nomesDasContas(contas, TODAS)).toBe("Todas");
    expect(nomesDasContas(contas, new Set(["itau", "branco"]))).toBe("Itaú, (Em branco)");
    expect(nomesDasContas(contas, new Set())).toBe("Nenhuma");
  });
});

describe("F4: o eixo do gráfico (um eixo só, com o zero)", () => {
  it("cabe entradas para cima, saídas para baixo e o saldo; marcas redondas; o zero é uma marca", () => {
    const e = escalaComSinal(-1250, 3400);
    expect(e.piso).toBeLessThanOrEqual(-1250);
    expect(e.topo).toBeGreaterThanOrEqual(3400);
    expect(e.marcas).toContain(0);
    expect(e.marcas.length).toBeLessThanOrEqual(5);
    expect(escalaComSinal(0, 0)).toEqual({ piso: 0, topo: 1000, marcas: [0, 250, 500, 750, 1000] });
    expect(escalaComSinal(0, 900).piso).toBe(0);
    expect(escalaComSinal(-80, 0).topo).toBe(0);
  });
  it("o eixo do mês considera as barras empilhadas e o saldo", () => {
    const f = fluxo();
    const e = escalaDoFluxo(f.dias);
    expect(e.topo).toBeGreaterThanOrEqual(Math.max(...f.dias.map((x) => x.saldoFinal)));
    expect(e.piso).toBeLessThanOrEqual(-Math.max(...f.dias.map((x) => x.pagamentos + x.transferenciasSaida)));
  });
});

describe("F4: a tela no lugar das abas", () => {
  const pagina = ler("app/(dashboard)/financeiro/fluxo-caixa/page.tsx");
  const servidor = ler("lib/financeiro/fluxo-caixa-server.ts");
  const tela = ler("components/financeiro/fluxo-diario-view.tsx");

  it("a permissão é a do Fluxo de caixa, antes de buscar; o servidor é o do extrato (uma conta só), só da empresa", () => {
    expect(pagina.indexOf('"financeiro", "fluxoCaixa"')).toBeLessThan(pagina.indexOf("fluxoDiarioDaEmpresa("));
    expect(pagina).toMatch(/fluxoDiarioDaEmpresa\(empresaId, sp, agora\)/);
    expect(servidor).toMatch(/await extratoDaEmpresa\(empresaId, \{ mes, contas: contasParam \|\| undefined \}, agora, db, \{ comPedidosDeCompra: true, marcasDepois: true \}\)/);
    expect(servidor).toMatch(/montarFluxoDiario\(e,/);
    for (const r of ["app/api/financeiro/fluxo-caixa/exportar/route.ts"]) expect(ler(r)).toMatch(/exigirPermissao\("financeiro", "fluxoCaixa"\)/);
    expect(ler("app/(dashboard)/financeiro/fluxo-caixa/imprimir/page.tsx")).toMatch(/pode\(u\.permissoes, "financeiro", "fluxoCaixa", u\.role\)/);
  });

  it("a página entrega à tela o saldo anterior, o inicial e o final do servidor", () => {
    for (const c of ["saldoAnterior", "saldoInicial", "saldoFinal"]) expect(pagina).toContain(`${c}={f.${c}}`);
  });

  it("as abas Previsto e Realizado saíram (e as peças só delas)", () => {
    expect(pagina).not.toMatch(/AbasLink|ABAS_FLUXO|Previsto no mês|AJUDA_REALIZADO/);
    expect(existsSync(path.resolve(__dirname, "../../components/financeiro/fluxo-periodo.tsx"))).toBe(false);
    const lib = ler("lib/financeiro/fluxo-caixa.ts");
    expect(lib).not.toMatch(/export (function|const) (montarRealizado|montarAPagarPrevisto|previstoDaConta|semanaDoMes|hrefFluxoCaixa|abaFluxoCaixa)/);
  });

  it("as colunas do Conta Azul, na ordem dele; o Exportar em menu; o Nova ▾ comum na tela vazia", () => {
    const titulos = [...tela.matchAll(/titulo: "([^"]+)"/g)].map((m) => m[1]);
    expect(titulos).toEqual(["Recebimentos", "Pagamentos", "Transferências (entrada)", "Transferências (saída)", "Data", "Saldo final"]);
    expect(tela).toMatch(/<CabecalhoRelatorio id="fluxo-diario"[^\n]*titulo="Fluxo de caixa diário"/);
    expect(tela).toContain("<ExportarRelatorio href=");
    expect(tela).toContain("Nenhuma movimentação em {nomeMes}.");
    expect(tela).toContain("<MenuNovoLancamento podeReceber={p.podeReceber}");
    expect(tela).toContain("<SeletorContas");
    expect(tela).toContain("somenteMes");
  });

  it("o Exportar protege o nome da conta contra fórmula", () => {
    expect(ler("app/api/financeiro/fluxo-caixa/exportar/route.ts")).toContain("exportarTabela(");
    expect(gerarCsv([["=SOMA(A1)", "-10,00"]])).toContain("'=SOMA(A1);-10,00");
  });
});
