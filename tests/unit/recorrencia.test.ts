/**
 * O módulo comum da recorrência (lib/financeiro/recorrencia.ts; PR 4, Repetir lançamento): a regra com fim, a data e a
 * competência de cada ocorrência, o limite de 2 a 120, o fim de mês, o ajuste de fim de semana, os atalhos, as usadas
 * por último e os rótulos "5/12" da cobrança. E a garantia de que o contas a pagar continua lendo as mesmas funções.
 */
import { describe, expect, it } from "vitest";
import {
  ATALHOS_COM_FIM, MAX_OCORRENCIAS, MSG_OCORRENCIAS, PERSONALIZAR, REPETICAO_PADRAO, atalhoDaRegra, avisoRepeticao, chaveDaConfig,
  chaveUltimasRepeticoes, competenciaDaOcorrencia, configDaChave, guardarUltima, lerUltimas, motivoRegraComFim, ocorrenciasDaRegra,
  opcoesDeRepeticao, previaComFim, rotuloDaRegraComFim, textoRepeticao, vencimentoDaOcorrenciaN, type RegraComFim,
} from "@/lib/financeiro/recorrencia";
import * as comum from "@/lib/financeiro/recorrencia";
import * as pagar from "@/lib/financeiro/conta-pagar-recorrencia";
import {
  camposDoConjunto, descricaoParaCobranca, mensagemBoletoDaConta, numeroNoConjunto, resumoDoLancamento, rotuloNaCobranca,
} from "@/lib/financeiro/parcelas";
import { corpoDoLancamento } from "@/lib/financeiro/lancamento";

const MENSAL: RegraComFim = {
  unidade: "MES", passo: 1, ocorrencias: 12, diaVencimento: 31, primeiroVencimento: "2027-01-31", competenciaInicial: "2027-01-15",
};
const venc = (r: RegraComFim) => ocorrenciasDaRegra(r).map((o) => o.vencimento);

describe("a regra com fim: vencimento e competência de cada ocorrência", () => {
  it("mensal no dia 31: o mês curto cai no último dia, e volta ao 31 no mês longo", () => {
    expect(venc(MENSAL).slice(0, 5)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    expect(venc(MENSAL)).toHaveLength(12);
    expect(venc(MENSAL)[11]).toBe("2027-12-31");
  });

  it("a competência anda junto: a inicial + (n − 1) × passo, com o fim de mês", () => {
    expect(ocorrenciasDaRegra(MENSAL).slice(0, 3).map((o) => o.competencia)).toEqual(["2027-01-15", "2027-02-15", "2027-03-15"]);
    expect(competenciaDaOcorrencia({ unidade: "MES", passo: 1, competenciaInicial: "2027-01-31" }, 2)).toBe("2027-02-28");
    expect(competenciaDaOcorrencia({ unidade: "MES", passo: 3, competenciaInicial: "2027-01-10" }, 3)).toBe("2027-07-10");
    expect(competenciaDaOcorrencia({ unidade: "ANO", passo: 1, competenciaInicial: "2027-03-01" }, 2)).toBe("2028-03-01");
    expect(competenciaDaOcorrencia({ unidade: "SEMANA", passo: 1, competenciaInicial: "2027-03-01" }, 3)).toBe("2027-03-15");
  });

  it("trimestral, anual (29/02) e a cada N dias ou semanas", () => {
    expect(venc({ ...MENSAL, passo: 3, ocorrencias: 4, diaVencimento: 10, primeiroVencimento: "2027-01-10" }))
      .toEqual(["2027-01-10", "2027-04-10", "2027-07-10", "2027-10-10"]);
    expect(venc({ ...MENSAL, unidade: "ANO", ocorrencias: 3, diaVencimento: 29, primeiroVencimento: "2028-02-29" }))
      .toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
    expect(venc({ ...MENSAL, unidade: "SEMANA", passo: 2, ocorrencias: 3, primeiroVencimento: "2027-03-01" }))
      .toEqual(["2027-03-01", "2027-03-15", "2027-03-29"]);
    expect(venc({ ...MENSAL, unidade: "DIA", passo: 10, ocorrencias: 3, primeiroVencimento: "2027-12-25" }))
      .toEqual(["2027-12-25", "2028-01-04", "2028-01-14"]);
  });

  it("fim de semana: mantém por padrão; adianta ou posterga quando pedido", () => {
    // 31/01/2027 é domingo; 28/02/2027 também
    expect(vencimentoDaOcorrenciaN(MENSAL, 1)).toBe("2027-01-31");
    expect(vencimentoDaOcorrenciaN({ ...MENSAL, ajusteDiaNaoUtil: "POSTERGAR" }, 1)).toBe("2027-02-01");
    expect(vencimentoDaOcorrenciaN({ ...MENSAL, ajusteDiaNaoUtil: "ADIANTAR" }, 1)).toBe("2027-01-29");
    expect(vencimentoDaOcorrenciaN({ ...MENSAL, ajusteDiaNaoUtil: "POSTERGAR" }, 2)).toBe("2027-03-01");
  });

  it("nunca mais de 120 ocorrências", () => {
    expect(ocorrenciasDaRegra({ ...MENSAL, ocorrencias: 500 })).toHaveLength(MAX_OCORRENCIAS);
    expect(ocorrenciasDaRegra({ ...MENSAL, ocorrencias: 0 })).toEqual([]);
  });
});

describe("a validação da regra com fim (a mesma da tela e do servidor)", () => {
  const ok = { ...MENSAL, descricao: "Locação", valor: 100 };
  it("vale com fim de 2 a 120", () => {
    expect(motivoRegraComFim(ok, "Informe a descrição.")).toBeNull();
    expect(motivoRegraComFim({ ...ok, ocorrencias: 2 }, "x")).toBeNull();
    expect(motivoRegraComFim({ ...ok, ocorrencias: 120 }, "x")).toBeNull();
  });
  it("recusa com a mensagem certa", () => {
    expect(motivoRegraComFim({ ...ok, ocorrencias: 1 }, "x")).toBe(MSG_OCORRENCIAS);
    expect(motivoRegraComFim({ ...ok, ocorrencias: 121 }, "x")).toBe(MSG_OCORRENCIAS);
    expect(motivoRegraComFim({ ...ok, ocorrencias: 2.5 }, "x")).toBe(MSG_OCORRENCIAS);
    expect(motivoRegraComFim({ ...ok, descricao: " " }, "Informe a descrição.")).toBe("Informe a descrição.");
    expect(motivoRegraComFim({ ...ok, valor: 0 }, "x")).toBe("Informe o valor de cada ocorrência.");
    expect(motivoRegraComFim({ ...ok, passo: 0 }, "x")).toBe("Repetir a cada: de 1 a 60 meses.");
    expect(motivoRegraComFim({ ...ok, unidade: "SEMANA", passo: 53 }, "x")).toBe("Repetir a cada: de 1 a 52 semanas.");
    expect(motivoRegraComFim({ ...ok, primeiroVencimento: "2027-02-30" }, "x")).toBe("Informe o 1º vencimento.");
    expect(motivoRegraComFim({ ...ok, competenciaInicial: "" }, "x")).toBe("Informe a data de competência.");
  });
});

describe("o seletor Configurações de repetição", () => {
  it("atalhos: a regra que é um deles mostra o rótulo; a outra, o resumo", () => {
    expect(rotuloDaRegraComFim({ unidade: "MES", passo: 1, ocorrencias: 12 })).toBe("Mensal: 12 vezes");
    expect(rotuloDaRegraComFim({ unidade: "MES", passo: 3, ocorrencias: 4 })).toBe("Trimestral: 4 vezes");
    expect(rotuloDaRegraComFim({ unidade: "MES", passo: 2, ocorrencias: 6 })).toBe("A cada 2 meses, 6 vezes");
    expect(atalhoDaRegra({ unidade: "MES", passo: 1, ocorrencias: 7 }, ATALHOS_COM_FIM)).toBe(PERSONALIZAR);
    expect(textoRepeticao({ unidade: "SEMANA", passo: 1, ocorrencias: 4 })).toMatch(/4 vezes$/);
  });

  it("as usadas por último vêm primeiro, sem repetir nos atalhos; a personalizada atual entra também", () => {
    const ultimas = [{ unidade: "MES" as const, passo: 2, ocorrencias: 6 }, { unidade: "MES" as const, passo: 1, ocorrencias: 12 }];
    const op = opcoesDeRepeticao(ultimas, { unidade: "SEMANA", passo: 1, ocorrencias: 8 });
    expect(op.filter((o) => o.grupo === "ultimas").map((o) => o.chave)).toEqual(["MES:2:6", "MES:1:12"]);
    expect(op.filter((o) => o.chave === "MES:1:12")).toHaveLength(1);
    expect(op.at(-1)!.chave).toBe("SEMANA:1:8");
  });

  it("guardar e ler as usadas por último (o navegador pode ter lixo)", () => {
    let lista = guardarUltima([], REPETICAO_PADRAO);
    lista = guardarUltima(lista, { unidade: "MES", passo: 3, ocorrencias: 4 });
    lista = guardarUltima(lista, REPETICAO_PADRAO);
    expect(lista.map(chaveDaConfig)).toEqual(["MES:1:12", "MES:3:4"]);
    lista = guardarUltima(guardarUltima(lista, { unidade: "ANO", passo: 1, ocorrencias: 3 }), { unidade: "DIA", passo: 15, ocorrencias: 10 });
    expect(lista).toHaveLength(3);
    expect(lerUltimas(JSON.stringify(lista))).toEqual(lista);
    expect(lerUltimas("{quebrado")).toEqual([]);
    expect(lerUltimas(JSON.stringify([{ unidade: "MES", passo: 1, ocorrencias: 500 }, { unidade: "HORA", passo: 1, ocorrencias: 2 }]))).toEqual([]);
    expect(chaveUltimasRepeticoes("receita")).not.toBe(chaveUltimasRepeticoes("despesa"));
    expect(configDaChave("MES:1:12")).toEqual(REPETICAO_PADRAO);
    expect(configDaChave("CUSTOM")).toBeNull();
  });

  it("a prévia: n/N, vencimento, a descrição com o mês da competência e o valor", () => {
    const p = previaComFim({ ...MENSAL, ocorrencias: 3, descricao: "Locação", valor: 250 });
    expect(p.map((o) => [`${o.numero}/${o.total}`, o.vencimento, o.descricao, o.valor])).toEqual([
      ["1/3", "2027-01-31", "Locação, jan/2027", 250],
      ["2/3", "2027-02-28", "Locação, fev/2027", 250],
      ["3/3", "2027-03-31", "Locação, mar/2027", 250],
    ]);
    expect(avisoRepeticao(12, "receitas")).toBe("12 receitas criadas.");
  });
});

describe("Cobrar sempre no e 1º vencimento andam juntos", () => {
  it("o dia leva o 1º vencimento junto, no mesmo mês; dia 31 em mês curto cai no último dia", () => {
    expect(comum.vencimentoNoDia("2026-12-10", 31)).toBe("2026-12-31");
    expect(comum.vencimentoNoDia("2027-02-05", 31)).toBe("2027-02-28");
    expect(comum.vencimentoNoDia("2028-02-05", 30)).toBe("2028-02-29");
    expect(comum.vencimentoNoDia("2027-04-30", 1)).toBe("2027-04-01");
  });
  it("só mês e ano têm dia de cobrança", () => {
    expect(["DIA", "SEMANA", "MES", "ANO"].map((u) => comum.temDiaDeCobranca(u as comum.Unidade))).toEqual([false, false, true, true]);
  });
});

describe("o rótulo 5/12 da ocorrência", () => {
  const oc = { descricao: "Locação do chiller", recorrenciaNumero: 5, recorrenciaTotal: 12 };
  it("na lista, na gaveta, no boleto e na mensagem ao cliente", () => {
    expect(numeroNoConjunto(oc)).toBe("5/12");
    expect(resumoDoLancamento(oc)).toBe("5/12 - Locação do chiller");
    expect(rotuloNaCobranca(oc)).toBe("Cobrança 5/12");
    expect(mensagemBoletoDaConta(oc, "Não receber após 30 dias")).toBe("Cobrança 5/12. Não receber após 30 dias");
    expect(descricaoParaCobranca(oc)).toBe("Locação do chiller — 5/12");
    expect(camposDoConjunto({ recorrenciaNumero: 5, recorrencia: { ocorrencias: 12 } })).toMatchObject({ recorrenciaNumero: 5, recorrenciaTotal: 12 });
  });
  it("a parcela continua como era", () => {
    const parcela = { descricao: "Obra (2/3)", parcelaNumero: 2, parcelaTotal: 3 };
    expect(rotuloNaCobranca(parcela)).toBe("Parcela 2/3");
    expect(descricaoParaCobranca(parcela)).toBe("Obra (2/3)");
    expect(resumoDoLancamento({ descricao: "Avulsa" })).toBe("Avulsa");
  });
});

describe("o corpo da Nova receita com a repetição", () => {
  it("vai a configuração com o 1º vencimento; a despesa não liga a chave", () => {
    const corpo = corpoDoLancamento("receita", {
      contraparteId: "c1", competencia: "2027-01-15", descricao: " Locação ", valor: 100, categoriaId: "serv", centroCustoId: "",
      codigoReferencia: "", vencimento: "2027-01-31", formaPagamento: "", contaBancariaId: "", nsu: null, observacao: "",
      repeticao: { unidade: "MES", passo: 1, ocorrencias: 12 },
    });
    expect(corpo.repeticao).toEqual({ unidade: "MES", passo: 1, ocorrencias: 12, primeiroVencimento: "2027-01-31" });
    expect(corpo.parcelas).toBeUndefined();
  });
});

describe("o contas a pagar lê as mesmas funções (mudança sem efeito)", () => {
  it("as funções movidas são as mesmas", () => {
    for (const nome of ["passoValido", "textoFrequencia", "diaValido", "competenciaAntes", "rotuloCompetencia", "descricaoDaOcorrencia",
      "horizonteRolante", "competenciasDaRegra", "vencimentoDaOcorrencia", "previaDaRegra", "textoRepeticao"] as const) {
      expect((pagar as Record<string, unknown>)[nome], nome).toBe((comum as Record<string, unknown>)[nome]);
    }
    expect(pagar.atalhoDaRegra({ passoMeses: 1, ocorrencias: null })).toBe(pagar.ATALHOS_REPETICAO.find((a) => a.passoMeses === 1 && !a.ocorrencias)?.id ?? PERSONALIZAR);
    expect(pagar.validarRegra({ descricao: "", diaVencimento: 5, passoMeses: 1, valor: 10, inicioAno: 2027, inicioMes: 1 })).toBe("Descreva a despesa (ex.: Aluguel do galpão).");
  });
});
