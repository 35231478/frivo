/**
 * Projetos / obras (O-4, PR B): as regras PURAS da medição (lib/projetos/medicao.ts). Contas feitas à mão nos comentários.
 * O banco e as rotas estão em projetos-medicoes-pg. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  acumuladoAtual, aprovacaoLinkSchema, cancelarMedicaoSchema, fracaoDaEtapa, configMedicaoSchema, contaNoAcumulado, erroDaLinha, mensagemMedicao, msgPassaDe100,
  percentualDe, periodoSugerido, podeAprovarMedicao, podeCancelarMedicao, podeEditarMedicao, podeEnviarMedicao, podeExcluirMedicao, podeRecusarMedicao,
  quantidadeDoPercentual, quantidadeProposta, recusaSchema, saldoLinha, salvarMedicaoSchema, SITUACOES_MEDICAO, textoPeriodo, valorContratadoLinha,
  valorPeriodoLinha, valoresDaMedicao, vencimentoDaMedicao, DIAS_VENCIMENTO_PADRAO, podeFaturarMedicao, descricaoContaMedicao, descricaoContaRetencao,
  retencaoALiberar, temMedicaoAEmitir, diasAguardandoAprovacao, diasEntre, retem,
} from "@/lib/projetos/medicao";
import { origemComLink } from "@/lib/financeiro/conta-receber-gestao";

const sp = (s: string) => s.replace(/ /g, " ");
const L = (q: number, vu: number, anterior: number, periodo: number) => ({ quantidadeContratada: q, valorUnitario: vu, quantidadeAnterior: anterior, quantidadePeriodo: periodo });

describe("a linha da medição", () => {
  it("o valor do período sai do acumulado: 3 un × 33,3333 medidas 1 + 2 fecham R$ 100,00, não 99,99", () => {
    // 1ª: r2(33,3333 × 1) − 0 = 33,33; 2ª: r2(33,3333 × 3 = 99,9999) − r2(33,3333 × 1) = 100,00 − 33,33 = 66,67
    expect(valorPeriodoLinha(L(3, 33.3333, 0, 1))).toBe(33.33);
    expect(valorPeriodoLinha(L(3, 33.3333, 1, 2))).toBe(66.67);
    expect(33.33 + 66.67).toBeCloseTo(valorContratadoLinha(L(3, 33.3333, 0, 0)), 10);
    // três vezes 1 un: 33,33 + 33,34 + 33,33 = 100,00
    expect([valorPeriodoLinha(L(3, 33.3333, 0, 1)), valorPeriodoLinha(L(3, 33.3333, 1, 1)), valorPeriodoLinha(L(3, 33.3333, 2, 1))]).toEqual([33.33, 33.34, 33.33]);
  });
  it("acumulado, saldo e percentual; o % do período vira quantidade (4 casas)", () => {
    expect(acumuladoAtual(L(120, 250, 48, 72))).toBe(120);
    expect(saldoLinha(L(120, 250, 48, 30))).toBe(42);
    expect(percentualDe(48, 120)).toBe(40);
    expect(percentualDe(1, 3)).toBe(33.33);
    expect(percentualDe(5, 0)).toBe(0);
    expect(quantidadeDoPercentual(33.33, 3)).toBe(0.9999);
    expect(quantidadeDoPercentual(25, 120)).toBe(30);
  });
  it("nunca passa de 100%: o acumulado acima do contratado é erro, com o saldo na mensagem; exatamente 100% passa", () => {
    expect(erroDaLinha({ ...L(120, 250, 48, 72), unidade: "m" })).toBeNull();
    expect(sp(erroDaLinha({ ...L(120, 250, 48, 72.01), unidade: "m" })!)).toBe("Passa de 100% do item: o saldo é 72 m.");
    expect(sp(msgPassaDe100({ quantidadeContratada: 3, quantidadeAnterior: 3 }, "un"))).toBe("Passa de 100% do item: o saldo é 0 un.");
    expect(erroDaLinha(L(10, 1, 0, -1))).toBe("Quantidade inválida. Confira o campo.");
    expect(erroDaLinha(L(10, 1, 0, Number.NaN))).toBe("Quantidade inválida. Confira o campo.");
  });
});

describe("a proposta do período", () => {
  it("o executado até o fim do período menos o já medido, entre 0 e o saldo; sem etapa, 0", () => {
    expect(quantidadeProposta({ quantidadeContratada: 120, quantidadeAnterior: 0 }, 0.4)).toBe(48);
    expect(quantidadeProposta({ quantidadeContratada: 120, quantidadeAnterior: 48 }, 1)).toBe(72);
    // medido além do executado: nada a propor (nunca negativo)
    expect(quantidadeProposta({ quantidadeContratada: 120, quantidadeAnterior: 60 }, 0.4)).toBe(0);
    // fração acima de 1 fica no saldo
    expect(quantidadeProposta({ quantidadeContratada: 10, quantidadeAnterior: 5 }, 1.5)).toBe(5);
    expect(quantidadeProposta({ quantidadeContratada: 10, quantidadeAnterior: 0 }, null)).toBe(0);
  });
  it("a fração da etapa é EXATA (o avanço da tela arredonda o % a uma casa): 150 de 180 m propõe 150 m, não 149,94", () => {
    const x = (quantidadeExecutada: number, osConcluidas = 0, osTotal = 0) => ({ quantidadeExecutada, osConcluidas, osTotal });
    expect(quantidadeProposta({ quantidadeContratada: 180, quantidadeAnterior: 0 }, fracaoDaEtapa({ avancoManual: null, quantidadePrevista: 180 }, x(150)))).toBe(150);
    expect(quantidadeProposta({ quantidadeContratada: 180, quantidadeAnterior: 100 }, fracaoDaEtapa({ avancoManual: null, quantidadePrevista: 180 }, x(150)))).toBe(50);
    // 1 de 3 OS: 10 un × 1/3 = 3,3333
    expect(quantidadeProposta({ quantidadeContratada: 10, quantidadeAnterior: 0 }, fracaoDaEtapa({ avancoManual: null, quantidadePrevista: null }, x(0, 1, 3)))).toBe(3.3333);
    // a ordem: o ajuste manual ganha; executado acima do previsto fica em 1; sem OS nem quantidade, 0
    expect(fracaoDaEtapa({ avancoManual: 25, quantidadePrevista: 180 }, x(150))).toBe(0.25);
    expect(fracaoDaEtapa({ avancoManual: null, quantidadePrevista: 100 }, x(130))).toBe(1);
    expect(fracaoDaEtapa({ avancoManual: null, quantidadePrevista: null }, undefined)).toBe(0);
    expect(fracaoDaEtapa({ avancoManual: null, quantidadePrevista: 0 }, x(0, 2, 2))).toBe(1);
  });
});

describe("os valores da medição", () => {
  const base = { plano: "MISTO", entrada: 30000, valorFechado: 100000, retencaoPercentual: 5 };
  it("Misto: desconto proporcional da entrada sobre o valor fechado; retenção sobre o bruto menos o desconto", () => {
    // bruto 46.950; desconto 30.000 × 46.950 ÷ 100.000 = 14.085; retenção 5% de 32.865 = 1.643,25; líquido 31.221,75
    expect(valoresDaMedicao({ ...base, brutoLinhas: [12000, 0, 34950], brutoAnterior: 0, descontoAnterior: 0 }))
      .toEqual({ valorBruto: 46950, descontoEntrada: 14085, retencaoPercentual: 5, retencaoValor: 1643.25, valorLiquido: 31221.75 });
  });
  it("o desconto é acumulado: a última medição fecha EXATAMENTE a entrada, sem centavo sobrando", () => {
    // anteriores: bruto 64.983,33, descontado 19.495; agora 35.016,67 → alvo min(30.000, 30.000) − 19.495 = 10.505
    const v = valoresDaMedicao({ ...base, brutoLinhas: [66.67, 34950], brutoAnterior: 64983.33, descontoAnterior: 19495 });
    expect(v).toEqual({ valorBruto: 35016.67, descontoEntrada: 10505, retencaoPercentual: 5, retencaoValor: 1225.58, valorLiquido: 23286.09 });
    expect(19495 + v.descontoEntrada).toBe(30000);
  });
  it("arredondamento: 30.000 × 46.983,33 ÷ 100.000 = 14.094,999 → 14.095,00; 5% de 32.888,33 = 1.644,4165 → 1.644,42", () => {
    expect(valoresDaMedicao({ ...base, brutoLinhas: [12000, 33.33, 34950], brutoAnterior: 0, descontoAnterior: 0 }))
      .toEqual({ valorBruto: 46983.33, descontoEntrada: 14095, retencaoPercentual: 5, retencaoValor: 1644.42, valorLiquido: 31243.91 });
  });
  it("o desconto nunca passa do bruto nem fica negativo; a entrada já descontada não desconta mais", () => {
    // entrada grande (90.000) num bruto de 1.000: alvo 900 → desconto 900 (cabe); já descontado mais que o alvo → 0
    expect(valoresDaMedicao({ ...base, entrada: 90000, brutoLinhas: [1000], brutoAnterior: 0, descontoAnterior: 0 }).descontoEntrada).toBe(900);
    expect(valoresDaMedicao({ ...base, brutoLinhas: [1000], brutoAnterior: 0, descontoAnterior: 5000 }).descontoEntrada).toBe(0);
    expect(valoresDaMedicao({ ...base, brutoLinhas: [1000], brutoAnterior: 99000, descontoAnterior: 30000 }).descontoEntrada).toBe(0);
    // entrada maior que o valor fechado: o alvo para na entrada e o desconto, no bruto
    expect(valoresDaMedicao({ ...base, entrada: 200000, brutoLinhas: [1000], brutoAnterior: 0, descontoAnterior: 0 }).descontoEntrada).toBe(1000);
  });
  it("fora do Misto, sem entrada ou sem valor fechado: sem desconto; retenção desligada (null ou 0): sem retenção", () => {
    const so = { brutoLinhas: [1000], brutoAnterior: 0, descontoAnterior: 0 };
    expect(valoresDaMedicao({ ...so, plano: "MEDICAO", entrada: 30000, valorFechado: 100000, retencaoPercentual: null }))
      .toEqual({ valorBruto: 1000, descontoEntrada: 0, retencaoPercentual: null, retencaoValor: 0, valorLiquido: 1000 });
    expect(valoresDaMedicao({ ...so, plano: "MISTO", entrada: 0, valorFechado: 100000, retencaoPercentual: 0 }).retencaoPercentual).toBeNull();
    expect(valoresDaMedicao({ ...so, plano: "MISTO", entrada: 30000, valorFechado: null, retencaoPercentual: null }).descontoEntrada).toBe(0);
    // retenção de 10% sobre 1.000: 100,00
    expect(valoresDaMedicao({ ...so, plano: "MEDICAO", entrada: 0, valorFechado: 100000, retencaoPercentual: 10 })).toMatchObject({ retencaoValor: 100, valorLiquido: 900 });
  });
});

describe("as situações", () => {
  const quais = (f: (s: string) => boolean) => SITUACOES_MEDICAO.filter(f);
  it("editar e excluir só o rascunho; enviar e aprovar rascunho ou enviada; recusar só a enviada; cancelar até faturada", () => {
    expect(quais(podeEditarMedicao)).toEqual(["RASCUNHO"]);
    expect(quais(podeExcluirMedicao)).toEqual(["RASCUNHO"]);
    expect(quais(podeEnviarMedicao)).toEqual(["RASCUNHO", "ENVIADA"]);
    expect(quais(podeAprovarMedicao)).toEqual(["RASCUNHO", "ENVIADA"]);
    expect(quais(podeRecusarMedicao)).toEqual(["ENVIADA"]);
    expect(quais(podeCancelarMedicao)).toEqual(["RASCUNHO", "ENVIADA", "APROVADA", "FATURADA"]);
    expect(quais(contaNoAcumulado)).toEqual(["RASCUNHO", "ENVIADA", "APROVADA", "FATURADA", "RECEBIDA"]);
  });
});

describe("o período sugerido", () => {
  it("mensal até o fim do mês; quinzenal 15 dias; por etapa até hoje; nunca depois de hoje", () => {
    expect(periodoSugerido({ ultimoFim: "2027-01-31", inicioObra: "2027-01-01", periodicidade: "MENSAL", hoje: "2027-03-10" })).toEqual({ inicio: "2027-02-01", fim: "2027-02-28" });
    expect(periodoSugerido({ ultimoFim: null, inicioObra: "2027-01-10", periodicidade: null, hoje: "2027-03-10" })).toEqual({ inicio: "2027-01-10", fim: "2027-01-31" });
    expect(periodoSugerido({ ultimoFim: "2027-01-15", inicioObra: null, periodicidade: "QUINZENAL", hoje: "2027-03-10" })).toEqual({ inicio: "2027-01-16", fim: "2027-01-30" });
    expect(periodoSugerido({ ultimoFim: "2027-01-31", inicioObra: null, periodicidade: "ETAPA", hoje: "2027-02-20" })).toEqual({ inicio: "2027-02-01", fim: "2027-02-20" });
    expect(periodoSugerido({ ultimoFim: "2027-02-28", inicioObra: null, periodicidade: "MENSAL", hoje: "2027-03-10" })).toEqual({ inicio: "2027-03-01", fim: "2027-03-10" });
    // sem medição nem início: o primeiro dia do mês de hoje; a última medição terminou hoje: o fim não fica antes do início
    expect(periodoSugerido({ ultimoFim: null, inicioObra: null, periodicidade: "MENSAL", hoje: "2027-03-10" })).toEqual({ inicio: "2027-03-01", fim: "2027-03-10" });
    expect(periodoSugerido({ ultimoFim: "2027-03-10", inicioObra: null, periodicidade: "MENSAL", hoje: "2027-03-10" })).toEqual({ inicio: "2027-03-11", fim: "2027-03-11" });
  });
});

describe("o que a tela manda", () => {
  it("a quantidade aceita vírgula e vazio (0); negativa é erro na linha; o fim antes do início, no campo", () => {
    const r = salvarMedicaoSchema.safeParse({ periodoInicio: "2027-02-01", periodoFim: "2027-02-28", linhas: [{ id: "a", quantidadePeriodo: "1,5" }, { id: "b", quantidadePeriodo: "" }] });
    expect(r.success && r.data.linhas).toEqual([{ id: "a", quantidadePeriodo: 1.5 }, { id: "b", quantidadePeriodo: 0 }]);
    const neg = salvarMedicaoSchema.safeParse({ periodoInicio: "2027-02-01", periodoFim: "2027-02-28", linhas: [{ id: "a", quantidadePeriodo: "-1" }] });
    expect(!neg.success && neg.error.issues[0]).toMatchObject({ path: ["linhas", 0, "quantidadePeriodo"], message: "Quantidade inválida. Confira o campo." });
    const fim = salvarMedicaoSchema.safeParse({ periodoInicio: "2027-02-01", periodoFim: "2027-01-31", linhas: [] });
    expect(!fim.success && fim.error.issues[0]).toMatchObject({ path: ["periodoFim"], message: "O fim não pode ser antes do início. Confira as datas." });
  });
  it("a configuração: a retenção ligada pede de 0,01% a 99,99%; desligada ignora o %; os dias de 0 a 365", () => {
    const ok = (d: Record<string, unknown>) => configMedicaoSchema.safeParse({ periodicidade: "MENSAL", ...d });
    expect(ok({ retencao: true, retencaoPercentual: "5,5" }).data).toMatchObject({ retencao: true, retencaoPercentual: 5.5 });
    expect(ok({ retencao: true, retencaoPercentual: "100" }).error?.issues[0]).toMatchObject({ path: ["retencaoPercentual"], message: "A retenção vai de 0,01% a 99,99%." });
    expect(ok({ retencao: true, retencaoPercentual: "0" }).success).toBe(false);
    expect(ok({ retencao: true, retencaoPercentual: "abc" }).success).toBe(false);
    expect(ok({ retencao: false, retencaoPercentual: "abc" }).success).toBe(true);
    expect(ok({ diasVencimento: "0" }).data?.diasVencimento).toBe(0);
    expect(ok({ diasVencimento: "365" }).data?.diasVencimento).toBe(365);
    expect(ok({ diasVencimento: "366" }).error?.issues[0].message).toBe("Informe de 0 a 365 dias.");
    expect(ok({ diasVencimento: "2,5" }).success).toBe(false);
    expect(ok({ periodicidade: "ANUAL" }).error?.issues[0].message).toBe("Escolha a periodicidade.");
  });
  it("a aprovação pelo link: nome com 3 letras; a assinatura só se for imagem; a recusa e o cancelamento pedem o motivo", () => {
    expect(aprovacaoLinkSchema.safeParse({ nome: "  Ma " }).error?.issues[0].message).toBe("Informe o nome de quem aprova.");
    expect(aprovacaoLinkSchema.parse({ nome: " Marta ", documento: "  ", assinaturaUrl: "javascript:alert(1)" })).toEqual({ nome: "Marta", documento: null, assinaturaUrl: null });
    // SEG-24: a assinatura é conferida pelos bytes (um PNG de verdade; "ABCDEFGHIJ" em base64 já não passa)
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    expect(aprovacaoLinkSchema.parse({ nome: "Marta", assinaturaUrl: png }).assinaturaUrl).toBe(png);
    expect(recusaSchema.safeParse({ motivo: "ok" }).error?.issues[0].message).toBe("Informe o motivo da recusa.");
    expect(recusaSchema.parse({ motivo: " Falta o duto " })).toEqual({ nome: null, motivo: "Falta o duto" });
    expect(cancelarMedicaoSchema.safeParse({}).error?.issues[0].message).toBe("Informe o motivo do cancelamento.");
  });
  it("a mensagem do envio: a obra, o período, o valor a faturar e o link", () => {
    expect(sp(mensagemMedicao({ obra: "OBR-7 Sede (fictícia)", numero: 2, periodo: textoPeriodo("2027-02-01", "2027-02-28"), valor: 11970, url: "https://app.exemplo/obra/medicao/tok", empresa: "Ventura (fictícia)" })))
      .toBe("Olá.\n\nSegue a medição 2 da obra OBR-7 Sede (fictícia) (período 01/02/2027 a 28/02/2027), no valor de R$ 11.970,00, para conferência e aprovação:\nhttps://app.exemplo/obra/medicao/tok\n\nAtenciosamente,\nVentura (fictícia)");
  });
});

describe("PR C: a conta a receber, a retenção e as pendências", () => {
  it("o vencimento: o dia da aprovação mais os dias da obra (vazio = 30), virando o mês e o ano", () => {
    expect(vencimentoDaMedicao("2027-02-03", 10)).toBe("2027-02-13");
    expect(vencimentoDaMedicao("2027-02-03", 0)).toBe("2027-02-03");
    expect(vencimentoDaMedicao("2027-01-31", null)).toBe("2027-03-02");
    expect(DIAS_VENCIMENTO_PADRAO).toBe(30);
    expect(vencimentoDaMedicao("2027-12-20", 15)).toBe("2028-01-04");
  });
  it("faturar só a aprovada; a descrição das contas; o retido a liberar nunca negativo", () => {
    expect(SITUACOES_MEDICAO.filter(podeFaturarMedicao)).toEqual(["APROVADA"]);
    const obra = { numero: "OBR-7", titulo: "Sede (fictícia)" };
    expect(sp(descricaoContaMedicao(3, "MATERIAIS", obra))).toBe("Medição 3 (materiais e equipamentos) — OBR-7 Sede (fictícia)");
    expect(sp(descricaoContaMedicao(3, null, obra))).toBe("Medição 3 — OBR-7 Sede (fictícia)");
    expect(sp(descricaoContaRetencao("SERVICO", obra))).toBe("Liberação da retenção (serviços) — OBR-7 Sede (fictícia)");
    expect(descricaoContaMedicao(1, null, { numero: "OBR-1", titulo: "x".repeat(400) }).length).toBe(300);
    // retido 2.273,25 − liberado 1.643,25 = 630,00
    expect(retencaoALiberar(2273.25, 1643.25)).toBe(630);
    expect(retencaoALiberar(1643.25, 2273.25)).toBe(0);
    // retida de fato só depois da aprovação
    expect(SITUACOES_MEDICAO.filter(retem)).toEqual(["APROVADA", "FATURADA", "RECEBIDA"]);
  });
  it("medição a emitir: mensal quando o mês fechou; quinzenal após 15 dias; por etapa quando uma etapa terminou; nunca com rascunho ou sem saldo", () => {
    const p = { periodicidade: "MENSAL", ultimoFim: "2027-01-31", inicioObra: "2027-01-01", hoje: "2027-02-28", temRascunho: false, saldo: 1000, etapaConcluidaSemMedir: false };
    expect(temMedicaoAEmitir(p)).toBe(false);                       // fevereiro fecha em 28/02
    expect(temMedicaoAEmitir({ ...p, hoje: "2027-03-01" })).toBe(true);
    expect(temMedicaoAEmitir({ ...p, ultimoFim: null, hoje: "2027-02-01" })).toBe(true);   // desde o início da obra
    expect(temMedicaoAEmitir({ ...p, ultimoFim: null, inicioObra: null })).toBe(false);
    expect(temMedicaoAEmitir({ ...p, ultimoFim: null, inicioObra: "2027-03-05" })).toBe(false); // obra ainda não começou
    expect(temMedicaoAEmitir({ ...p, periodicidade: null, hoje: "2027-03-01" })).toBe(true);    // vazio = mensal
    expect(temMedicaoAEmitir({ ...p, periodicidade: "QUINZENAL", hoje: "2027-02-15" })).toBe(false);
    expect(temMedicaoAEmitir({ ...p, periodicidade: "QUINZENAL", hoje: "2027-02-16" })).toBe(true);
    expect(temMedicaoAEmitir({ ...p, periodicidade: "ETAPA", hoje: "2027-12-31" })).toBe(false);
    expect(temMedicaoAEmitir({ ...p, periodicidade: "ETAPA", etapaConcluidaSemMedir: true })).toBe(true);
    expect(temMedicaoAEmitir({ ...p, hoje: "2027-03-01", temRascunho: true })).toBe(false);
    expect(temMedicaoAEmitir({ ...p, hoje: "2027-03-01", saldo: 0.009 })).toBe(false);
    expect(temMedicaoAEmitir({ ...p, hoje: "2027-03-01", saldo: 0.01 })).toBe(true);
  });
  it("aguardando aprovação: só a enviada, há MAIS que os dias da obra", () => {
    const p = { situacao: "ENVIADA", enviadaDia: "2027-02-01", hoje: "2027-02-08", diasAlerta: 7 };
    expect(diasAguardandoAprovacao(p)).toBeNull();
    expect(diasAguardandoAprovacao({ ...p, hoje: "2027-02-09" })).toBe(8);
    expect(diasAguardandoAprovacao({ ...p, hoje: "2027-02-09", situacao: "APROVADA" })).toBeNull();
    expect(diasAguardandoAprovacao({ ...p, enviadaDia: null })).toBeNull();
    expect(diasEntre("2027-02-27", "2027-03-02")).toBe(3);
  });
  it("a origem no contas a receber: a medição da obra abre a medição; a retenção e o plano abrem a obra", () => {
    expect(origemComLink({ projetoId: "p1", projetoNumero: "OBR-7", projetoMedicaoId: "m3", projetoMedicaoNumero: 3 })).toEqual({ rotulo: "Medição 3 · Obra OBR-7", href: "/projetos/p1?aba=medicoes&medicao=m3" });
    expect(origemComLink({ projetoId: "p1", projetoNumero: "OBR-7", projetoRetencao: true })).toEqual({ rotulo: "Retenção · Obra OBR-7", href: "/projetos/p1?aba=medicoes" });
    expect(origemComLink({ projetoId: "p1", projetoNumero: "OBR-7" })).toEqual({ rotulo: "Obra OBR-7", href: "/projetos/p1?aba=financeiro" });
  });
});
