/** Caça aos fluxos, rodada 3 (docs/varredura/cacada-fluxos.md, FX-21 a FX-28): as regras puras do ano inteiro. */
import { describe, expect, it } from "vitest";
import { contratoDasLinhas, type LinhaDaFatura } from "@/lib/faturamento/partes-por-contrato";
import { competenciaAtrasada, competenciaDevida } from "@/lib/faturamento/rotina-contratos";
import { competenciaDoAutomatico, rodadaInterrompida, ultimaAoLigar } from "@/lib/faturamento/faturar-mes";
import { vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";
import { diasDeEnvio } from "@/lib/relatorios/agendador";

const br = (dia: string, hora = "08:23") => new Date(`${dia}T${hora}:00-03:00`);

describe("FX-21: a fatura de vários contratos divide pela linha de cada um", () => {
  const item = (descricao: string, valorUnitario: number, quantidade = 1) => ({ servicoId: null, descricao, quantidade, valorUnitario });
  const ct = (id: string, itens: ReturnType<typeof item>[], extra = {}) => ({ id, numero: `CT-${id}`, valorMensal: 0, periodicidade: "MENSAL", nfseReferencia: "ATUAL", itens, ...extra });
  const linha = (descricao: string, valorTotal: number, extra: Partial<LinhaDaFatura> = {}): LinhaDaFatura => ({ descricao, valorTotal, contratoDaOsId: null, deOs: false, deOrcamento: false, ...extra });
  const donos = (l: LinhaDaFatura[], c: ReturnType<typeof ct>[]) => contratoDasLinhas(l, c, 2027, 4);

  it("mesma descrição nos dois contratos: uma linha para cada um, pelo valor", () => {
    const c = [ct("A", [item("Manutenção", 1000)]), ct("B", [item("Manutenção", 2100)])];
    expect(donos([linha("Manutenção", 2100), linha("Manutenção", 1000)], c)).toEqual(["B", "A"]);
    expect(donos([linha("Manutenção", 1000), linha("Manutenção", 1000)], [c[0], ct("B", [item("Manutenção", 1000)])])).toEqual(["A", "B"]);
  });
  it("valor combinado para a parcela ou reajuste posterior: vale a descrição", () => {
    expect(donos([linha("Limpeza", 850), linha("Manutenção", 1000)], [ct("A", [item("Manutenção", 1100)]), ct("B", [item("Limpeza", 900)])])).toEqual(["B", "A"]);
  });
  it("contrato antigo sem itens, OS do contrato, orçamento e linha à mão", () => {
    const c = [ct("A", [], { valorMensal: 500 }), ct("B", [item("Manutenção", 1000)])];
    expect(donos([
      linha("Contrato CT-A — mensalidade", 500), linha("Manutenção", 1000), linha("OS 12 — Troca de placa", 300, { contratoDaOsId: "B", deOs: true }),
      linha("Manutenção", 80, { deOrcamento: true }), linha("Taxa", 10),
    ], c)).toEqual(["A", "B", "B", null, null]);
  });
});

describe("FX-22: Faturar o mês sozinho com a rotina parada no dia", () => {
  const cfg = (ultima: string | null) => ({ auto: true, dia: 5, ultima });
  it("gera no próximo dia em que rodar, no mesmo mês; sem o registro da anterior, só no dia exato", () => {
    expect(competenciaDoAutomatico(cfg("2026-12"), br("2027-02-06"))).toEqual({ ano: 2027, mes: 1 });
    expect(competenciaDoAutomatico(cfg("2026-12"), br("2027-02-04"))).toBeNull();
    expect(competenciaDoAutomatico(cfg("2027-01"), br("2027-02-06"))).toBeNull();
    expect(competenciaDoAutomatico(cfg("2026-11"), br("2027-02-06"))).toBeNull(); // dois meses parada: não despeja
    expect(competenciaDoAutomatico(cfg(null), br("2027-02-06"))).toBeNull();
    expect(competenciaDoAutomatico(cfg("2026-11"), br("2027-01-06"))).toEqual({ ano: 2026, mes: 12 }); // virada do ano
  });
  it("ligar depois do dia não gera o mês; ligar antes deixa a recuperação pronta", () => {
    expect(ultimaAoLigar(5, null, br("2027-02-12"))).toBe("2027-01");
    expect(ultimaAoLigar(5, null, br("2027-02-03"))).toBe("2026-12");
    expect(ultimaAoLigar(20, "2027-01", br("2027-02-12"))).toBe("2027-01"); // já gerou: trocar o dia não gera de novo
  });
  it("rodada interrompida: só a marcada pela rotina, sem resumo e com folga", () => {
    const c = { ultima: "2027-01", em: br("2027-02-05"), resumo: null };
    expect(rodadaInterrompida(c, br("2027-02-05", "08:40"))).toBeNull();
    expect(rodadaInterrompida(c, br("2027-02-06"))).toEqual({ ano: 2027, mes: 1 });
    expect(rodadaInterrompida({ ...c, resumo: { competencia: "2027-01", faturas: 0, total: 0, fora: 0 } }, br("2027-02-06"))).toBeNull();
    expect(rodadaInterrompida({ ...c, em: br("2027-01-05") }, br("2027-02-12"))).toBeNull(); // gravada ao ligar
    expect(rodadaInterrompida(c, br("2027-03-01"))).toBeNull();
  });
});

describe("FX-23: contrato que fatura no fim do mês com a rotina parada", () => {
  const c = (extra = {}) => ({ dataInicio: new Date(Date.UTC(2027, 0, 1)), dataFim: null, periodicidade: "MENSAL", diaFaturamento: 31, diaFixoMes: null, diaVencimento: null, atualizadoEm: br("2027-01-04"), ...extra });
  it("recupera nos primeiros dias do mês seguinte, também na virada do ano", () => {
    expect(competenciaAtrasada(c(), { ano: 2027, mes: 4, dia: 1 })).toEqual({ ano: 2027, mes: 3 });
    expect(competenciaAtrasada(c(), { ano: 2028, mes: 1, dia: 3 })).toEqual({ ano: 2027, mes: 12 });
    expect(competenciaAtrasada(c(), { ano: 2027, mes: 4, dia: 4 })).toBeNull();
    expect(competenciaDevida(c(), { ano: 2027, mes: 4, dia: 1 })).toBeNull();
  });
  it("salvo depois do dia (chave ligada agora), fora da vigência ou dia no meio do mês: nada", () => {
    expect(competenciaAtrasada(c({ atualizadoEm: br("2027-04-01", "00:10") }), { ano: 2027, mes: 4, dia: 1 })).toBeNull();
    expect(competenciaAtrasada(c({ atualizadoEm: br("2027-03-31", "23:50") }), { ano: 2027, mes: 4, dia: 1 })).toEqual({ ano: 2027, mes: 3 });
    expect(competenciaAtrasada(c({ dataInicio: new Date(Date.UTC(2027, 3, 1)) }), { ano: 2027, mes: 4, dia: 1 })).toBeNull();
    expect(competenciaAtrasada(c({ diaFaturamento: 10 }), { ano: 2027, mes: 4, dia: 1 })).toBeNull();
  });
});

describe("FX-25: vencimento do contrato em feriado nacional", () => {
  const venc = (dia: number, mes: number, modo: string) => {
    const d = vencimentoDaCompetencia({ diaFaturamento: 1, diaFixoMes: dia, diaVencimento: null, tipoVencimento: "DIA_FIXO_MES", diasAposVencimento: 0, ajusteFinsDeSemana: modo } as any, 2027, mes);
    return [d.getUTCDate(), d.getUTCMonth() + 1];
  };
  it("21/04 (quarta), 07/09 (terça) e Sexta-feira Santa emendada no fim de semana", () => {
    expect([venc(21, 4, "POSTERGAR"), venc(21, 4, "ADIANTAR"), venc(21, 4, "MANTER")]).toEqual([[22, 4], [20, 4], [21, 4]]);
    expect(venc(7, 9, "POSTERGAR")).toEqual([8, 9]);
    expect([venc(26, 3, "POSTERGAR"), venc(28, 3, "ADIANTAR")]).toEqual([[29, 3], [25, 3]]);
    expect([venc(15, 5, "POSTERGAR"), venc(15, 5, "ADIANTAR")]).toEqual([[17, 5], [14, 5]]); // fim de semana, como sempre foi
  });
});

describe("FX-26: relatório agendado com a rotina parada no dia", () => {
  const mensal = { frequencia: "MENSAL", diaSemana: null, diaMes: 1 };
  it("sai até 3 dias depois; não antes de ter sido salvo", () => {
    expect(diasDeEnvio(mensal, "2027-05-02", "2027-01-04")).toEqual(["2027-05-01"]);
    expect(diasDeEnvio(mensal, "2027-05-05", "2027-01-04")).toEqual([]);
    expect(diasDeEnvio(mensal, "2027-05-02", "2027-05-01")).toEqual([]);
    expect(diasDeEnvio({ frequencia: "DIARIA", diaSemana: null, diaMes: null }, "2027-05-02", "2027-04-30")).toEqual(["2027-05-01", "2027-05-02"]);
  });
});
