/** Conciliação como no Conta Azul, lote 1 — as regras puras da barra, do Pesquisar lançamento e do Revisar valores */
import { describe, expect, it } from "vitest";
import {
  aplicarEdicao, EDICAO_VAZIA, edicaoTemAlgo, faltaNoRascunho, grauDoPar, idsDaSelecao, rascunhoInicial, regraDaLinha, textoQueSeRepete, textoSelecionados, type ItemSelecao,
} from "@/lib/financeiro/conciliacao-selecao";
import { baixaRevisada, contaDaRevisao, formaEscolhida, formasDaDiferenca, revisaoInicial, REVISAO_VAZIA } from "@/lib/financeiro/conciliacao-revisar";
import { avisoForaDoPeriodo, deOutraConta, foraDoPeriodo, foraPelaPesquisa, ordenarBusca, proximaOrdem, servirNaBusca } from "@/lib/financeiro/conciliacao-buscar";
import type { CandidatoFrivo, LinhaBanco } from "@/lib/financeiro/conciliacao";

const linha = (valor: number, x: Partial<LinhaBanco> = {}): LinhaBanco => ({ id: "i1", dia: "2026-12-05", valor, descricao: "PIX RECEBIDO JOAO", documento: null, ...x });
const cand = (x: Partial<CandidatoFrivo>): CandidatoFrivo => ({
  chave: "cr:c1", origem: "RECEBER_ABERTA", tipo: "ENTRADA", dia: "2026-12-05", valor: 100, descricao: "Serviço", nome: "João", numero: "R-1", href: "", contaBancariaId: "c1", ...x,
});

describe("a regra que nasce da linha", () => {
  it("fica com o trecho seguido que se repete, sem número, data nem mês", () => {
    expect(textoQueSeRepete("TARIFA PACOTE SERVICOS 02/2027")).toBe("TARIFA PACOTE SERVICOS");
    expect(textoQueSeRepete("DEB 1234 CESTA RELACIONAMENTO FEV")).toBe("CESTA RELACIONAMENTO");
    expect(textoQueSeRepete("Tarifa, cesta mensal")).toBe("cesta mensal");
    expect(textoQueSeRepete("0012 34")).toBe("0012 34");
  });
  it("leva o que a pessoa já preencheu; a descrição que veio do banco não vai", () => {
    const l = linha(-49.9, { descricao: "TARIFA PACOTE 02/2027" });
    const r = { ...rascunhoInicial(l, null), categoriaId: "catT" };
    expect(regraDaLinha(l, r)).toMatchObject({ nome: "Tarifa pacote", tipo: "DESPESA", descricao: "", categoriaId: "catT", conciliar: true, condicoes: [{ campo: "DESCRICAO", operador: "CONTEM", valor: "TARIFA PACOTE" }] });
    expect(regraDaLinha(linha(3), { ...r, descricao: "Rendimento" })).toMatchObject({ tipo: "RECEITA", descricao: "Rendimento" });
  });
});

describe("barra de seleção", () => {
  it("o grau: mesma data é Encontramos; outra data ou o nome de outra pessoa é Quase lá", () => {
    expect(grauDoPar(linha(100), cand({}))).toBe("ENCONTRAMOS");
    expect(grauDoPar(linha(100), cand({ dia: "2026-12-07" }))).toBe("QUASE_LA");
    expect(grauDoPar(linha(100), cand({ nome: "Loja Moda Centro" }))).toBe("QUASE_LA");
    expect(grauDoPar(linha(100, { descricao: "DEPOSITO" }), cand({ nome: "Loja Moda Centro" }))).toBe("ENCONTRAMOS");
  });
  it("cada opção do menu escolhe as linhas dela", () => {
    const itens: ItemSelecao[] = [{ id: "a", grau: "ENCONTRAMOS", sugestao: false }, { id: "b", grau: "QUASE_LA", sugestao: false }, { id: "c", grau: null, sugestao: true }, { id: "d", grau: null, sugestao: false }];
    expect([idsDaSelecao(itens, "TODOS"), idsDaSelecao(itens, "ENCONTRAMOS"), idsDaSelecao(itens, "QUASE_LA"), idsDaSelecao(itens, "COM_SUGESTAO"), idsDaSelecao(itens, "SEM_LANCAMENTO")])
      .toEqual([["a", "b", "c", "d"], ["a"], ["b"], ["a", "b", "c"], ["c", "d"]]);
  });
  it("o texto da seleção", () => {
    expect(textoSelecionados([])).toBe("0 registros selecionados");
    expect(textoSelecionados([linha(-1), linha(-2)])).toBe("2 pagamentos selecionados");
    expect(textoSelecionados([linha(1)])).toBe("1 recebimento selecionado");
    expect(textoSelecionados([linha(1), linha(-1), linha(2)])).toBe("3 lançamentos selecionados");
  });
});

describe("rascunho e Editar em lote", () => {
  it("o cliente é opcional; faltam só a descrição e a categoria", () => {
    const r = rascunhoInicial(linha(100), null);
    expect(r.descricao).toBe("Pix recebido joao");
    expect(faltaNoRascunho(r)).toEqual({ categoriaId: "Escolha a categoria." });
    expect(faltaNoRascunho({ ...r, categoriaId: "x" })).toEqual({});
    expect(Object.keys(faltaNoRascunho({ ...r, aba: "transferencia" }))).toEqual(["outraContaId"]);
  });
  it("aplica só o que foi preenchido, e a categoria do lado da linha", () => {
    const e = { ...EDICAO_VAZIA, centroCustoId: "cc", entrada: { categoriaId: "catR", contraparteId: "" }, saida: { categoriaId: "catD", contraparteId: "f1" } };
    const r = { ...rascunhoInicial(linha(100), null), contraparteId: "cli" };
    expect(aplicarEdicao(r, linha(100), e)).toMatchObject({ descricao: r.descricao, categoriaId: "catR", contraparteId: "cli", centroCustoId: "cc" });
    expect(aplicarEdicao(r, linha(-100), e)).toMatchObject({ categoriaId: "catD", contraparteId: "f1" });
    expect([edicaoTemAlgo(EDICAO_VAZIA), edicaoTemAlgo(e)]).toEqual([false, true]);
  });
});

describe("Revisar valores", () => {
  it("recebimento: juros, multa, desconto e tarifa juntos, com baixa parcial", () => {
    expect(baixaRevisada(true, 100, { juros: 2, multa: 1, desconto: 5, tarifa: 3, parcial: 60 }))
      .toEqual({ valor: 60, jurosMulta: 3, multa: 1, desconto: 5, tarifa: 3, dinheiro: 55, resta: 40 });
  });
  it("recusa a parcial maior que a dívida, a zerada e a tarifa no pagamento", () => {
    expect(baixaRevisada(true, 100, { ...REVISAO_VAZIA, parcial: 101 })).toHaveProperty("erro");
    expect(baixaRevisada(true, 100, { ...REVISAO_VAZIA, parcial: 0 })).toHaveProperty("erro");
    expect(baixaRevisada(false, 100, { ...REVISAO_VAZIA, tarifa: 1 })).toHaveProperty("erro");
  });
  it("vários de uma vez: a soma no centavo fecha com o banco", () => {
    const a = cand({}), b = cand({ chave: "cr:c2", valor: 0.3 }), c = cand({ chave: "r:1", origem: "RECEBIMENTO", valor: 0.1 });
    const conta = contaDaRevisao(linha(98.2), [a, b, c], { "cr:c1": { ...REVISAO_VAZIA, desconto: 2 }, "cr:c2": { ...REVISAO_VAZIA, tarifa: 0.2 } });
    expect([conta.selecionado, conta.diferenca, conta.fecha]).toEqual([98.2, 0, true]);
  });
  it("com uma conta só, a diferença já vem preenchida", () => {
    expect(revisaoInicial(linha(105), [cand({})])["cr:c1"]).toEqual({ ...REVISAO_VAZIA, juros: 5 });
    expect(revisaoInicial(linha(90), [cand({})])["cr:c1"]).toEqual({ ...REVISAO_VAZIA, parcial: 90 });
  });
  it("o boleto creditado líquido abre na tarifa; faltando centavos, no desconto", () => {
    const tarifa = { ...REVISAO_VAZIA, tarifa: 2 };
    expect(revisaoInicial(linha(98, { descricao: "LIQ COBRANCA FARMACIA" }), [cand({})])["cr:c1"]).toEqual(tarifa);
    expect(revisaoInicial(linha(98), [cand({ boletoEmitidoContaId: "c1" })])["cr:c1"]).toEqual(tarifa);
    expect(revisaoInicial(linha(98), [cand({ chave: "r:1", origem: "RECEBIMENTO" })])).toEqual({ "r:1": tarifa });
    expect(revisaoInicial(linha(99.98), [cand({})])["cr:c1"]).toEqual({ ...REVISAO_VAZIA, desconto: 0.02 });
    expect(revisaoInicial(linha(-98, { descricao: "PAG BOLETO" }), [cand({ chave: "cp:1", origem: "PAGAR_ABERTA", tipo: "SAIDA" })])["cp:1"]).toEqual({ ...REVISAO_VAZIA, parcial: 98 });
  });
  it("as formas de lançar a diferença: cada uma fecha a conta sozinha", () => {
    const campos = (l: LinhaBanco, e: CandidatoFrivo[]) => {
      const f = formasDaDiferenca(l, e);
      for (const x of f) { expect(contaDaRevisao(l, e, x.revisoes)).toMatchObject({ diferenca: 0, fecha: true }); expect(formaEscolhida(f, x.revisoes)).toBe(x.campo); }
      return f.map((x) => x.campo);
    };
    const recebido = cand({ chave: "r:1", origem: "RECEBIMENTO" }), aPagar = cand({ chave: "cp:1", origem: "PAGAR_ABERTA", tipo: "SAIDA" });
    expect(campos(linha(98), [cand({})])).toEqual(["tarifa", "desconto", "parcial"]);
    expect(campos(linha(98), [cand({ boletoEmitidoContaId: "c1" })])).toEqual(["tarifa", "desconto"]);
    expect(campos(linha(105), [cand({})])).toEqual(["juros", "multa"]);
    expect(campos(linha(98), [recebido])).toEqual(["tarifa"]);
    expect(campos(linha(98), [{ ...recebido, tarifa: 1 }])).toEqual([]);
    expect(campos(linha(105), [recebido])).toEqual([]);
    expect(campos(linha(-98), [aPagar])).toEqual(["desconto", "parcial"]);
    expect(campos(linha(100), [cand({})])).toEqual([]);
    expect(formaEscolhida(formasDaDiferenca(linha(98), [cand({})]), { "cr:c1": { ...REVISAO_VAZIA, tarifa: 1, desconto: 1 } })).toBeNull();
  });
  it("um crédito de vários boletos divide a tarifa por igual, no centavo", () => {
    const tres = [cand({}), cand({ chave: "cr:c2" }), cand({ chave: "r:3", origem: "RECEBIMENTO" })];
    const [f] = formasDaDiferenca(linha(292.99), tres);
    expect(tres.map((c) => f.revisoes[c.chave].tarifa)).toEqual([2.34, 2.34, 2.33]);
    expect(formasDaDiferenca(linha(1), [cand({ valor: 2 }), cand({ chave: "cr:c2", valor: 200 })])).toEqual([]);
  });
});

describe("Pesquisar lançamento", () => {
  it("o mesmo valor primeiro; o outro sentido não aparece; a situação filtra", () => {
    const todos = [cand({ chave: "cr:a", valor: 70 }), cand({ chave: "cr:b" }), cand({ chave: "r:c", origem: "RECEBIMENTO", valor: 70, dia: "2026-12-06" }), cand({ chave: "cp:d", origem: "PAGAR_ABERTA", tipo: "SAIDA" })];
    expect(servirNaBusca(linha(100), todos, {}).map((c) => c.chave)).toEqual(["cr:b", "cr:a", "r:c"]);
    expect(servirNaBusca(linha(100), todos, { situacao: "BAIXADO" }).map((c) => c.chave)).toEqual(["r:c"]);
  });
  it("a folha oculta só aparece no valor da linha do banco", () => {
    const f = cand({ chave: "p:f", origem: "PAGAMENTO", tipo: "SAIDA", valor: 90, folha: true });
    expect(servirNaBusca(linha(-100), [f], {})).toEqual([]);
    expect(servirNaBusca(linha(-90), [f], {})).toHaveLength(1);
  });
  it("fora do período: só a conta em aberto, do mesmo valor e sentido, que a lista ainda não mostra", () => {
    const vista = cand({ chave: "cr:vista" });
    const todos = [vista, cand({ chave: "cr:velha", dia: "2026-08-10" }), cand({ chave: "cr:outra", valor: 70 }), cand({ chave: "r:paga", origem: "RECEBIMENTO" }), cand({ chave: "cp:d", origem: "PAGAR_ABERTA", tipo: "SAIDA" })];
    expect(foraDoPeriodo(linha(100), todos, [vista]).map((c) => c.chave)).toEqual(["cr:velha"]);
    expect(avisoForaDoPeriodo(1)).toBe("1 conta em aberto com o mesmo valor, fora do período.");
    expect(avisoForaDoPeriodo(2)).toBe("2 contas em aberto com o mesmo valor, fora do período.");
  });
  it("fora do período pela pesquisa: a conta em aberto do nome procurado, de qualquer valor (o adiantamento)", () => {
    const todos = [cand({ chave: "cp:nota", origem: "PAGAR_ABERTA", tipo: "SAIDA", valor: 1500, descricao: "Conserto do compressor", dia: "2026-12-21" }),
      cand({ chave: "cp:gas", origem: "PAGAR_ABERTA", tipo: "SAIDA", valor: 600 }), cand({ chave: "p:paga", origem: "PAGAMENTO", tipo: "SAIDA", descricao: "Conserto antigo" }),
      cand({ chave: "cr:rec", descricao: "Conserto do cliente" })];
    expect(foraPelaPesquisa(linha(-600), todos, "conserto").map((c) => c.chave)).toEqual(["cp:nota"]);
    expect(avisoForaDoPeriodo(1, true)).toBe("1 conta em aberto com esta pesquisa, fora do período.");
  });
  it("a ordem por coluna: o vazio no fim nos dois sentidos; o terceiro clique volta", () => {
    const l = [cand({ chave: "a", vencimento: null }), cand({ chave: "b", vencimento: "2026-12-09" }), cand({ chave: "c", vencimento: "2026-12-01" })];
    expect(ordenarBusca(l, { coluna: "vencimento", desc: false }).map((c) => c.chave)).toEqual(["c", "b", "a"]);
    expect(ordenarBusca(l, { coluna: "vencimento", desc: true }).map((c) => c.chave)).toEqual(["b", "c", "a"]);
    expect(proximaOrdem(proximaOrdem(proximaOrdem(null, "valor"), "valor"), "valor")).toBeNull();
  });
  it("em aberto sem conta não é de outra conta; a baixa em outra conta é", () => {
    expect(deOutraConta(cand({ contaBancariaId: null }), "c1")).toBe(false);
    expect(deOutraConta(cand({ contaBancariaId: "c2" }), "c1")).toBe(true);
    expect(deOutraConta(cand({ origem: "RECEBIMENTO", contaBancariaId: "c2" }), "c1")).toBe(true);
    expect(deOutraConta(cand({ origem: "TRANSFERENCIA", contaBancariaId: "c2" }), "c1")).toBe(false);
  });
});
