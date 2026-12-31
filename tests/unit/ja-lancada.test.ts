/**
 * A planilha enviada de novo contra o que já está no Frivo (lib/importacao/ja-lancada): a parcela paga em parte e a que
 * mudou de vencimento são reconhecidas; a paga depois no sistema anterior avisa; a parecida entra com aviso; e a parcela
 * sem a coluna do valor em aberto (lib/importacao/parcela-anterior) não entra calada como em aberto.
 */
import { describe, expect, it } from "vitest";
import {
  avisoDaJaLancada, avisosDeParecidas, avisosDeRepetidas, avisoSemSaldo, baixasSemSaldo, chavesDaContaLida, chavesDaLinha, contasParaComparar, detalheDoSaldo, indicePorChave, parcelaDoDetalhe,
  type ContaLida, type ContasNoFrivo,
} from "@/lib/importacao/ja-lancada";
import { CHAVE_RECEITA } from "@/lib/importacao/receitas";
import { lerParcela } from "@/lib/importacao/parcela-anterior";
import { chaveNome, MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { gerarXlsx, lerPlanilha } from "@/lib/folha/planilha";
import { ROTULO_EVENTO_CP } from "@/lib/financeiro/pagamento-pagar";

const conta = (o: Partial<ContaLida> = {}): ContaLida => ({
  id: "1", numero: "CR-1", pessoa: "c1", descricao: "Visita", codigoReferencia: null, vencimento: "2027-03-05", vencimentoOriginal: null, valor: 400, aberto: 400, situacao: "aberta", ...o,
});
const frivo = (...cs: ContaLida[]): ContasNoFrivo => ({ ...contasParaComparar(cs, chaveNome), tiradas: new Map(), semSaldoInicial: new Map() });
const linha = (o: object = {}) => ({ pessoa: "c1", descricao: "Visita", codigoReferencia: null, vencimento: "2027-03-05", valor: 400, ...o });
const plano = (s: string | null) => s?.replace(/\u00a0/g, " ");

describe("a mesma conta em planilhas de dias diferentes", () => {
  it("o valor inteiro da parcela vai e volta do histórico", () => {
    const d = detalheDoSaldo(400, 1234.5);
    expect(plano(d)).toBe("saldo de R$ 400,00 da parcela de R$ 1.234,50, paga em parte no sistema anterior");
    expect(parcelaDoDetalhe(`Importada por planilha (x.xlsx, linha 2): ${d}`)).toBe(1234.5);
    expect(parcelaDoDetalhe("Importada por planilha (linha 2)")).toBeUndefined();
    expect(parcelaDoDetalhe(null)).toBeUndefined();
  });

  it("a que entrou pelo saldo é achada quando vem paga inteira, e a que entrou inteira, quando vem pelo saldo", () => {
    const acha = (c: ContaLida, l: ReturnType<typeof linha> & { parcela?: number }) => chavesDaLinha(l, CHAVE_RECEITA).some((k) => chavesDaContaLida(c, CHAVE_RECEITA).includes(k));
    expect(acha(conta({ parcela: 1000 }), linha({ valor: 1000 }))).toBe(true);
    expect(acha(conta({ parcela: 1000 }), { ...linha({ valor: 250 }), parcela: 1000 })).toBe(true);
    expect(acha(conta({ valor: 1000 }), { ...linha(), parcela: 1000 })).toBe(true);
    expect(acha(conta(), linha({ valor: 1000 }))).toBe(false);
  });

  it("a conta adiada no Frivo é achada pelo vencimento original, mas a que tem hoje aquele vencimento vale primeiro", () => {
    const adiada = conta({ vencimento: "2027-04-05", vencimentoOriginal: "2027-03-05" }), abril = conta({ id: "2", numero: "CR-2", vencimento: "2027-04-05" });
    const i = indicePorChave([adiada, abril], CHAVE_RECEITA);
    expect(i.get(CHAVE_RECEITA(linha()))?.id).toBe("1");
    expect(indicePorChave([adiada, conta({ id: "3" })], CHAVE_RECEITA).get(CHAVE_RECEITA(linha()))?.id).toBe("3");
  });

  it("a linha com código só é a mesma conta pelo código", () => {
    expect(chavesDaLinha(linha({ codigoReferencia: "T2" }), CHAVE_RECEITA)).toEqual(["ref:c1|T2|2027-03-05"]);
  });
});

describe("os avisos", () => {
  const c = () => frivo(conta()).porId.get("1");
  it("paga ou paga em parte depois, no sistema anterior: diz o que registrar", () => {
    expect(plano(avisoDaJaLancada(c(), { valor: 400, vencimento: "2027-03-05", baixa: "2027-03-04" }, "receber")))
      .toBe("Baixada na planilha em 04/03/2027 e em aberto no Frivo (R$ 400,00). Registre o recebimento na CR-1.");
    expect(plano(avisoDaJaLancada(c(), { valor: 150, vencimento: "2027-03-05" }, "pagar"))).toBe("Na planilha faltam R$ 150,00; no Frivo, R$ 400,00. Registre o pagamento da diferença na CR-1.");
    expect(avisoDaJaLancada(c(), { valor: 400, vencimento: "2027-03-05" }, "receber")).toBeNull();
    // Baixada no Frivo e ainda em aberto no sistema anterior: o Frivo está à frente
    expect(avisoDaJaLancada(frivo(conta({ aberto: 0, situacao: "baixada" })).porId.get("1"), { valor: 400, vencimento: "2027-03-05" }, "receber")).toBeNull();
    expect(avisoDaJaLancada(undefined, { valor: 400, vencimento: "2027-03-05" }, "receber")).toBeNull();
  });

  it("parecida: outra descrição ou outro valor, e só com a conta que nenhuma linha reconheceu", () => {
    const f = frivo(conta()), nova = (o: object) => ({ linha: 5, pessoa: "c1", descricao: "Visita", vencimento: "2027-03-05", valor: 400, ...o });
    expect(avisosDeParecidas([nova({ descricao: "Visita técnica" })], new Set(), f, chaveNome).get(5)).toBe("Parecida com a CR-1 (Visita): mesma pessoa, vencimento e valor. Confira se é a mesma conta.");
    expect(plano(avisosDeParecidas([nova({ valor: 500 })], new Set(), f, chaveNome).get(5)!)).toBe("Parecida com a CR-1, de R$ 400,00: mesma pessoa, descrição e vencimento. Confira se é a mesma conta.");
    expect(avisosDeParecidas([nova({ valor: 500 })], new Set(["1"]), f, chaveNome).size).toBe(0);
    expect(avisosDeParecidas([nova({ pessoa: "c2" })], new Set(), f, chaveNome).size).toBe(0);
    expect(avisosDeParecidas([nova({ valor: 500 })], new Set(), frivo(conta({ situacao: "cancelada" })), chaveNome).size).toBe(0);
  });

  it("duas linhas iguais e uma conta só: a segunda avisa; com duas contas iguais, não", () => {
    const duas = [{ linha: 2, id: "1" }, { linha: 3, id: "1" }];
    expect([...avisosDeRepetidas(duas, frivo(conta()), chaveNome)]).toEqual([[3, "Linha igual a outra, e no Frivo só há a CR-1. Se são duas contas, escreva um código de referência nesta linha."]]);
    expect(avisosDeRepetidas(duas, frivo(conta({ codigoReferencia: "T1" }), conta({ id: "2", codigoReferencia: "T2" })), chaveNome).size).toBe(0);
  });

  it("baixa em conta sem saldo inicial: conta por conta, e só a que baixa", () => {
    const sem = new Map([["cx", "Caixa"]]), l = (dados: Record<string, unknown>, status = "criar") => ({ status, dados });
    const r = baixasSemSaldo([l({ contaBancariaId: "cx", dataRecebimento: "2026-01-02" }), l({ contaBancariaId: "cx" }), l({ contaBancariaId: "b1", dataPagamento: "2026-01-02" }), l({ contaBancariaId: "cx", dataPagamento: "2026-01-02" }, "erro")], sem);
    expect(r).toEqual([{ conta: "Caixa", quantidade: 1 }]);
    expect(avisoSemSaldo(r[0])).toBe("Caixa está sem saldo inicial: 1 baixa da planilha muda o saldo dela. Informe o saldo e a data em Contas financeiras.");
    expect(avisoSemSaldo({ conta: "Caixa", quantidade: 3 })).toContain("3 baixas da planilha mudam o saldo dela.");
  });

  it("o histórico da despesa tem o nome do registro da importação", () => expect(ROTULO_EVENTO_CP.IMPORTADA).toBe("Importada por planilha"));
});

describe("a parcela sem a coluna do valor em aberto", () => {
  const ler = (v: object, baixa: string | null = null) => lerParcela({ valor: "1.000,00", ...v }, baixa, "data_da_baixa");
  it("paga sem a data é erro; com a data do último pagamento, entra baixada nela", () => {
    expect(ler({ situacao: "Quitado" })).toMatchObject({ erros: ["data_da_baixa: a parcela está paga e falta a data do pagamento."] });
    expect(ler({ situacao: "Pago", ultimo_pagamento: "10/01/2027" })).toMatchObject({ baixa: "10/01/2027", erros: [] });
    expect(ler({ situacao: "Recebido" }, "11/01/2027")).toMatchObject({ baixa: "11/01/2027", erros: [], avisos: [] });
  });
  it("paga em parte avisa que entra pelo valor inteiro; em aberto não diz nada", () => {
    for (const v of [{ situacao: "Pago parcialmente" }, { situacao: "Atrasado", ultimo_pagamento: "10/01/2027" }]) expect(ler(v)).toMatchObject({ erros: [], avisos: [expect.stringMatching(/falta a coluna do valor em aberto/)] });
    expect(ler({ situacao: "Em aberto" })).toMatchObject({ erros: [], avisos: [] });
  });
  it("com a coluna, a paga em parte guarda o valor inteiro", () => expect(ler({ valor_em_aberto: "400,00", ultimo_pagamento: "10/01/2027" })).toMatchObject({ valor: 400, parcela: 1000, baixa: null }));
});

describe("a planilha grande que o Frivo gera", () => {
  it("vai comprimida e volta inteira; a pequena continua como era", () => {
    const linhas = [["nome", "valor"], ...Array.from({ length: 20_000 }, (_, i) => [`Manutenção mensal ${i} da clínica fictícia`, "1.250,00"])];
    const grande = gerarXlsx([{ nome: "Erros", linhas }]);
    expect(grande.length).toBeLessThan(MAX_BYTES_IMPORTACAO / 10);
    expect(lerPlanilha(grande, "erros.xlsx")).toEqual(linhas);
    expect(gerarXlsx([{ nome: "P", linhas: linhas.slice(0, 3) }]).toString("utf8")).toContain("Manutenção mensal 1 da clínica");
  });
});
