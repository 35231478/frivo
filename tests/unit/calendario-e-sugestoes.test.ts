/**
 * CALENDÁRIO (anotações de 01/12) — as regras puras:
 *  - a visita "sem horário": o cartão, o app do técnico e o balão não mostram o meio-dia do gerador;
 *  - a SUGESTÃO DE HORÁRIO: o primeiro horário livre do técnico no expediente, com o deslocamento;
 *  - a SUGESTÃO DE PRAZO: a média das OS concluídas do tipo (≥ 3), senão o padrão do tipo, senão nada;
 *  - a data prevista que acompanha as visitas (a última não cancelada).
 */
import { describe, expect, it } from "vitest";
import { ROTULO_SEM_HORARIO, posicaoNoCalendario, textoDaHora } from "@/lib/calendario/grid";
import { horaMarcada, ordenarDoDia } from "@/lib/tecnico/cartao";
import { DURACAO_PADRAO_MIN, minutosDeDeslocamento, sugerirHorario } from "@/lib/calendario/sugestao-horario";
import { AMOSTRAS_MIN, diasCorridos, mediaDeExecucao, somarDiasIso, sugerirPrazo } from "@/lib/os/sugestao-prazo";
import { ultimaVisita } from "@/lib/os/visitas";
import { JORNADA_PADRAO } from "@/lib/atendimento/prazo";

const MEIO_DIA = "2026-11-17T15:00:00.000Z"; // 12:00 de Brasília — o instante que o PMOC grava
const h = (hh: number, mm = 0) => hh * 60 + mm;
const EXP = { inicio: h(8), fim: h(18) };
// Dois pontos fictícios a ~10 km um do outro (linha reta) e um no mesmo lugar
const A = { lat: -22.9, lng: -47.06 }, B = { lat: -22.81, lng: -47.06 };

describe("Visita 'sem horário' — nunca '12:00'", () => {
  it("o calendário: o dia da visita, sem hora; a hora marcada continua aparecendo", () => {
    expect(posicaoNoCalendario(MEIO_DIA, true, true)).toEqual({ chave: "2026-11-17", hora: null });
    expect(posicaoNoCalendario(MEIO_DIA, true)).toEqual({ chave: "2026-11-17", hora: "12:00" });
    expect(posicaoNoCalendario("2026-11-17T00:00:00.000Z", false, true)).toEqual({ chave: "2026-11-17", hora: null });
  });

  it("o texto: a hora ou 'sem horário' (um texto só para o cartão, a lista e o balão)", () => {
    expect(textoDaHora("08:30")).toBe("08:30");
    expect(textoDaHora(null)).toBe(ROTULO_SEM_HORARIO);
    expect(textoDaHora("")).toBe("sem horário");
  });

  it("o app do técnico: sem horário vai para o fim do dia", () => {
    expect(horaMarcada(MEIO_DIA)).toBe("12:00");
    expect(horaMarcada(MEIO_DIA, true)).toBeNull();
    const dia = ordenarDoDia([
      { dataAgendada: MEIO_DIA, hora: horaMarcada(MEIO_DIA, true), osNumero: "OS-1" },
      { dataAgendada: "2026-11-17T17:00:00.000Z", hora: "14:00", osNumero: "OS-2" },
    ]);
    expect(dia.map((x) => x.osNumero)).toEqual(["OS-2", "OS-1"]);
  });
});

describe("Sugestão de horário — o primeiro horário livre no expediente", () => {
  it("dia livre: o começo do expediente", () => {
    const s = sugerirHorario({ expediente: EXP, visitas: [] })!;
    expect(s.hora).toBe("08:00");
    expect(s.motivo).toBe("primeiro horário livre do técnico no expediente (08:00–18:00)");
  });

  it("dia sem expediente (domingo na jornada padrão) ou expediente inválido: nada", () => {
    expect(sugerirHorario({ expediente: JORNADA_PADRAO[0], visitas: [] })).toBeNull();
    expect(sugerirHorario({ expediente: { inicio: h(10), fim: h(9) }, visitas: [] })).toBeNull();
  });

  it("pula as visitas do técnico: depois do fim da que ocupa a manhã (sem duração = 60 min)", () => {
    expect(DURACAO_PADRAO_MIN).toBe(60);
    const s = sugerirHorario({ expediente: EXP, visitas: [{ inicioMin: h(8) }, { inicioMin: h(9), duracaoMin: 90 }] })!;
    expect(s.hora).toBe("10:30");
  });

  it("cabe no buraco entre duas visitas só se couber a duração inteira", () => {
    const visitas = [{ inicioMin: h(8), duracaoMin: 60 }, { inicioMin: h(9, 30), duracaoMin: 60 }];
    expect(sugerirHorario({ expediente: EXP, visitas, duracaoMin: 30 })!.hora).toBe("09:00");
    expect(sugerirHorario({ expediente: EXP, visitas, duracaoMin: 45 })!.hora).toBe("10:30");
  });

  it("deslocamento: a distância em linha reta a 30 km/h, arredondada para cima de 15 em 15 min", () => {
    expect(minutosDeDeslocamento(A, B)).toBe(30); // ~10 km a 30 km/h = 20 min → 30
    expect(minutosDeDeslocamento(A, B, 60)).toBe(15); // ~10 min → 15
  });

  it("sem coordenada de um dos lados, não há deslocamento (e o motivo não fala nele)", () => {
    expect(minutosDeDeslocamento(A, null)).toBe(0);
    expect(minutosDeDeslocamento(A, { lat: null, lng: null })).toBe(0);
    expect(minutosDeDeslocamento(A, { lat: 0, lng: 0 })).toBe(0);
    expect(minutosDeDeslocamento(A, A)).toBe(0);
    const s = sugerirHorario({ expediente: EXP, visitas: [{ inicioMin: h(8), duracaoMin: 60, local: A }] })!;
    expect(s.hora).toBe("09:00");
    expect(s.motivo).not.toContain("deslocamento");
  });

  it("com coordenadas: a visita começa depois da anterior + o deslocamento, e cabe antes da seguinte com a volta", () => {
    const d = minutosDeDeslocamento(A, B);
    const s = sugerirHorario({ expediente: EXP, local: B, visitas: [{ inicioMin: h(8), duracaoMin: 60, local: A }] })!;
    expect(s.inicioMin).toBe(h(9) + d);
    expect(s.deslocamentoMin).toBe(d);
    expect(s.motivo).toContain(`+${d} min de deslocamento desde a visita anterior`);
    // a seguinte às 11:00 noutro lugar: precisa sobrar o caminho até lá
    const apertado = sugerirHorario({ expediente: EXP, local: B, visitas: [{ inicioMin: h(8), duracaoMin: 60, local: A }, { inicioMin: h(9) + d + 60, duracaoMin: 60, local: A }] })!;
    expect(apertado.inicioMin).toBeGreaterThan(h(9) + d + 60);
  });

  it("o fim do expediente manda: a visita inteira cabe antes dele, senão nada", () => {
    expect(sugerirHorario({ expediente: EXP, visitas: [{ inicioMin: h(8), duracaoMin: 9 * 60 }] })!.hora).toBe("17:00");
    expect(sugerirHorario({ expediente: EXP, visitas: [{ inicioMin: h(8), duracaoMin: 9 * 60 + 30 }] })).toBeNull();
  });

  it("hoje: nunca um horário que já passou (arredonda para o próximo quarto de hora)", () => {
    expect(sugerirHorario({ expediente: EXP, visitas: [], aPartirDeMin: h(10, 7) })!.hora).toBe("10:15");
  });

  it("sem técnico: o começo do expediente, e o motivo diz que falta técnico", () => {
    expect(sugerirHorario({ expediente: EXP, visitas: [], comTecnico: false })!.motivo).toContain("ainda não tem técnico");
  });
});

describe("Sugestão de prazo — a média das OS concluídas do tipo", () => {
  const amostra = (de: string, ate: string) => ({ inicio: de, fim: ate });

  it("dias corridos pelo dia de Brasília (a conclusão às 22h de Brasília ainda é o mesmo dia)", () => {
    expect(diasCorridos("2026-11-17T12:00:00.000Z", "2026-11-18T01:00:00.000Z")).toBe(0);
    expect(diasCorridos("2026-11-17T12:00:00.000Z", "2026-11-19T12:00:00.000Z")).toBe(2);
    expect(diasCorridos("2026-11-19T12:00:00.000Z", "2026-11-17T12:00:00.000Z")).toBe(0);
  });

  it("menos de 3 amostras: a média não vale", () => {
    expect(AMOSTRAS_MIN).toBe(3);
    expect(mediaDeExecucao([amostra("2026-11-01T12:00:00Z", "2026-11-03T12:00:00Z"), amostra("2026-11-01T12:00:00Z", "2026-11-02T12:00:00Z")])).toBeNull();
    expect(mediaDeExecucao([amostra("2026-11-01T12:00:00Z", "2026-11-03T12:00:00Z"), { inicio: null, fim: "2026-11-02T12:00:00Z" }, amostra("2026-11-01T12:00:00Z", "2026-11-02T12:00:00Z")])).toBeNull();
  });

  it("com 3 ou mais: a média, arredondada para cima no prazo; o motivo diz de onde vem", () => {
    const media = mediaDeExecucao([
      amostra("2026-11-01T12:00:00Z", "2026-11-03T12:00:00Z"), // 2
      amostra("2026-11-01T12:00:00Z", "2026-11-02T12:00:00Z"), // 1
      amostra("2026-11-01T12:00:00Z", "2026-11-02T12:00:00Z"), // 1
    ])!;
    expect(media.amostras).toBe(3);
    expect(media.dias).toBeCloseTo(4 / 3);
    expect(sugerirPrazo({ media, diasDoTipo: 10 })).toEqual({ dias: 2, motivo: "média de 2 dias em 3 OS deste tipo" });
  });

  it("média zero: o próprio dia", () => {
    const media = { dias: 0, amostras: 5 };
    expect(sugerirPrazo({ media })).toEqual({ dias: 0, motivo: "concluídas no mesmo dia, na média de 5 OS deste tipo" });
  });

  it("sem média: o padrão do tipo; sem padrão: nada", () => {
    expect(sugerirPrazo({ media: null, diasDoTipo: 3 })!.dias).toBe(3);
    expect(sugerirPrazo({ media: null, diasDoTipo: 3 })!.motivo).toContain("prazo padrão do tipo de OS: 3 dias");
    expect(sugerirPrazo({ media: null, diasDoTipo: 0 })!.motivo).toContain("o próprio dia");
    expect(sugerirPrazo({ media: null, diasDoTipo: null })).toBeNull();
    expect(sugerirPrazo({ media: null })).toBeNull();
  });

  it("o prazo sugerido = o dia da visita + os dias (vira mês e ano)", () => {
    expect(somarDiasIso("2026-11-17", 2)).toBe("2026-11-19");
    expect(somarDiasIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDiasIso("2026-11-17", 0)).toBe("2026-11-17");
    expect(somarDiasIso("lixo", 1)).toBeNull();
  });
});

describe("A data prevista acompanha as visitas", () => {
  it("o instante da ÚLTIMA visita não cancelada com data; nenhuma = null", () => {
    expect(ultimaVisita([
      { status: "CONCLUIDA", dataAgendada: "2026-11-10T12:00:00.000Z" },
      { status: "AGENDADA", dataAgendada: new Date("2026-11-19T17:30:00.000Z") },
      { status: "CANCELADA", dataAgendada: "2026-12-01T12:00:00.000Z" },
      { status: "AGENDADA", dataAgendada: null },
    ])!.toISOString()).toBe("2026-11-19T17:30:00.000Z");
    expect(ultimaVisita([{ status: "CANCELADA", dataAgendada: "2026-12-01T12:00:00.000Z" }])).toBeNull();
    expect(ultimaVisita([])).toBeNull();
  });
});
