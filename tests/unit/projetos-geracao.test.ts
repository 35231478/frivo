/**
 * Projetos / obras (O-1, PR B) — as regras puras de gerar as OS das etapas (lib/projetos/geracao): os dias pela frequência
 * e pelos dias de trabalho, nunca no passado, a chave que torna a geração idempotente, a prévia, o reagendamento (mover,
 * criar e cancelar só o que não começou; a data mudada à mão fica) e as futuras não iniciadas. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  diaPermitido, feriadosNasEtapas, futurasNaoIniciadas, gerarSchema, naoIniciada, planejarEtapa, planoDeGeracao, planoReagendar, quantidadeSchema, segundaDaSemana,
  vincularSchema, type EtapaParaGerar, type OsExistente,
} from "@/lib/projetos/geracao";

const UTEIS = { incluiSabado: false, incluiDomingo: false };
const etapa = (extra: Partial<EtapaParaGerar> = {}): EtapaParaGerar => ({ id: "e1", nome: "Instalação", dataInicio: "2026-12-01", dataFim: "2026-12-14", frequenciaOs: "DIARIA", tipoOsId: "to1", ...extra });
const existente = (extra: Partial<OsExistente> & { dia?: string; status?: string; atividade?: string; feitos?: number } = {}): OsExistente => {
  const { dia = "2026-12-03", status = "AGENDADA", atividade = "AGENDADA", feitos = 0, ...resto } = extra;
  return {
    vinculoId: "v1", etapaId: "e1", chave: `D:${dia}`, origem: "GERADA", dataPrevista: dia,
    os: { id: "os1", numero: "OS-10", status, atividadeId: "a1", atividadeStatus: atividade, dia, feitos }, ...resto,
  };
};

describe("os dias de trabalho", () => {
  it("segunda a sexta sempre; sábado e domingo só quando a programação inclui", () => {
    expect(diaPermitido("2026-12-04", UTEIS)).toBe(true); // sexta
    expect(diaPermitido("2026-12-05", UTEIS)).toBe(false); // sábado
    expect(diaPermitido("2026-12-05", { incluiSabado: true, incluiDomingo: false })).toBe(true);
    expect(diaPermitido("2026-12-06", { incluiSabado: true, incluiDomingo: false })).toBe(false); // domingo
    expect(diaPermitido("2026-12-06", { incluiSabado: false, incluiDomingo: true })).toBe(true);
    expect(segundaDaSemana("2026-12-06")).toBe("2026-11-30");
    expect(segundaDaSemana("2026-12-07")).toBe("2026-12-07");
  });
});

describe("planejar a etapa", () => {
  it("uma OS por dia útil, só de hoje em diante, com a chave do dia", () => {
    const p = planejarEtapa(etapa(), UTEIS, "2026-12-03");
    expect(p.problema).toBeNull();
    expect(p.os.map((o) => o.dia)).toEqual(["2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14"]);
    expect(p.os[0]).toEqual({ etapaId: "e1", chave: "D:2026-12-03", dia: "2026-12-03", prazo: "2026-12-03" });
    expect(planejarEtapa(etapa(), { incluiSabado: true, incluiDomingo: true }, "2026-12-01").os).toHaveLength(14);
  });
  it("uma OS por semana: o primeiro dia de trabalho da semana (ou de hoje), prazo no último; a chave é a segunda-feira", () => {
    const p = planejarEtapa(etapa({ frequenciaOs: "SEMANAL", dataInicio: "2026-12-02", dataFim: "2026-12-16" }), UTEIS, "2026-12-03");
    expect(p.os).toEqual([
      { etapaId: "e1", chave: "S:2026-11-30", dia: "2026-12-03", prazo: "2026-12-04" },
      { etapaId: "e1", chave: "S:2026-12-07", dia: "2026-12-07", prazo: "2026-12-11" },
      { etapaId: "e1", chave: "S:2026-12-14", dia: "2026-12-14", prazo: "2026-12-16" },
    ]);
  });
  it("uma OS só para o período: no primeiro dia de trabalho (de hoje em diante), prazo no último", () => {
    expect(planejarEtapa(etapa({ frequenciaOs: "UNICA", dataInicio: "2026-12-05" }), UTEIS, "2026-11-29").os).toEqual([{ etapaId: "e1", chave: "U", dia: "2026-12-07", prazo: "2026-12-14" }]);
    expect(planejarEtapa(etapa({ frequenciaOs: "UNICA" }), UTEIS, "2026-12-10").os[0].dia).toBe("2026-12-10");
  });
  it("sem período, sem tipo de OS ou com o período passado, não gera e diz por quê", () => {
    expect(planejarEtapa(etapa({ dataFim: null }), UTEIS, "2026-12-01")).toEqual({ os: [], problema: "Sem período" });
    expect(planejarEtapa(etapa({ tipoOsId: null }), UTEIS, "2026-12-01")).toEqual({ os: [], problema: "Sem tipo de OS" });
    expect(planejarEtapa(etapa(), UTEIS, "2026-12-15")).toEqual({ os: [], problema: "Período já passou" });
  });
});

describe("gerar é idempotente", () => {
  it("só cria a chave que ainda não existe; a prévia diz quantas novas e quantas já geradas", () => {
    const e = etapa({ dataFim: "2026-12-04" });
    const primeira = planoDeGeracao([e], UTEIS, [], "2026-12-01");
    expect(primeira.criar.map((o) => o.chave)).toEqual(["D:2026-12-01", "D:2026-12-02", "D:2026-12-03", "D:2026-12-04"]);
    expect(primeira.previa).toEqual([{ etapaId: "e1", nome: "Instalação", novas: 4, jaGeradas: 0, primeira: "2026-12-01", ultima: "2026-12-04", problema: null }]);
    const ja = primeira.criar.map((o) => ({ etapaId: o.etapaId, chave: o.chave }));
    const segunda = planoDeGeracao([e], UTEIS, ja, "2026-12-01");
    expect(segunda.criar).toEqual([]);
    expect(segunda.previa[0]).toMatchObject({ novas: 0, jaGeradas: 4 });
    // A chave liberada (cancelamento pela obra) volta a ser gerada; a OS ligada à mão (sem chave) não conta
    expect(planoDeGeracao([e], UTEIS, [...ja.slice(1), { etapaId: "e1", chave: null }], "2026-12-01").criar.map((o) => o.dia)).toEqual(["2026-12-01"]);
  });
});

describe("o que ainda não começou", () => {
  it("aberta ou agendada, a atividade agendada, sem equipamento feito, de hoje em diante", () => {
    expect(naoIniciada(existente(), "2026-12-01")).toBe(true);
    expect(naoIniciada(existente({ status: "EM_ANDAMENTO" }), "2026-12-01")).toBe(false);
    expect(naoIniciada(existente({ atividade: "EM_ANDAMENTO" }), "2026-12-01")).toBe(false);
    expect(naoIniciada(existente({ feitos: 1 }), "2026-12-01")).toBe(false);
    expect(naoIniciada(existente({ dia: "2026-11-30" }), "2026-12-01")).toBe(false);
    expect(naoIniciada(existente({ os: null }), "2026-12-01")).toBe(false);
  });
  it("as futuras da obra (ou de uma etapa) em ordem de data", () => {
    const l = futurasNaoIniciadas([
      existente({ vinculoId: "v2", dia: "2026-12-05", os: { id: "o2", numero: "OS-12", status: "AGENDADA", atividadeId: "a2", atividadeStatus: "AGENDADA", dia: "2026-12-05", feitos: 0 } }),
      existente(),
      existente({ vinculoId: "v3", etapaId: "e2", os: { id: "o3", numero: "OS-13", status: "CONCLUIDA", atividadeId: "a3", atividadeStatus: "CONCLUIDA", dia: "2026-12-06", feitos: 1 } }),
    ], "2026-12-01");
    expect(l.map((x) => x.numero)).toEqual(["OS-10", "OS-12"]);
    expect(futurasNaoIniciadas([existente()], "2026-12-01", "e2")).toEqual([]);
  });
});

describe("reagendar pelas etapas", () => {
  it("encurtar o período cancela o que sobrou; estender cria; a iniciada e a ligada à mão nunca mudam", () => {
    const ex = [
      existente({ vinculoId: "v1", dia: "2026-12-03" }),
      existente({ vinculoId: "v2", dia: "2026-12-04", os: { id: "o2", numero: "OS-11", status: "AGENDADA", atividadeId: "a2", atividadeStatus: "AGENDADA", dia: "2026-12-04", feitos: 0 } }),
      existente({ vinculoId: "v3", dia: "2026-12-07", os: { id: "o3", numero: "OS-12", status: "EM_ANDAMENTO", atividadeId: "a3", atividadeStatus: "EM_ANDAMENTO", dia: "2026-12-07", feitos: 0 } }),
      { vinculoId: "v9", etapaId: "e1", chave: null, origem: "VINCULADA", dataPrevista: null, os: { id: "o9", numero: "OS-99", status: "AGENDADA", atividadeId: "a9", atividadeStatus: "AGENDADA", dia: "2026-12-20", feitos: 0 } } as OsExistente,
    ];
    const p = planoReagendar([etapa({ dataInicio: "2026-12-03", dataFim: "2026-12-03" })], UTEIS, ex, "2026-12-01");
    expect(p.cancelar.map((c) => c.numero)).toEqual(["OS-11"]);
    expect(p.criar).toEqual([]);
    const q = planoReagendar([etapa({ dataInicio: "2026-12-03", dataFim: "2026-12-08" })], UTEIS, ex.slice(0, 2), "2026-12-01");
    expect(q.criar.map((o) => o.dia)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(q.cancelar).toEqual([]);
  });
  it("tirar o sábado cancela a OS do sábado; a semana que mudou de dia move a OS (se ninguém mudou a data à mão)", () => {
    const sab = existente({ vinculoId: "vs", chave: "D:2026-12-05", dia: "2026-12-05", os: { id: "os", numero: "OS-20", status: "AGENDADA", atividadeId: "as", atividadeStatus: "AGENDADA", dia: "2026-12-05", feitos: 0 } });
    expect(planoReagendar([etapa({ dataFim: "2026-12-05" })], UTEIS, [sab], "2026-12-01").cancelar.map((c) => c.numero)).toEqual(["OS-20"]);
    const semana = existente({ vinculoId: "vw", chave: "S:2026-11-30", dia: "2026-12-01", os: { id: "ow", numero: "OS-30", status: "AGENDADA", atividadeId: "aw", atividadeStatus: "AGENDADA", dia: "2026-12-01", feitos: 0 } });
    const movida = planoReagendar([etapa({ frequenciaOs: "SEMANAL", dataInicio: "2026-12-02", dataFim: "2026-12-04" })], UTEIS, [semana], "2026-12-01");
    expect(movida.mover).toEqual([{ vinculoId: "vw", osId: "ow", numero: "OS-30", atividadeId: "aw", de: "2026-12-01", para: "2026-12-02", prazo: "2026-12-04" }]);
    // A data mudada à mão (o dia da OS não é mais o que a geração marcou) fica como a pessoa escolheu
    const mao = { ...semana, dataPrevista: "2026-11-30" };
    expect(planoReagendar([etapa({ frequenciaOs: "SEMANAL", dataInicio: "2026-12-02", dataFim: "2026-12-04" })], UTEIS, [mao], "2026-12-01")).toMatchObject({ mover: [], mantidas: ["OS-30"] });
  });
  it("a OS de uma etapa que não está entre as reagendadas não é tocada", () => {
    expect(planoReagendar([], UTEIS, [existente()], "2026-12-01")).toEqual({ criar: [], mover: [], cancelar: [], mantidas: [] });
  });
});

describe("feriado não é dia de trabalho da obra", () => {
  // Natal e Ano Novo caem em sexta; 28/12 a 04/01 atravessa o ano
  const COM = { ...UTEIS, ehFeriado: (d: string) => d === "2026-12-25" || d === "2027-01-01" };
  it("diária: o feriado não ganha OS, e a prévia diz quais saíram", () => {
    const e = etapa({ dataInicio: "2026-12-28", dataFim: "2027-01-05" });
    expect(planejarEtapa(e, COM, "2026-12-01").os.map((o) => o.dia)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-04", "2027-01-05"]);
    expect(feriadosNasEtapas([e, e], COM, "2026-12-01")).toEqual(["2027-01-01"]);
    expect(feriadosNasEtapas([e], COM, "2027-01-02")).toEqual([]); // já passou
    expect(feriadosNasEtapas([e], UTEIS, "2026-12-01")).toEqual([]);
  });
  it("única e semanal: o dia marcado e o prazo pulam o feriado", () => {
    expect(planejarEtapa(etapa({ frequenciaOs: "UNICA", dataInicio: "2027-01-01", dataFim: "2027-01-08" }), COM, "2026-12-01").os[0]).toMatchObject({ dia: "2027-01-04", prazo: "2027-01-08" });
    expect(planejarEtapa(etapa({ frequenciaOs: "SEMANAL", dataInicio: "2026-12-21", dataFim: "2026-12-25" }), COM, "2026-12-01").os[0]).toMatchObject({ dia: "2026-12-21", prazo: "2026-12-24" });
  });
  it("o feriado que cai em dia já fora do trabalho não aparece na prévia", () => {
    expect(feriadosNasEtapas([etapa({ dataInicio: "2027-05-01", dataFim: "2027-05-03" })], { ...UTEIS, ehFeriado: (d) => d === "2027-05-01" }, "2026-12-01")).toEqual([]);
  });
  it("etapa só com feriado ou fim de semana diz que falta dia de trabalho, e não que já passou", () => {
    expect(planejarEtapa(etapa({ dataInicio: "2027-01-01", dataFim: "2027-01-03" }), COM, "2026-12-01")).toEqual({ os: [], problema: "Sem dia de trabalho no período" });
  });
  it("reagendar tira do feriado a OS que ainda não começou", () => {
    const x = existente({ vinculoId: "vf", chave: "D:2027-01-01", dia: "2027-01-01", os: { id: "of", numero: "OS-40", status: "AGENDADA", atividadeId: "af", atividadeStatus: "AGENDADA", dia: "2027-01-01", feitos: 0 } });
    expect(planoReagendar([etapa({ dataInicio: "2026-12-31", dataFim: "2027-01-04" })], COM, [x], "2026-12-01").cancelar.map((c) => c.numero)).toEqual(["OS-40"]);
  });
});

describe("os pedidos das telas", () => {
  it("gerar pede ao menos uma etapa e a frequência válida; a quantidade é positiva ou vazia; ligar pede o número", () => {
    expect(gerarSchema.safeParse({ etapas: [], incluiSabado: false, incluiDomingo: false }).success).toBe(false);
    expect(gerarSchema.parse({ etapas: [{ id: "e1", frequenciaOs: "SEMANAL", tipoOsId: "" }], incluiSabado: true, incluiDomingo: false })).toMatchObject({ confirmar: false, etapas: [{ tipoOsId: null, tecnicoId: null }] });
    expect(gerarSchema.safeParse({ etapas: [{ id: "e1", frequenciaOs: "MENSAL" }], incluiSabado: false, incluiDomingo: false }).success).toBe(false);
    expect(quantidadeSchema.parse({ quantidadeExecutada: "3" }).quantidadeExecutada).toBe(3);
    expect(quantidadeSchema.parse({ quantidadeExecutada: "" }).quantidadeExecutada).toBeNull();
    expect(quantidadeSchema.safeParse({ quantidadeExecutada: -1 }).success).toBe(false);
    const v = vincularSchema.safeParse({ numero: " " });
    expect(!v.success && v.error.issues[0].path).toEqual(["numero"]);
  });
});
