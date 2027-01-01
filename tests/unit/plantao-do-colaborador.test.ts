/** D-75: as horas de plantão pela jornada do colaborador, fora do expediente da empresa. Regra pura. */
import { describe, expect, it } from "vitest";
import { comFeriados, JORNADA_PADRAO } from "@/lib/atendimento/prazo";
import { SEM_FERIADOS_DA_EMPRESA } from "@/lib/dias-uteis";
import { foraDoExpediente, trechosDePlantao } from "@/lib/despacho/plantao";
import type { DiaSemana, FaixaJornada } from "@/lib/colaborador/jornada";

const UTEIS: DiaSemana[] = ["SEG", "TER", "QUA", "QUI", "SEX"];
const f = (dias: DiaSemana[], entrada: string, saida: string, intervaloInicio: string | null = null, intervaloFim: string | null = null): FaixaJornada => ({ dias, entrada, saida, intervaloInicio, intervaloFim });
const h = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const ver = (faixas: FaixaJornada[], dia: string, hora: string, j = JORNADA_PADRAO) =>
  trechosDePlantao(faixas, j, dia, Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3))).map((t) => `${t.dia.slice(8)} ${h(t.inicio)}-${h(t.fim)}`);

// 05/01/2027 é terça; a empresa abre de segunda a sexta, das 08:00 às 18:00
describe("plantão pela jornada", () => {
  it("fora do expediente: antes de abrir, a partir do fechamento e no dia fechado", () => {
    expect([["2027-01-05", 479], ["2027-01-05", 480], ["2027-01-05", 1079], ["2027-01-05", 1080], ["2027-01-09", 600]].map(([d, m]) => foraDoExpediente(JORNADA_PADRAO, d as string, m as number))).toEqual([true, false, false, true, true]);
    expect(ver([f(["SAB"], "08:00", "14:00"), f(UTEIS, "18:00", "23:00")], "2027-01-05", "10:00")).toEqual([]);
  });
  it("sábado e domingo até a empresa abrir; nada depois da abertura", () => {
    expect(ver([f(["SAB", "DOM"], "08:00", "18:00", "12:00", "13:00"), f(["SEG"], "18:00", "23:00")], "2027-01-09", "09:10")).toEqual(["09 09:10-12:00", "09 13:00-18:00", "10 08:00-12:00", "10 13:00-18:00"]);
  });
  it("a noite vira o dia; a madrugada de segunda vem do domingo", () => {
    expect(ver([f([...UTEIS], "22:00", "06:00")], "2027-01-05", "18:00")).toEqual(["05 22:00-24:00", "06 00:15-06:00"]);
    expect(ver([f([...UTEIS], "22:00", "06:00")], "2027-01-05", "02:00")).toEqual(["05 02:00-06:00"]);
    expect(ver([f(["DOM"], "20:00", "10:00")], "2027-01-10", "21:00")).toEqual(["10 21:00-24:00", "11 00:15-08:00"]);
  });
  it("só conta o que passa do expediente em duas horas, e o pedaço em que cabe uma visita", () => {
    expect(ver([f(UTEIS, "07:00", "19:30")], "2027-01-05", "18:10")).toEqual([]);
    expect(ver([f(UTEIS, "08:00", "20:00")], "2027-01-05", "18:10")).toEqual(["05 18:10-20:00"]);
    expect(ver([f(UTEIS, "08:00", "20:00")], "2027-01-05", "19:10")).toEqual([]);
  });
  it("no feriado, a jornada do expediente está de folga; a da noite não", () => {
    const j = comFeriados(JORNADA_PADRAO, { ...SEM_FERIADOS_DA_EMPRESA, datas: new Set(["2027-01-06"]) });
    expect(foraDoExpediente(j, "2027-01-06", 600)).toBe(true);
    expect(ver([f(UTEIS, "08:00", "20:00")], "2027-01-06", "10:00", j)).toEqual([]);
    expect(ver([f(["QUA"], "18:00", "23:00")], "2027-01-06", "10:00", j)).toEqual(["06 18:00-23:00"]);
  });
  it("jornada vazia ou sem horário: nada", () => {
    expect([ver([], "2027-01-09", "10:00"), ver([f(["SAB"], "", "")], "2027-01-09", "10:00")]).toEqual([[], []]);
  });
});
