/**
 * PMOC B-2 — PLANEJADO × EXECUTADO (regras puras e o PDF).
 *  - a situação de cada execução do cronograma: realizada (equipamento marcado ou OS concluída com ele), atrasada (OS
 *    aberta e a data passou — a da agenda, que pode ter mudado à mão), não realizada (OS cancelada, apagada ou concluída
 *    sem ele, já vencida), cancelada (antes da data: não conta) e prevista;
 *  - o percentual cumprido = realizadas ÷ devidas (arredondado para baixo), por mês, por equipamento e do plano; só a
 *    vigência conta; as OS atrasadas contam uma vez cada;
 *  - o documento: a seção "4. Planejado × executado" (tabela por equipamento e mês, o cumprido, a legenda e as pendências);
 *  - B5: a linha do Painel de Pendências (um plano: o cronograma dele; mais: a lista filtrada) e o filtro da lista.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { textoDoPdf } from "./pmoc-pdf-util";
import type { EstadoCronograma, ExecucaoExistente, ItemCronograma, OsDaExecucao } from "@/lib/pmoc-cronograma";
import {
  cumprimentoDoPlano, diaDaExecucao, equipamentoAtendido, motivoNaoRealizada, resumoDoCumprimento, situacaoDaExecucao, textoPercentual,
} from "@/lib/pmoc-cumprimento";
import { montarCumprimento, montarDocumento, type DadosDocumento, type EquipamentoDoDocumento } from "@/lib/pmoc-documento";
import { gerarPdfDocumento } from "@/lib/pmoc-documento-pdf";
import { itemPendencia, painelDePendencias, type DadosPendencias } from "@/lib/alertas/pendencias";
import { lerFiltrosPmoc } from "@/lib/pmoc";

const HOJE = "2027-03-15";
const AGORA = new Date("2027-03-15T15:00:00.000Z"); // 15/03/2027, 12:00 em Brasília

/** Uma OS do cronograma (abertas por padrão), com os equipamentos e os já atendidos */
const os = (id: string, extra: Partial<OsDaExecucao> = {}): OsDaExecucao => ({
  id, numero: `OS-${id}`, status: "AGENDADA", atividadeId: `a-${id}`, atividadeStatus: "AGENDADA", dataAgendada: null, equipamentoIds: ["q1", "q2"], feitos: [], ...extra,
});
/** Uma execução: item × equipamento × mês, prevista para o dia 25 às 12h de Brasília */
const ex = (equipamentoId: string, periodo: string, o: OsDaExecucao | null, extra: Partial<ExecucaoExistente> = {}): ExecucaoExistente => ({
  id: `x-${equipamentoId}-${periodo}-${extra.cronogramaId ?? "iLeve"}`, cronogramaId: "iLeve", equipamentoId, periodo,
  dataPrevista: `${periodo}-25T15:00:00.000Z`, os: o, ...extra,
});
const VIGENCIA = { dataInicio: "2026-11-12", dataExpiracao: "2027-11-11" };

describe("a situação de cada execução", () => {
  it("realizada: o equipamento marcado como atendido, ou a OS concluída com ele dentro", () => {
    expect(situacaoDaExecucao(ex("q1", "2027-01", os("1", { feitos: ["q1"] })), HOJE)).toBe("REALIZADA");
    // OS ainda aberta, mas o técnico já marcou este equipamento: realizada, mesmo com a data no futuro (adiantada)
    expect(situacaoDaExecucao(ex("q1", "2027-04", os("2", { feitos: ["q1"], status: "EM_ANDAMENTO" })), HOJE)).toBe("REALIZADA");
    expect(situacaoDaExecucao(ex("q1", "2027-01", os("3", { status: "CONCLUIDA" })), HOJE)).toBe("REALIZADA");
    // o OUTRO equipamento foi marcado; este não, e a OS segue aberta com a data passada
    expect(situacaoDaExecucao(ex("q1", "2027-01", os("4", { feitos: ["q2"] })), HOJE)).toBe("ATRASADA");
    expect(equipamentoAtendido(ex("q1", "2027-01", null))).toBe(false);
  });

  it("atrasada x prevista: vale a data da AGENDA (mudada à mão); sem agenda, a prevista; hoje ainda não é atraso", () => {
    expect(situacaoDaExecucao(ex("q1", "2027-02", os("1")), HOJE)).toBe("ATRASADA");
    expect(situacaoDaExecucao(ex("q1", "2027-03", os("1")), HOJE)).toBe("PREVISTA"); // 25/03 ainda vem
    // prevista para 25/02, mas a agenda foi para 20/03: ainda não atrasou
    expect(situacaoDaExecucao(ex("q1", "2027-02", os("1", { dataAgendada: "2027-03-20T12:00:00.000Z" })), HOJE)).toBe("PREVISTA");
    // prevista para 25/03, adiantada à mão para 10/03 e não feita: atrasada
    expect(situacaoDaExecucao(ex("q1", "2027-03", os("1", { dataAgendada: "2027-03-10T12:00:00.000Z" })), HOJE)).toBe("ATRASADA");
    // o dia de hoje (agendada para hoje, 08h) ainda não é atraso
    expect(situacaoDaExecucao(ex("q1", "2027-03", os("1", { dataAgendada: "2027-03-15T11:00:00.000Z" })), HOJE)).toBe("PREVISTA");
    // 23h30 de 14/03 em Brasília é 02h30 de 15/03 em UTC: o dia que conta é o do Brasil (14/03), então atrasou
    expect(diaDaExecucao(ex("q1", "2027-03", os("1", { dataAgendada: "2027-03-15T02:30:00.000Z" })))).toBe("2027-03-14");
    expect(situacaoDaExecucao(ex("q1", "2027-03", os("1", { dataAgendada: "2027-03-15T02:30:00.000Z" })), HOJE)).toBe("ATRASADA");
  });

  it("a visita que já começou não está atrasada, nem pesa no percentual, até concluir", () => {
    const x = ex("q1", "2027-02", os("1", { comecou: true }));
    expect(situacaoDaExecucao(x, HOJE)).toBe("PREVISTA");
    expect(situacaoDaExecucao(ex("q1", "2027-02", os("1")), HOJE)).toBe("ATRASADA");
    expect(cumprimentoDoPlano([x], VIGENCIA, HOJE)).toMatchObject({ osAtrasadas: [], total: { devidas: 0, percentual: null } });
  });

  it("não realizada (vencida) x cancelada (ainda não venceu); concluída sem o equipamento", () => {
    expect(situacaoDaExecucao(ex("q1", "2027-01", os("1", { status: "CANCELADA" })), HOJE)).toBe("NAO_REALIZADA");
    expect(situacaoDaExecucao(ex("q1", "2027-01", null), HOJE)).toBe("NAO_REALIZADA"); // a OS foi apagada
    expect(situacaoDaExecucao(ex("q1", "2027-06", os("1", { status: "CANCELADA" })), HOJE)).toBe("CANCELADA");
    expect(situacaoDaExecucao(ex("q1", "2027-06", null), HOJE)).toBe("CANCELADA");
    // concluída, mas o equipamento foi tirado dela: não foi atendido
    expect(situacaoDaExecucao(ex("q1", "2027-01", os("1", { status: "CONCLUIDA", equipamentoIds: ["q2"] })), HOJE)).toBe("NAO_REALIZADA");
    expect([
      motivoNaoRealizada({ osId: null, osStatus: null }), motivoNaoRealizada({ osId: "1", osStatus: "CANCELADA" }), motivoNaoRealizada({ osId: "1", osStatus: "CONCLUIDA" }),
    ]).toEqual(["OS excluída", "OS cancelada", "OS concluída sem este equipamento"]);
  });

  it("OS concluída com o equipamento marcado como NÃO ATENDIDO (parado): não realizada, com o motivo; feito em outra visita, vale o feito", () => {
    const parado = os("1", { status: "CONCLUIDA", feitos: ["q2"], naoAtendidos: { q1: "Equipamento parado." } });
    expect(situacaoDaExecucao(ex("q1", "2027-01", parado), HOJE)).toBe("NAO_REALIZADA");
    expect(situacaoDaExecucao(ex("q2", "2027-01", parado), HOJE)).toBe("REALIZADA");
    const c = cumprimentoDoPlano([ex("q1", "2027-01", parado), ex("q2", "2027-01", parado)], VIGENCIA, HOJE);
    expect(c.total).toMatchObject({ devidas: 2, realizadas: 1, naoRealizadas: 1, percentual: 50 });
    expect(c.pendencias.map((p) => [p.equipamentoId, p.naoAtendido, motivoNaoRealizada(p)])).toEqual([["q1", "Equipamento parado.", "equipamento não atendido"]]);
    // Voltou noutra visita da mesma OS e atendeu
    expect(situacaoDaExecucao(ex("q1", "2027-01", os("1", { status: "CONCLUIDA", feitos: ["q1"], naoAtendidos: { q1: "Sala fechada." } })), HOJE)).toBe("REALIZADA");
    // OS ainda aberta: segue a data (o técnico pode voltar)
    expect(situacaoDaExecucao(ex("q1", "2027-06", os("1", { naoAtendidos: { q1: "Sala fechada." } })), HOJE)).toBe("PREVISTA");
  });
});

describe("o cumprimento do plano", () => {
  // nov a mar, 2 equipamentos na mesma OS por mês: nov e dez feitos; jan: q1 feito, q2 não (OS concluída sem q2);
  // fev: OS aberta (atrasada, as duas); mar: prevista; abr: cancelada antes da data
  const EXECUCOES = [
    ex("q1", "2026-11", os("n", { status: "CONCLUIDA" })), ex("q2", "2026-11", os("n", { status: "CONCLUIDA" })),
    ex("q1", "2026-12", os("d", { feitos: ["q1", "q2"], status: "CONCLUIDA" })), ex("q2", "2026-12", os("d", { feitos: ["q1", "q2"], status: "CONCLUIDA" })),
    ex("q1", "2027-01", os("j", { status: "CONCLUIDA", equipamentoIds: ["q1"] })), ex("q2", "2027-01", os("j", { status: "CONCLUIDA", equipamentoIds: ["q1"] })),
    ex("q1", "2027-02", os("f")), ex("q2", "2027-02", os("f")),
    ex("q1", "2027-03", os("m")), ex("q2", "2027-03", os("m")),
    ex("q1", "2027-04", os("a", { status: "CANCELADA" })),
  ];

  it("realizadas ÷ devidas, por mês, por equipamento e do plano; a OS atrasada conta uma vez; pendências em ordem", () => {
    const c = cumprimentoDoPlano(EXECUCOES, VIGENCIA, HOJE);
    expect(c.total).toEqual({ devidas: 8, realizadas: 5, atrasadas: 2, naoRealizadas: 1, previstas: 2, percentual: 62 }); // 62,5% → 62%
    expect(Object.fromEntries([...c.porMes].map(([m, n]) => [m, n.percentual]))).toEqual({ "2026-11": 100, "2026-12": 100, "2027-01": 50, "2027-02": 0, "2027-03": null, "2027-04": null });
    expect(Object.fromEntries([...c.porEquipamento].map(([e, n]) => [e, [n.realizadas, n.devidas, n.percentual]]))).toEqual({ q1: [3, 4, 75], q2: [2, 4, 50] });
    expect(c.osAtrasadas).toEqual(["f"]); // 2 equipamentos atrasados, 1 OS
    expect(c.pendencias.map((p) => [p.equipamentoId, p.periodo, p.situacao, p.osNumero])).toEqual([
      ["q2", "2027-01", "NAO_REALIZADA", "OS-j"], ["q1", "2027-02", "ATRASADA", "OS-f"], ["q2", "2027-02", "ATRASADA", "OS-f"],
    ]);
  });

  it("99,5% não vira 100%; nada vencido = sem percentual; só a vigência conta", () => {
    const muitas = Array.from({ length: 200 }, (_, i) => ex(`e${i}`, "2027-01", os(`o${i}`, { status: i ? "CONCLUIDA" : "AGENDADA", equipamentoIds: [`e${i}`] })));
    expect(cumprimentoDoPlano(muitas, VIGENCIA, HOJE).total.percentual).toBe(99);
    expect(cumprimentoDoPlano([ex("q1", "2027-05", os("1"))], VIGENCIA, HOJE).total).toEqual({ devidas: 0, realizadas: 0, atrasadas: 0, naoRealizadas: 0, previstas: 1, percentual: null });
    // a vigência foi encurtada para 31/01: o que ficou depois não é deste plano (nem a OS atrasada de fevereiro)
    const curto = cumprimentoDoPlano(EXECUCOES, { dataInicio: "2026-11-12", dataExpiracao: "2027-01-31" }, HOJE);
    expect([curto.total.devidas, curto.total.percentual, curto.osAtrasadas]).toEqual([6, 83, []]);
    // o plano que começa em dezembro não conta novembro
    expect(cumprimentoDoPlano(EXECUCOES, { dataInicio: "2026-12-01", dataExpiracao: "2027-11-30" }, HOJE).total.devidas).toBe(6);
  });

  it("as frases do documento", () => {
    const c = cumprimentoDoPlano(EXECUCOES, VIGENCIA, HOJE).total;
    expect(resumoDoCumprimento(c, "15/03/2027")).toBe("Até 15/03/2027: 5 de 8 manutenções devidas realizadas (62%); 2 atrasadas e 1 não realizada.");
    expect(resumoDoCumprimento({ ...c, devidas: 1, realizadas: 1, atrasadas: 0, naoRealizadas: 0, percentual: 100 }, "15/03/2027")).toBe("Até 15/03/2027: 1 de 1 manutenção devida realizada (100%).");
    expect(resumoDoCumprimento({ ...c, devidas: 3, realizadas: 2, atrasadas: 1, naoRealizadas: 0, percentual: 66 }, "15/03/2027")).toBe("Até 15/03/2027: 2 de 3 manutenções devidas realizadas (66%); 1 atrasada.");
    expect(resumoDoCumprimento({ devidas: 0, realizadas: 0, atrasadas: 0, naoRealizadas: 0, previstas: 4, percentual: null }, "15/03/2027")).toBe("Até 15/03/2027, nenhuma manutenção do plano venceu ainda.");
    expect([textoPercentual(null), textoPercentual(0), textoPercentual(87)]).toEqual(["—", "0%", "87%"]);
  });
});

/* ───────── o documento ───────── */
const equip = (id: string, extra: Partial<EquipamentoDoDocumento> = {}): EquipamentoDoDocumento => ({
  id, ativo: true, patrimonio: `AC-00${id.slice(1)}`, nome: `Split ${id}`, marca: "LG", modelo: "S4", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit",
  tipoNome: "Split", capacidade: "48000", setor: "Térreo", localizacao: "Recepção", unidadeId: "u1", unidadeNome: "Matriz", ...extra,
});
const LEVE: ItemCronograma = { id: "iLeve", ativo: true, tipoEquipamentoId: null, equipamentoId: null, tipoOsId: "toLeve", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER", criadoEm: "2026-11-01T12:00:00.000Z" };
function dados(execucoes: ExecucaoExistente[], extra: { equipamentos?: EquipamentoDoDocumento[]; geradoEm?: Date } = {}): DadosDocumento {
  const equipamentos = extra.equipamentos ?? [equip("q1"), equip("q2", { patrimonio: "AC-002", nome: "Split UTI 1" })];
  const pmoc = { nome: "PMOC 2027 — Clínica (fictícia)", descricao: null, status: "PUBLICADO", ativo: true, ...VIGENCIA, rtNome: "Eng. Paula (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-FICT", artArquivoNome: null };
  const estado: EstadoCronograma = {
    pmoc: { status: pmoc.status, ativo: pmoc.ativo, dataInicio: pmoc.dataInicio, dataExpiracao: pmoc.dataExpiracao },
    itens: [LEVE], tipos: [{ id: "teSplit", chaveEnum: "AR_CONDICIONADO_SPLIT" }],
    equipamentos: equipamentos.map((e) => ({ id: e.id, ativo: e.ativo, unidadeId: e.unidadeId, tipoEquipamentoId: e.tipoEquipamentoId, tipo: e.tipo })),
    execucoes,
  };
  return {
    empresa: { nome: "Ventura Climatização (fictícia)" }, cliente: { nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null, cpfCnpj: null }, unidade: { nome: "Sede Centro" },
    itens: [{ id: "iLeve", tipoOsNome: "Manutenção Preventiva", tipoEquipamentoNome: null, equipamentoRotulo: null }], atividades: [],
    geradoEm: extra.geradoEm ?? AGORA, pmoc, estado, equipamentos,
  };
}

describe("o documento: planejado × executado", () => {
  const EXECUCOES = [
    ex("q1", "2026-11", os("n", { status: "CONCLUIDA", numero: "OS-101" })), ex("q2", "2026-11", os("n", { status: "CONCLUIDA", numero: "OS-101" })),
    ex("q1", "2026-12", os("d", { feitos: ["q1"], numero: "OS-102" })), ex("q2", "2026-12", os("d", { feitos: ["q1"], numero: "OS-102" })),
    ex("q1", "2027-01", os("j", { status: "CANCELADA", numero: "OS-103" })), ex("q2", "2027-01", null),
    ex("q1", "2027-03", os("m", { numero: "OS-105" })), ex("q2", "2027-03", os("m", { numero: "OS-105" })),
    ex("q1", "2027-04", os("a", { numero: "OS-106" })),
  ];

  it("a tabela vai do início ao mês da emissão; cada célula com a sigla e o dia; o cumprido por equipamento, por mês e do plano", () => {
    const c = montarDocumento(dados(EXECUCOES)).cumprimento!;
    expect(c.meses).toEqual(["2026-11", "2026-12", "2027-01", "2027-03"]); // abril (depois da emissão) e fevereiro (sem execução) ficam de fora
    expect(c.linhas.map((l) => [l.tag, l.descricao, l.celulas.map((x) => (x ? `${x.sigla} ${x.data}` : null)), l.percentual])).toEqual([
      ["AC-001", "Split q1", ["OK 25/11", "OK 25/12", "NÃO 25/01", "PREV 25/03"], "66%"],
      ["AC-002", "Split UTI 1", ["OK 25/11", "ATR 25/12", "NÃO 25/01", "PREV 25/03"], "33%"],
    ]);
    expect(c.totalMes).toEqual(["100%", "50%", "0%", "—"]);
    expect([c.percentual, c.ate, c.resumo]).toEqual(["50%", "15/03/2027", "Até 15/03/2027: 3 de 6 manutenções devidas realizadas (50%); 1 atrasada e 2 não realizadas."]);
    expect(c.pendencias).toEqual([
      { data: "25/12/2026", equipamento: "AC-002 · Split UTI 1", servico: "Manutenção Preventiva", os: "OS-102", situacao: "Atrasada", osHref: null },
      { data: "25/01/2027", equipamento: "AC-001 · Split q1", servico: "Manutenção Preventiva", os: "OS-103", situacao: "Não realizada: OS cancelada", osHref: null },
      { data: "25/01/2027", equipamento: "AC-002 · Split UTI 1", servico: "Manutenção Preventiva", os: "—", situacao: "Não realizada: OS excluída", osHref: null },
    ]);
  });

  it("duas execuções do mesmo equipamento no mês: a célula mostra a pior; equipamento que saiu do plano ainda aparece", () => {
    const duas = [ex("q1", "2027-01", os("1", { status: "CONCLUIDA" })), ex("q1", "2027-01", os("2", { numero: "OS-9" }), { cronogramaId: "iOutro" }), ex("q9", "2027-01", os("3", { status: "CONCLUIDA", equipamentoIds: ["q9"] }))];
    const c = montarCumprimento(dados(duas), (id) => (id === "iOutro" ? "Limpeza química" : "Manutenção Preventiva"))!;
    expect(c.linhas.map((l) => [l.descricao, l.celulas[0]?.sigla, l.percentual])).toEqual([["Split q1", "ATR", "50%"], ["Equipamento retirado do plano", "OK", "100%"]]);
    expect(c.pendencias.map((p) => [p.servico, p.os])).toEqual([["Limpeza química", "OS-9"]]);
    // o retirado vai para o FIM mesmo quando viria primeiro (id "a0" ordena antes de q1 e q2)
    const ordem = montarCumprimento(dados([ex("a0", "2027-01", os("9", { status: "CONCLUIDA", equipamentoIds: ["a0"] })), ex("q2", "2027-01", os("2", { status: "CONCLUIDA" })), ex("q1", "2027-01", os("1", { status: "CONCLUIDA" }))]), () => "x")!;
    expect(ordem.linhas.map((l) => l.tag)).toEqual(["AC-001", "AC-002", "—"]);
  });

  it("sem OS geradas (rascunho): a seção diz que o acompanhamento começa ao publicar; no 1º mês, ainda nada venceu", () => {
    expect(montarDocumento(dados([])).cumprimento).toBeNull();
    const c = montarDocumento(dados([ex("q1", "2026-11", os("1"))], { geradoEm: new Date("2026-11-12T15:00:00.000Z") })).cumprimento!;
    expect([c.meses, c.percentual, c.resumo, c.pendencias]).toEqual([["2026-11"], "—", "Até 12/11/2026, nenhuma manutenção do plano venceu ainda.", []]);
  });

  it("PDF: a seção 4 vem depois do cronograma, com a tabela, o cumprido, a legenda e as pendências", async () => {
    const texto = await textoDoPdf((await gerarPdfDocumento(montarDocumento(dados(EXECUCOES)))).bytes);
    for (const t of [
      "4. Planejado × executado", "Até 15/03/2027: 3 de 6 manutenções devidas realizadas (50%); 1 atrasada e 2 não realizadas.",
      "Cumprido", "Cumprido no mês", "nov/26", "mar/27", "66%", "33%", "OK", "ATR", "NÃO", "PREV",
      "Realizada", "Atrasada (OS aberta, data passou)", "Não realizada", "Cancelada antes da data",
      "Pendências", "Data prevista", "OS-102", "Não realizada: OS cancelada", "Não realizada: OS excluída", "5. Planejamento das atividades",
    ]) expect(texto.replace(/\n/g, " "), t).toContain(t);
    expect(texto.indexOf("3. Cronograma de manutenção")).toBeLessThan(texto.indexOf("4. Planejado × executado"));
    expect(texto.indexOf("4. Planejado × executado")).toBeLessThan(texto.indexOf("5. Planejamento das atividades"));
    // abril é depois da emissão: está no cronograma (seção 3), mas não na tabela do executado (seção 4)
    expect(texto.slice(texto.indexOf("4. Planejado × executado"), texto.indexOf("5. Planejamento das atividades"))).not.toContain("abr/27");
    expect(texto.slice(0, texto.indexOf("4. Planejado × executado"))).toContain("abr/27");
  });

  it("PDF: tudo em dia diz que não há pendência; sem OS geradas, o aviso no lugar da tabela", async () => {
    const emDia = await textoDoPdf((await gerarPdfDocumento(montarDocumento(dados([ex("q1", "2027-01", os("1", { status: "CONCLUIDA" }))])))).bytes);
    expect(emDia).toContain("Nenhuma pendência: todas as manutenções que já venceram foram realizadas.");
    const semOs = await textoDoPdf((await gerarPdfDocumento(montarDocumento(dados([])))).bytes);
    expect(semOs).toContain("O plano ainda não gerou ordens de serviço: o acompanhamento começa quando ele for publicado.");
  });
});

describe("B5: o Painel de Pendências e a lista", () => {
  const BASE = {
    osSemTecnico: 0, osSemTecnicoId: null, atendimentosAtraso: 0, atividadesEsquecidas: 0, atividadeEsquecidaOsId: null, comentariosCampo: 0, comentarioCampoOsId: null,
    pmocsVencendo: 0, orcamentosVencendo: 0, orcamentoVencendoId: null, despesasCampo: 0, estoqueNegativoCampo: 0,
  } satisfies DadosPendencias;
  const com = (pmocOsAtrasadas: number, pmocAtrasadoId: string | null): DadosPendencias => ({ ...BASE, foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0, pmocOsAtrasadas, pmocAtrasadoId } });

  it("a linha 'OS do PMOC atrasadas': um plano abre o cronograma dele; vários, a lista só com os atrasados", () => {
    expect(itemPendencia("pmocOsAtrasadas", com(3, "p1"))).toMatchObject({ rotulo: "OS do PMOC atrasadas", valor: 3, href: "/pmoc/p1?aba=cronograma", tom: "atrasado", icone: "pmoc" });
    expect(itemPendencia("pmocOsAtrasadas", com(5, null)).href).toBe("/pmoc?atrasadas=1");
    // resposta de antes do B-2 (sem o campo): zero, e não aparece
    expect(itemPendencia("pmocOsAtrasadas", BASE).valor).toBe(0);
  });

  it("aparece na Operação só para quem vê PMOC e só com número", () => {
    const escopo = (pmoc: boolean) => new Proxy({}, { get: (_, k) => (k === "pmoc" ? pmoc : false) }) as any;
    expect(painelDePendencias(com(2, null), escopo(true))).toEqual([{ area: "operacao", rotulo: "Operação", itens: [expect.objectContaining({ id: "pmocOsAtrasadas", valor: 2 })] }]);
    expect(painelDePendencias(com(2, null), escopo(false))).toEqual([]);
    expect(painelDePendencias(com(0, null), escopo(true))).toEqual([]);
  });

  it("o filtro da lista 'Só com OS atrasadas' e a lista vazia dele", () => {
    expect(lerFiltrosPmoc({ atrasadas: "1" }).atrasadas).toBe(true);
    expect(lerFiltrosPmoc({}).atrasadas).toBe(false);
    expect(lerFiltrosPmoc({ atrasadas: "0" }).atrasadas).toBe(false); // só "1" liga
  });

  it("a página da lista: as colunas Cumprido e OS atrasadas (também no cartão do celular), com a regra do servidor, e o filtro", () => {
    const f = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/pmoc/page.tsx"), "utf8");
    expect(f).toMatch(/numerosDosPlanos\(pmocs\)/);
    expect(f).toMatch(/if \(f\.atrasadas\) where\.id = \{ in: \(await contarOsPmocAtrasadas\(empresaId\)\)\.planos \}/);
    expect(f).toMatch(/\{ id: "cumprido", titulo: "Cumprido"/);
    expect(f).toMatch(/\{ id: "atrasadas", titulo: "OS atrasadas"/);
    // o filtro foi para o painel do cabeçalho padrão (components/pmoc/topo-lista-pmoc.tsx)
    expect(readFileSync(path.resolve(__dirname, "../../components/pmoc/topo-lista-pmoc.tsx"), "utf8")).toMatch(/<FiltroCanceladosUrl navegar=\{navegar\} param="atrasadas" rotulo="Só com OS atrasadas" \/>/);
    expect(f.slice(f.indexOf("data-cartoes"), f.indexOf("TabelaProUrl", f.indexOf("data-cartoes")))).toMatch(/data-cumprimento-card/);
    // o painel e o sino pedem a mesma contagem, inteira: o número do sino é o total da tela (lib/alertas/resumo)
    expect(readFileSync(path.resolve(__dirname, "../../app/(dashboard)/pendencias/page.tsx"), "utf8")).toMatch(/painel: true/);
    expect(readFileSync(path.resolve(__dirname, "../../app/api/alertas/route.ts"), "utf8")).toMatch(/painel: true/);
  });
});
