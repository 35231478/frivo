/**
 * PJ4.2b — as 5 decisões do motor de comissões, nas regras PURAS (sem banco). Os mesmos números, pelas rotas e no
 * PostgreSQL real, estão em `pj42b-comissoes-pg.test.ts`.
 *  1. base da fração por recebimento: com a venda TODA faturada, o total faturado (receber tudo libera 100%);
 *  2. reativar o orçamento cancelado: as comissões dele ficam "substituídas"; o já liberado passa para as novas;
 *  3. o mês das comissões em Brasília: dia civil (recebimento) e instante (aprovação, conclusão, emissão) à parte;
 *  4. equipamento vinculado à OS depois: só a comissão ainda PREVISTA é refeita;
 *  5. regra "enquanto ativo" desativada (só servidor: veja o teste em PostgreSQL).
 */
import { describe, expect, it } from "vitest";
import {
  antesDoDia, ateOFimDaCompetencia, baseDaFracao, competenciaDaData, dentroDaCompetencia, fimDaCompetencia, fracaoEmitidaNoPeriodo, fracaoRecebida,
  fracaoRecebidaNoPeriodo, inicioDaCompetencia, liberacaoPorMes, ultimaEmissaoNoPeriodo, vendaTodaFaturada,
} from "@/lib/comissoes/regras";
import { competenciaDe, inicioDoCiclo } from "@/lib/comissoes/contrato";
import { refazerPrevista } from "@/lib/comissoes/executor-server";
import { comissoesDaUnidade, unidadesDaOs, type LinhaOs, type Participante } from "@/lib/comissoes/executor";
import { PAPEL_REATIVADA, PAPEL_SUBSTITUIDO, ehSubstituida, repassarDaReativacao, MOTIVO_REATIVADA_ENTRA, MOTIVO_REATIVADA_SAI } from "@/lib/comissoes/servidor";

const d = (iso: string) => new Date(iso);

describe("Decisão 1 — a base da fração por recebimento", () => {
  it("toda faturada: fatura cheia, medição de contrato/manual ou parciais que somam 100%", () => {
    expect(vendaTodaFaturada([])).toBe(false);
    expect(vendaTodaFaturada([{ avulsa: true, faturaParcial: false }])).toBe(true); // a fatura cheia (pela OS ou pelo orçamento)
    expect(vendaTodaFaturada([{ avulsa: false, faturaParcial: false }])).toBe(true); // medição de contrato/manual
    expect(vendaTodaFaturada([{ avulsa: true, faturaParcial: true, percentualFaturado: 50 }])).toBe(false);
    expect(vendaTodaFaturada([{ avulsa: true, faturaParcial: true, percentualFaturado: 40 }, { avulsa: true, faturaParcial: true, percentualFaturado: 60 }])).toBe(true);
    expect(vendaTodaFaturada([33.33, 33.33, 33.34].map((p) => ({ avulsa: true, faturaParcial: true, percentualFaturado: p })))).toBe(true);
  });

  it("ISS no orçamento e fatura pela OS sem ISS: R$ 10.200 vendidos, R$ 10.000 faturados e recebidos → 100%", () => {
    const faturas = [{ daVenda: 10000, aCobrar: 10000, recebido: 10000 }];
    // Antes: 10.000 ÷ 10.200 = 98,04% (nunca libera tudo)
    expect(fracaoRecebida(faturas, 10200)).toBeCloseTo(0.98039, 4);
    const base = baseDaFracao(10200, { todaFaturada: true, faturado: 10000 });
    expect(base).toBe(10000);
    expect(fracaoRecebida(faturas, base)).toBe(1);
    // Metade recebida: 5.000 ÷ 10.000 = 50%
    expect(fracaoRecebida([{ daVenda: 10000, aCobrar: 10000, recebido: 5000 }], base)).toBe(0.5);
  });

  it("enquanto não está toda faturada, segue o total da venda; faturar a mais nunca baixa a fração", () => {
    expect(baseDaFracao(10200, { todaFaturada: false, faturado: 5100 })).toBe(10200);
    expect(fracaoRecebida([{ daVenda: 5100, aCobrar: 5100, recebido: 5100 }], baseDaFracao(10200, { todaFaturada: false, faturado: 5100 }))).toBe(0.5);
    // Fatura de 12.000 (adicional cobrado na OS) para uma venda de 10.000: a base fica 10.000 (como era)
    expect(baseDaFracao(10000, { todaFaturada: true, faturado: 12000 })).toBe(10000);
    expect(baseDaFracao(0, { todaFaturada: true, faturado: 500 })).toBe(0);
    expect(baseDaFracao(1000, { todaFaturada: true, faturado: 0 })).toBe(1000);
  });

  it("a liberação por mês usa a mesma base: R$ 510 de comissão, 10.000 faturados, entra metade em cada mês", () => {
    // 510 × 5.000/10.000 = 255 em outubro; 255 em novembro
    const r = liberacaoPorMes({ valorComissao: 510, totalVenda: 10000, jaLiberado: 0, valor: 510, entradas: [{ data: d("2026-10-20T00:00:00Z"), valor: 5000 }, { data: d("2026-11-05T00:00:00Z"), valor: 5000 }], reserva: d("2026-11-05T00:00:00Z") });
    expect(r.map((x) => [competenciaDaData(x.data), x.valor])).toEqual([["2026-10", 255], ["2026-11", 255]]);
  });
});

describe("Decisão 2 — reativar o orçamento cancelado: o já liberado passa para a comissão nova", () => {
  const ant = (id: string, usuarioId = "u1") => ({ id, usuarioId, papel: PAPEL_REATIVADA });
  const nova = (id: string, usuarioId = "u1") => ({ id, usuarioId, papel: "VENDEDOR" });

  it("os papéis substituídos (troca de vendedor e reativação) ficam fora; o vendedor não", () => {
    expect([PAPEL_SUBSTITUIDO, PAPEL_REATIVADA, "VENDEDOR", "EXECUTOR"].map(ehSubstituida)).toEqual([true, true, false, false]);
  });

  it("antiga com R$ 200 liberados; a nova já deve 200 → passa tudo (−200 na antiga, +200 na nova, no mesmo dia)", () => {
    const ja = new Map([["a", 200], ["n", 0]]);
    const r = repassarDaReativacao("e1", [ant("a"), nova("n")], ja, () => 200, d("2026-11-10T15:00:00Z"));
    expect(r.map((l) => [l.comissaoId, l.valor, l.motivo])).toEqual([["a", -200, MOTIVO_REATIVADA_SAI], ["n", 200, MOTIVO_REATIVADA_ENTRA]]);
    expect([ja.get("a"), ja.get("n")]).toEqual([0, 200]);
  });

  it("a nova deve só 100 → passa 100; os outros 100 ficam na antiga (nada estornado) e passam quando a nova dever", () => {
    const ja = new Map([["a", 200], ["n", 0]]);
    expect(repassarDaReativacao("e1", [ant("a"), nova("n")], ja, () => 100, d("2026-11-10T15:00:00Z")).map((l) => l.valor)).toEqual([-100, 100]);
    expect([ja.get("a"), ja.get("n")]).toEqual([100, 100]);
    // Depois entra o resto do dinheiro: a nova deve 600 → os 100 que faltavam passam
    expect(repassarDaReativacao("e1", [ant("a"), nova("n")], ja, () => 600, d("2026-11-20T15:00:00Z")).map((l) => l.valor)).toEqual([-100, 100]);
    expect([ja.get("a"), ja.get("n")]).toEqual([0, 200]);
  });

  it("duas antigas e duas novas: consome na ordem; outra pessoa não recebe o repasse", () => {
    const ja = new Map([["a1", 50], ["a2", 30], ["n1", 0], ["n2", 0], ["x", 0]]);
    const alvo = new Map([["n1", 60], ["n2", 100], ["x", 500]]);
    const r = repassarDaReativacao("e1", [ant("a1"), ant("a2"), nova("n1"), nova("n2"), nova("x", "u2")], ja, (c) => alvo.get(c.id) ?? 0, d("2026-11-10T15:00:00Z"));
    // n1 deve 60: 50 da a1 + 10 da a2; n2 deve 100: os 20 que sobraram da a2
    expect(r.map((l) => [l.comissaoId, l.valor])).toEqual([["a1", -50], ["n1", 50], ["a2", -10], ["n1", 10], ["a2", -20], ["n2", 20]]);
    expect(ja.get("x")).toBe(0);
  });

  it("a comissão nova de OUTRA pessoa (mesmo vindo antes) não pega o já liberado da antiga", () => {
    // A antiga é do u1 (200 liberados); a do u2 nasceu antes da nova do u1 e deve 500: o repasse vai só para a do u1
    const ja = new Map([["a", 200], ["x", 0], ["n", 0]]);
    const alvo = new Map([["x", 500], ["n", 100]]);
    const r = repassarDaReativacao("e1", [ant("a"), nova("x", "u2"), nova("n")], ja, (c) => alvo.get(c.id) ?? 0, d("2026-11-10T15:00:00Z"));
    expect(r.map((l) => [l.comissaoId, l.usuarioId, l.valor])).toEqual([["a", "u1", -100], ["n", "u1", 100]]);
    expect([ja.get("a"), ja.get("x"), ja.get("n")]).toEqual([100, 0, 100]);
  });

  it("nada liberado na antiga (o cancelamento já estornou a da aprovação): nenhum repasse", () => {
    expect(repassarDaReativacao("e1", [ant("a"), nova("n")], new Map([["a", 0], ["n", 0]]), () => 600, new Date())).toEqual([]);
  });
});

describe("Decisão 3 — o mês das comissões em Brasília (dia civil e instante à parte)", () => {
  it("as quatro viradas de mês", () => {
    // INSTANTE 31/10 23:30 em Brasília = 01/11 02:30 UTC → outubro
    expect(competenciaDaData(d("2026-11-01T02:30:00Z"))).toBe("2026-10");
    // DIA CIVIL 01/11 (gravado à meia-noite UTC) → novembro (não volta para outubro)
    expect(competenciaDaData(d("2026-11-01T00:00:00Z"))).toBe("2026-11");
    // INSTANTE 01/11 00:30 em Brasília = 01/11 03:30 UTC → novembro
    expect(competenciaDaData(d("2026-11-01T03:30:00Z"))).toBe("2026-11");
    // DIA CIVIL 31/10 → outubro
    expect(competenciaDaData(d("2026-10-31T00:00:00Z"))).toBe("2026-10");
    // A virada do ano: 31/12 22:00 em Brasília (01/01 01:00 UTC) ainda é dezembro
    expect(competenciaDaData(d("2027-01-01T01:00:00Z"))).toBe("2026-12");
  });

  it("o filtro do banco 'até o fim do mês': o instante até 03:00 UTC do dia 1º, menos a meia-noite UTC (o dia civil 1º)", () => {
    const f = ateOFimDaCompetencia("2026-10");
    expect(f.lt.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(f.not.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    const entra = (x: Date) => x < f.lt && x.getTime() !== f.not.getTime();
    expect([d("2026-11-01T02:30:00Z"), d("2026-11-01T00:00:00Z"), d("2026-11-01T03:30:00Z"), d("2026-10-31T00:00:00Z")].map(entra)).toEqual([true, false, false, true]);
    // "dentro do mês" de novembro: o dia civil 1º (meia-noite) entra; o instante de 31/10 23:30 em Brasília não
    const [faixa, dia1] = dentroDaCompetencia("2026-11");
    const dentro = (x: Date) => (x >= faixa.gte && x < faixa.lt && x.getTime() !== faixa.not.getTime()) || x.getTime() === dia1.equals.getTime();
    expect([d("2026-11-01T02:30:00Z"), d("2026-11-01T00:00:00Z"), d("2026-11-01T03:30:00Z"), d("2026-10-31T00:00:00Z"), d("2026-12-01T00:00:00Z"), d("2026-12-01T02:59:00Z")].map(dentro))
      .toEqual([false, true, true, false, false, true]);
  });

  it("a liberação por recebimento repartida pelos meses: o recebimento do dia 1º fica no mês dele", () => {
    // R$ 100 de comissão, venda de R$ 1.000: 500 entram em 31/10 (dia civil) e 500 em 01/11 (dia civil) → 50 + 50
    const r = liberacaoPorMes({ valorComissao: 100, totalVenda: 1000, jaLiberado: 0, valor: 100, entradas: [{ data: d("2026-10-31T00:00:00Z"), valor: 500 }, { data: d("2026-11-01T00:00:00Z"), valor: 500 }], reserva: new Date() });
    expect(r.map((x) => [competenciaDaData(x.data), x.valor])).toEqual([["2026-10", 50], ["2026-11", 50]]);
  });

  it("a liberação por mês agrupa pelo mês em Brasília também a entrada com hora (dado antigo: 31/10 23:30 em Brasília)", () => {
    // 500 em 31/10 (dia civil) e 500 às 23:30 de 31/10 em Brasília (01/11 02:30 UTC): os dois são de outubro → 100 num lançamento só
    // (em UTC, a 2ª iria para novembro e o mês de outubro ficaria só com 50)
    const r = liberacaoPorMes({ valorComissao: 100, totalVenda: 1000, jaLiberado: 0, valor: 100, entradas: [{ data: d("2026-10-31T00:00:00Z"), valor: 500 }, { data: d("2026-11-01T02:30:00Z"), valor: 500 }], reserva: new Date() });
    expect(r.map((x) => [x.data.toISOString(), x.valor])).toEqual([["2026-11-01T02:30:00.000Z", 100]]);
    expect(competenciaDaData(r[0].data)).toBe("2026-10");
  });

  it("o relatório por recebimento e por emissão pelo dia em Brasília", () => {
    const out = [inicioDaCompetencia("2026-10"), fimDaCompetencia("2026-10")] as const;
    const nov = [inicioDaCompetencia("2026-11"), fimDaCompetencia("2026-11")] as const;
    // Recebimento do dia 1º/11 (dia civil) é de novembro
    const entradas = [{ data: d("2026-10-31T00:00:00Z"), valor: 300 }, { data: d("2026-11-01T00:00:00Z"), valor: 700 }];
    expect(fracaoRecebidaNoPeriodo(entradas, 1000, ...out)).toBeCloseTo(0.3);
    expect(fracaoRecebidaNoPeriodo(entradas, 1000, ...nov)).toBeCloseTo(0.7);
    // Fatura emitida às 23:30 de 31/10 em Brasília (01/11 02:30 UTC) é de outubro; a de 01/11 00:30 (03:30 UTC), de novembro
    const fs = [{ cancelada: false, emitidaEm: d("2026-11-01T02:30:00Z"), daVenda: 400 }, { cancelada: false, emitidaEm: d("2026-11-01T03:30:00Z"), daVenda: 600 }];
    expect(fracaoEmitidaNoPeriodo(fs, 1000, ...out)).toBeCloseTo(0.4);
    expect(fracaoEmitidaNoPeriodo(fs, 1000, ...nov)).toBeCloseTo(0.6);
    expect(ultimaEmissaoNoPeriodo(fs, ...out)?.toISOString()).toBe("2026-11-01T02:30:00.000Z");
    expect(antesDoDia(d("2026-11-01T02:30:00Z"), nov[0])).toBe(true);
    expect(antesDoDia(d("2026-11-01T00:00:00Z"), nov[0])).toBe(false);
  });

  it("contrato: o fechamento às 23:30 de 31/10 em Brasília abre o ciclo em outubro; o início em dia civil 01/11, em novembro", () => {
    expect(competenciaDe(d("2026-11-01T02:30:00Z"))).toBe("2026-10");
    expect(inicioDoCiclo({ renovacao: false, dataInicio: d("2026-10-01T00:00:00Z"), agora: d("2026-11-01T02:30:00Z") })).toBe("2026-10");
    expect(inicioDoCiclo({ renovacao: false, dataInicio: d("2026-11-01T00:00:00Z"), agora: d("2026-11-01T02:30:00Z") })).toBe("2026-11");
    expect(inicioDoCiclo({ renovacao: true, dataInicio: d("2026-01-01T00:00:00Z"), agora: d("2026-11-01T03:30:00Z") })).toBe("2026-11");
  });
});

describe("Decisão 4 — equipamento vinculado depois: refaz só a PREVISTA, com a regra congelada", () => {
  const linha: LinhaOs = { id: "l1", tipo: "SERVICO", servicoId: "s1", categoria: null, descricao: "Limpeza", quantidade: 1, valorTotal: 3000, custo: null };
  const regra = { id: "r1", quemTipo: "TODOS" as const, papel: "EXECUTOR" as const, sobreTipo: "TODOS_SERVICOS" as const, base: "PERC_VENDA" as const, valor: 10, divisao: "IGUAL" as const };
  const joao: Participante = { usuarioId: "uJ", tecnicoId: "tJ", cargoId: null, nome: "João" };

  it("R$ 3.000 a 10%: com 2 vinculados a unidade vale 150; com 3, 100 — e 3 × 100 = 300 (100% da linha)", () => {
    const [u2] = unidadesDaOs([linha], 2, [{ atividadeId: "a1", equipamentoId: "q1" }]);
    expect(comissoesDaUnidade(u2, [joao], [regra], false)[0].valor).toBe(150);
    const u3 = unidadesDaOs([linha], 3, ["q1", "q2", "q3"].map((equipamentoId) => ({ atividadeId: "a1", equipamentoId })));
    expect(u3.map((u) => comissoesDaUnidade(u, [joao], [regra], false)[0].valor)).toEqual([100, 100, 100]);
  });

  it("refaz quando a mesma regra dá outro número; regra trocada (ou taxa diferente) não mexe", () => {
    const existente = { regraId: "r1", base: "PERC_VENDA", taxa: 10, valor: 150, baseValor: 1500, parte: 1, divisao: "IGUAL", quantidade: 1 };
    const desejada = { regraId: "r1", base: "PERC_VENDA", taxa: 10, valor: 100, baseValor: 1000, parte: 1, divisao: "IGUAL", quantidade: 1 };
    expect(refazerPrevista(existente, desejada)).toBe(true);
    expect(refazerPrevista(existente, { ...desejada, valor: 150, baseValor: 1500 })).toBe(false); // nada mudou
    expect(refazerPrevista(existente, { ...desejada, regraId: "r2" })).toBe(false);
    expect(refazerPrevista(existente, { ...desejada, taxa: 12 })).toBe(false);
    expect(refazerPrevista({ ...existente, regraId: null }, desejada)).toBe(false);
    // Entrou um segundo técnico na atividade: a parte cai de 1 para 0,5 → refaz
    expect(refazerPrevista(existente, { ...desejada, valor: 75, baseValor: 1500, parte: 0.5 })).toBe(true);
  });
});
