/**
 * Conciliação como no Conta Azul, lote 2 — as regras puras: condições das automações, ordem, o par sem dúvida da
 * conciliação automática, a linha repetida de outra importação e as Movimentações por dia.
 */
import { describe, expect, it } from "vitest";
import { condicaoPorExtenso, condicaoVale, errosDasCondicoes, lerCondicoes, MAX_CONDICOES, type CondicaoAutomacao } from "@/lib/financeiro/conciliacao-regras";
import { automacaoCasa, automacaoDaLinha, automacoesEmOrdem, type Automacao, type CandidatoFrivo, type LinhaBanco } from "@/lib/financeiro/conciliacao";
import { linhasRepetidas, paresAutomaticos, semParecido } from "@/lib/financeiro/conciliacao-automatica";
import { cartoesPorDia, contagemDosDias, passaNoFiltroDias } from "@/lib/financeiro/movimentacoes-dia";

const c = (campo: CondicaoAutomacao["campo"], operador: CondicaoAutomacao["operador"], valor: string): CondicaoAutomacao => ({ campo, operador, valor });
const l = (descricao: string, valor = -80, documento: string | null = null) => ({ valor, descricao, documento });

describe("condições das automações", () => {
  it("texto: sem acento, caixa nem pontuação; vários por vírgula valem como um deles; os números contam", () => {
    expect(condicaoVale(c("DESCRICAO", "CONTEM", "padaria, Pôsto shell"), l("COMPRA POSTO SHELL 123"))).toBe(true);
    expect(condicaoVale(c("DESCRICAO", "CONTEM", "posto 77"), l("POSTO 123"))).toBe(false);
    expect(condicaoVale(c("DESCRICAO", "COMECA", "tarifa"), l("Tarifa/Pacote"))).toBe(true);
    expect(condicaoVale(c("DESCRICAO", "COMECA", "pacote"), l("Tarifa/Pacote"))).toBe(false);
    expect(condicaoVale(c("DESCRICAO", "IGUAL", "tarifa pacote"), l("TARIFA-PACOTE"))).toBe(true);
    expect(condicaoVale(c("DESCRICAO", "NAO_CONTEM", "estorno, devolução"), l("PIX DEVOLUCAO"))).toBe(false);
    expect(condicaoVale(c("DOCUMENTO", "CONTEM", "998"), l("X", -1, "00998"))).toBe(true);
    expect(condicaoVale(c("DOCUMENTO", "CONTEM", "998"), l("X"))).toBe(false);
    // vazio ou só vírgula não casa com tudo
    expect(condicaoVale(c("DESCRICAO", "CONTEM", " , "), l("QUALQUER"))).toBe(false);
    expect(condicaoVale(c("DESCRICAO", "NAO_CONTEM", ","), l("QUALQUER"))).toBe(false);
  });

  it("valor: compara sem o sinal, em centavos", () => {
    expect(condicaoVale(c("VALOR", "IGUAL", "80.1"), l("X", -80.1))).toBe(true);
    expect(condicaoVale(c("VALOR", "MAIOR", "80"), l("X", -80))).toBe(false);
    expect(condicaoVale(c("VALOR", "MENOR", "80.01"), l("X", -80))).toBe(true);
    expect(condicaoVale(c("VALOR", "MENOR", ""), l("X", -80))).toBe(false);
  });

  it("todas as condições precisam valer, do lado da regra; a regra antiga segue pelo texto", () => {
    const a = { tipo: "DESPESA" as const, texto: "posto", ativo: true, condicoes: [c("DESCRICAO", "CONTEM", "posto"), c("VALOR", "MENOR", "100")] };
    expect(automacaoCasa(a, l("POSTO", -80))).toBe(true);
    expect(automacaoCasa(a, l("POSTO", -180))).toBe(false);
    expect(automacaoCasa(a, l("POSTO", 80))).toBe(false);
    expect(automacaoCasa({ ...a, condicoes: [] }, l("COMPRA POSTO 9", -180))).toBe(true);
  });

  it("lê só o que faz sentido, até 10; diz o que falta; escreve por extenso", () => {
    expect(lerCondicoes([{ campo: "VALOR", operador: "CONTEM", valor: "1" }, { campo: "OUTRO", operador: "IGUAL", valor: "1" }, { campo: "DESCRICAO", operador: "CONTEM", valor: " a " }, null]))
      .toEqual([c("DESCRICAO", "CONTEM", "a")]);
    expect(lerCondicoes(Array.from({ length: 14 }, () => c("DESCRICAO", "CONTEM", "a")))).toHaveLength(MAX_CONDICOES);
    expect(lerCondicoes("x")).toEqual([]);
    expect(errosDasCondicoes([c("DESCRICAO", "CONTEM", "a"), c("DESCRICAO", "CONTEM", "?"), c("VALOR", "IGUAL", "")])).toEqual({ 1: "Informe o texto.", 2: "Informe o valor." });
    expect(condicaoPorExtenso(c("DESCRICAO", "CONTEM", "posto, shell"))).toBe("Descrição do banco contém posto ou shell");
    expect(condicaoPorExtenso(c("VALOR", "MAIOR", "100"))).toMatch(/^Valor maior que R\$\s100,00$/);
  });

  it("a ordem da pessoa manda; sem ordenar, a de texto mais comprido", () => {
    const a = (id: string, texto: string, ordem = 0) => ({ id, texto, ordem, tipo: "DESPESA", nome: null, condicoes: [], conciliar: false, descricao: null, categoriaId: null, contraparteId: null, centroCustoId: null, ativo: true }) as Automacao;
    expect(automacoesEmOrdem([a("x", "posto"), a("y", "posto shell")]).map((r) => r.id)).toEqual(["y", "x"]);
    expect(automacaoDaLinha([a("y", "posto shell", 2), a("x", "posto", 1)], l("POSTO SHELL"))?.id).toBe("x");
  });
});

const linha = (id: string, dia: string, valor: number): LinhaBanco => ({ id, dia, valor, descricao: id, documento: null });
const cand = (chave: string, dia: string, valor: number, o: Partial<CandidatoFrivo> = {}): CandidatoFrivo => ({
  chave, origem: valor < 0 ? "PAGAR_ABERTA" : "RECEBER_ABERTA", tipo: valor < 0 ? "SAIDA" : "ENTRADA", dia, valor: Math.abs(valor), descricao: chave, nome: "", numero: "", href: "", contaBancariaId: "c1", ...o,
});
const TUDO = { podeReceber: true, podePagar: true };
const pares = (ls: LinhaBanco[], cs: CandidatoFrivo[], prefs = { conciliarExata: true, conciliarAproximada: true }, poderes = TUDO, todas = ls) =>
  paresAutomaticos(ls, todas, cs, prefs, poderes).map((p) => `${p.linha.id}>${p.par.chave}`);

describe("conciliação automática: só o par sem dúvida", () => {
  it("o nome de outra pessoa na linha do banco fica para conferir; sem nome nenhum, só na mesma data", () => {
    const l = (descricao: string, dia = "2026-12-10") => ({ ...linha("a", dia, 230), descricao });
    const loja = cand("cr:1", "2026-12-10", 230, { nome: "Loja Moda Centro", razaoSocial: "SILVA CONFECCOES LTDA", descricao: "Limpeza de split" });
    const sozinho = (x: LinhaBanco, par = loja) => pares([x], [par]).length === 1;
    expect(sozinho(l("PIX RECEBIDO JOAO PEREIRA"))).toBe(false);
    expect(sozinho(l("PIX RECEBIDO LOJA MODA CENT"))).toBe(true);
    expect(sozinho(l("TED SILVA CONFECCOES"))).toBe(true);
    expect(sozinho(l("PIX LOJA MODA", "2026-12-12"))).toBe(true);
    expect(sozinho(l("DEPOSITO EM DINHEIRO 0012"))).toBe(true);
    expect(sozinho(l("DEPOSITO 0012", "2026-12-12"))).toBe(false);
    // Um nome igual não basta; o nome inteiro do cliente, sim
    expect(sozinho(l("PIX JOAO PEREIRA"), { ...loja, nome: "João Souza", razaoSocial: null })).toBe(false);
    expect(sozinho(l("PIX JOAO PEREIRA ANDRADE"), { ...loja, nome: "João", razaoSocial: null })).toBe(true);
    // A transferência já foi lançada entre as duas contas
    expect(sozinho(l("PIX POLAR CLIMA", "2026-12-11"), { ...loja, chave: "t:1", origem: "TRANSFERENCIA", nome: "Caixa PJ", razaoSocial: null })).toBe(true);
  });
  it("desligada, nada; exata pede a mesma data; aproximada aceita 5 dias; a exata ganha", () => {
    const ls = [{ ...linha("a", "2026-12-10", 50), descricao: "PIX RECEBIDO ACME" }], cs = [cand("cr:1", "2026-12-12", 50, { nome: "Acme" })];
    expect(pares(ls, cs, { conciliarExata: false, conciliarAproximada: false })).toEqual([]);
    expect(pares(ls, cs, { conciliarExata: true, conciliarAproximada: false })).toEqual([]);
    expect(pares(ls, cs)).toEqual(["a>cr:1"]);
    expect(pares(ls, [cand("cr:1", "2026-12-12", 50), cand("cr:2", "2026-12-10", 50, { nome: "Acme" })])).toEqual(["a>cr:2"]);
  });

  it("dois lançamentos iguais, ou duas linhas para o mesmo lançamento: fica para a pessoa", () => {
    expect(pares([linha("a", "2026-12-10", 50)], [cand("cr:1", "2026-12-10", 50), cand("cr:2", "2026-12-10", 50)])).toEqual([]);
    expect(pares([linha("a", "2026-12-10", 50), linha("b", "2026-12-10", 50)], [cand("cr:1", "2026-12-10", 50)])).toEqual([]);
    // a linha antiga, pendente de outra importação, também disputa o lançamento
    const nova = linha("a", "2026-12-10", 50);
    expect(pares([nova], [cand("cr:1", "2026-12-10", 50)], undefined, TUDO, [nova, linha("velha", "2026-12-10", 50)])).toEqual([]);
  });

  it("boleto emitido, folha escondida e o que a pessoa não pode lançar ficam pendentes; o já baixado ela pode ligar", () => {
    const e = [linha("a", "2026-12-10", 50)], s = [linha("b", "2026-12-10", -50)];
    expect(pares(e, [cand("cr:1", "2026-12-10", 50, { boletoEmitidoContaId: "x" })])).toEqual([]);
    expect(pares(s, [cand("cp:1", "2026-12-10", -50, { folha: true })])).toEqual([]);
    expect(pares(e, [cand("cr:1", "2026-12-10", 50)], undefined, { podeReceber: false, podePagar: true })).toEqual([]);
    expect(pares(e, [cand("r:1", "2026-12-10", 50, { origem: "RECEBIMENTO" })], undefined, { podeReceber: false, podePagar: true })).toEqual(["a>r:1"]);
    expect(pares(s, [cand("cp:1", "2026-12-10", -50)], undefined, { podeReceber: true, podePagar: false })).toEqual([]);
  });

  it("a linha com o nome de outro cliente fica para a pessoa, mesmo com um lançamento só daquele valor", () => {
    const l = { ...linha("a", "2026-12-10", 480), descricao: "PIX RECEBIDO CLINICA HORIZONTE" };
    const pessoas = ["Clínica Horizonte Ltda", "Condomínio das Palmeiras"].map((nome) => ({ tipo: "ENTRADA" as const, nome, nomes: [nome, null] }));
    const sozinho = (nome: string) => paresAutomaticos([l], [l], [cand("cr:1", "2026-12-10", 480, { nome })], { conciliarExata: true, conciliarAproximada: true }, TUDO, pessoas).length;
    // O lançamento sem cliente é sugerido, e uma pessoa confere: a linha traz um nome que ele não tem
    expect([sozinho("Condomínio das Palmeiras"), sozinho("Clínica Horizonte Ltda"), sozinho("")]).toEqual([0, 1, 0]);
  });

  it("a regra só cria onde não há nada parecido (senão duplicaria)", () => {
    expect(semParecido([linha("a", "2026-12-10", -50), linha("b", "2026-12-10", -51)], [cand("cp:1", "2026-12-13", -50)]).map((x) => x.id)).toEqual(["b"]);
  });
});

describe("linha repetida (outro identificador do banco)", () => {
  const n = (id: string, descricao = "TARIFA", valor = -10, dia = "2026-12-10") => ({ id, descricao, valor, dia });
  it("conta por quantidade: a terceira igual é nova; duas iguais no mesmo arquivo, sem antigas, são de verdade", () => {
    expect(linhasRepetidas([n("a"), n("b"), n("c")], [n("x"), n("y")])).toEqual(["a", "b"]);
    expect(linhasRepetidas([n("a"), n("b")], [])).toEqual([]);
  });
  it("a repetida que volta no arquivo já responde pela antiga: a igual ao lado dela é de verdade", () => {
    expect(linhasRepetidas([n("c")], [n("x")], [n("b")])).toEqual([]);
    expect(linhasRepetidas([n("c"), n("d")], [n("x"), n("y")], [n("b")])).toEqual(["c"]);
  });
  it("sem olhar acento nem espaço; valor, dia ou descrição diferente não é repetida", () => {
    expect(linhasRepetidas([n("a", "Pagamento  açaí ")], [n("x", "PAGAMENTO ACAI")])).toEqual(["a"]);
    expect(linhasRepetidas([n("a", "TARIFA", -10.01), n("b", "TARIFA", -10, "2026-12-11"), n("c", "TARIFA 2")], [n("x")])).toEqual([]);
  });
});

describe("Movimentações por dia", () => {
  const lin = (id: string, dia: string, origem = "RECEBER") => ({ id, dia, origem });
  const banco = (id: string, dia: string, valor = 10) => ({ id, dia, valor, descricao: id });
  const frivo = (id: string, dia: string, valor = 10) => ({ id, dia, valor, descricao: id });
  const saldo = (dia: string, b: number | null, f: number) => ({ dia, banco: b, frivo: f, diferenca: b === null ? null : b - f, doArquivo: false });

  it("junta os lançamentos da mesma linha do banco; o que falta de cada lado é pendência; saldo inicial e folha não", () => {
    const dias = cartoesPorDia({
      comBanco: true, linhas: [lin("r-1", "2026-12-01"), lin("r-2", "2026-12-01"), lin("p-3", "2026-12-02"), lin("si-c1", "2026-12-01", "SALDO_INICIAL"), lin("folha-x", "2026-12-02")],
      ligacoes: [{ banco: banco("b1", "2026-12-03", 20), tipo: "AUTOMATICA", frivo: [frivo("r-1", "2026-12-01"), frivo("r-2", "2026-12-01")] }],
      pendentes: [banco("b2", "2026-12-04")], saldos: [saldo("2026-12-01", 20, 20), saldo("2026-12-02", 15, 10)],
    });
    expect(dias.map((d) => [d.dia, d.linhas.length, d.pendentes])).toEqual([["2026-12-01", 2, 0], ["2026-12-02", 2, 1], ["2026-12-04", 1, 1]]);
    expect(dias[0].linhas[0]).toMatchObject({ chave: "b-b1", conciliacao: "AUTOMATICA", pendente: false, banco: { dia: "2026-12-03" } });
    expect(dias[0].linhas[0].linhas.map((x) => x.id)).toEqual(["r-1", "r-2"]);
    expect(dias[1]).toMatchObject({ saldoFrivo: 10, saldoBanco: 15, diferenca: 5 });
    expect(dias[2]).toMatchObject({ saldoFrivo: null, diferenca: null });
    expect(contagemDosDias(dias)).toEqual({ TODOS: 3, SEM: 1, COM: 2 });
    expect(dias.filter((d) => passaNoFiltroDias(d, "SEM")).map((d) => d.dia)).toEqual(["2026-12-01"]);
  });

  it("o lançamento de outro mês aparece no dia do banco; com filtro do lançamento, a linha só do banco some", () => {
    const base = { comBanco: true, linhas: [lin("r-1", "2026-12-01")], pendentes: [banco("b2", "2026-12-04")], saldos: [], ligacoes: [{ banco: banco("b1", "2026-12-02"), tipo: "MANUAL" as const, frivo: [frivo("r-9", "2026-11-30")] }] };
    const dias = cartoesPorDia({ ...base, ordem: "desc" });
    expect(dias.map((d) => d.dia)).toEqual(["2026-12-04", "2026-12-02", "2026-12-01"]);
    expect(dias[1].linhas[0].deFora).toEqual([frivo("r-9", "2026-11-30")]);
    expect(cartoesPorDia({ ...base, soLinhas: true }).map((d) => d.dia)).toEqual(["2026-12-01"]);
  });

  it("a conta que nunca importou extrato não tem pendência", () => {
    expect(cartoesPorDia({ comBanco: false, linhas: [lin("r-1", "2026-12-01")], ligacoes: [], pendentes: [], saldos: [] })[0].pendentes).toBe(0);
  });
});
