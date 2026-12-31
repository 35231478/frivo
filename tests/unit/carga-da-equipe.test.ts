/** A carga da equipe (31/12), regra pura: a jornada sem feriados, férias e afastados, a ocupação e o que não tem conta. */
import { describe, expect, it } from "vitest";
import { diasDoMes, jornadaDaEquipe, ocupacao, somar, textoHorasDoMes, textoOcupacao, type MembroDaCarga, type MesDaCarga } from "@/lib/equipes/carga";

const FAIXA = { dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "08:00", saida: "17:00", intervaloInicio: "12:00", intervaloFim: "13:00" };
const membro = (extra: Partial<MembroDaCarga> = {}): MembroDaCarga => ({ statusColaborador: "ATIVO", jornadaEscala: null, jornadaFaixas: [FAIXA], ...extra });
const SEM_FERIADO = { datas: new Set<string>(), todoAno: new Set<string>() };
const mes = (extra: Partial<MesDaCarga> = {}): MesDaCarga => ({ mes: "2027-03", visitas: 4, equipamentos: 10, minutos: 480, semDuracao: 0, jornada: 9600, ...extra });

describe("jornada da equipe no mês", () => {
  // Março de 2027: 23 dias úteis; a Sexta-feira Santa (26/03) é feriado nacional
  it("a média dos colaboradores, sem o feriado nacional nem o da empresa", () => {
    expect(diasDoMes("2027-02")).toHaveLength(28);
    expect(jornadaDaEquipe([membro(), membro()], "2027-03", SEM_FERIADO, "2027-01-10")).toBe(22 * 480);
    expect(jornadaDaEquipe([membro()], "2027-03", { datas: new Set(["2027-03-10"]), todoAno: new Set() }, "2027-01-10")).toBe(21 * 480);
  });
  it("de férias, fora do mês corrente a partir de hoje; afastado, de todos os meses", () => {
    const hoje = "2027-03-15"; // até o dia 14 são 10 dias úteis; de 15 a 31, 12
    expect(jornadaDaEquipe([membro({ statusColaborador: "FERIAS" })], "2027-03", SEM_FERIADO, hoje)).toBe(10 * 480);
    expect(jornadaDaEquipe([membro({ statusColaborador: "FERIAS" })], "2027-05", SEM_FERIADO, hoje)).toBe(21 * 480);
    expect(jornadaDaEquipe([membro({ statusColaborador: "AFASTADO" })], "2027-05", SEM_FERIADO, hoje)).toBe(0);
    expect(jornadaDaEquipe([membro(), membro({ statusColaborador: "AFASTADO" })], "2027-05", SEM_FERIADO, hoje)).toBe((21 * 480) / 2);
  });
  it("quem não tem jornada em horas fica fora da média; ninguém com jornada = sem conta", () => {
    const escala = membro({ jornadaEscala: "12x36" }), sem = membro({ jornadaFaixas: null });
    expect(jornadaDaEquipe([membro(), escala, sem], "2027-03", SEM_FERIADO, "2027-01-10")).toBe(22 * 480);
    expect(jornadaDaEquipe([escala, sem], "2027-03", SEM_FERIADO, "2027-01-10")).toBeNull();
    expect(jornadaDaEquipe([], "2027-03", SEM_FERIADO, "2027-01-10")).toBeNull();
  });
});

describe("ocupação", () => {
  it("as horas sobre a jornada; passa de 100% quando não cabe", () => {
    expect([ocupacao(mes()), ocupacao(mes({ minutos: 12000 })), ocupacao(mes({ visitas: 0, minutos: 0 }))]).toEqual([5, 125, 0]);
    expect([textoHorasDoMes(mes()), textoHorasDoMes(mes({ jornada: null }))]).toEqual(["8h de 160h", "8h"]);
  });
  it("sem duração conhecida, sem jornada ou com todos fora: nenhum número", () => {
    for (const m of [mes({ minutos: 0, semDuracao: 4 }), mes({ jornada: null }), mes({ jornada: 0 })]) expect(ocupacao(m)).toBeNull();
    expect(textoHorasDoMes(mes({ minutos: 0, semDuracao: 4 }))).toBeNull();
    expect(ocupacao(mes({ semDuracao: 1 }))).toBe(5); // a parte conhecida conta, e a tela diz quantas ficaram de fora
    expect(textoOcupacao(null)).toBe("—");
  });
  it("tirar o que se somou volta ao mesmo", () => {
    const a = { visitas: 3, equipamentos: 5, minutos: 200, semDuracao: 1 }, b = { visitas: 1, equipamentos: 2, minutos: 90, semDuracao: 1 };
    expect(somar(somar(a, b), b, -1)).toEqual(a);
  });
});
