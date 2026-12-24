/**
 * LINHA DO TEMPO de quem despacha — regras puras: quem está fora no dia, o deslocamento que não cabe no intervalo e quem
 * pode receber as visitas do técnico que falta.
 */
import { describe, expect, it } from "vitest";
import { motivoDaAusencia } from "@/lib/operacao/ausencia";
import { deslocamentosApertados, quemPodeReceber, type VisitaDaLinha } from "@/lib/linha-do-tempo/despacho";

const DIA = "2027-01-14"; // quinta
const br = (h: string) => new Date(`${DIA}T${h}:00.000-03:00`).toISOString();
const agora = new Date(br("07:00"));
const pessoa = (extra: Record<string, unknown> = {}) => ({
  statusColaborador: "ATIVO", jornadaFaixas: null, jornadaEntrada: null, jornadaSaida: null, jornadaDias: [] as string[], jornadaEscala: null, ...extra,
});
const visita = (id: string, extra: Partial<VisitaDaLinha> = {}): VisitaDaLinha => ({
  id, tecnicoIds: ["a"], unidade: null, movel: true, inicio: br("08:00"), semHorario: false, duracaoMin: 60,
  iniciadaEm: null, concluidaEm: null, situacao: "AGENDADA", deslocamento: null, ...extra,
});
// Cerca de 11 km em linha reta: 22 min a 30 km/h, arredondados para 30
const A = { lat: -23.55, lng: -46.63 }, LONGE = { lat: -23.65, lng: -46.63 };

describe("Quem está fora no dia", () => {
  it("férias e afastado valem para qualquer dia", () => {
    expect(motivoDaAusencia(pessoa({ statusColaborador: "FERIAS" }), DIA)).toBe("férias");
    expect(motivoDaAusencia(pessoa({ statusColaborador: "AFASTADO" }), DIA)).toBe("afastado");
  });
  it("a jornada diz o dia em que a pessoa não trabalha; escala e falta de jornada não dizem nada", () => {
    const j = { jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG", "TER", "QUA"] };
    expect(motivoDaAusencia(pessoa(j), DIA)).toBe("não trabalha no dia");
    expect(motivoDaAusencia(pessoa(j), "2027-01-13")).toBeNull();
    expect(motivoDaAusencia(pessoa({ ...j, jornadaEscala: "12x36" }), DIA)).toBeNull();
    expect(motivoDaAusencia(pessoa(), DIA)).toBeNull();
  });
});

describe("O deslocamento que não cabe", () => {
  it("avisa quando o intervalo é menor que o deslocamento estimado", () => {
    const r = deslocamentosApertados([visita("1", { unidade: A }), visita("2", { inicio: br("09:10"), unidade: LONGE })], DIA, agora);
    expect(r.get("2")?.tem).toBe(10);
    expect(r.get("2")!.precisa).toBeGreaterThan(10);
    expect(r.has("1")).toBe(false);
  });
  it("cabendo, sem coordenada, sobreposta ou já começada, não avisa", () => {
    const duas = (segunda: Partial<VisitaDaLinha>) => deslocamentosApertados([visita("1", { unidade: A }), visita("2", { unidade: LONGE, ...segunda })], DIA, agora).size;
    expect(duas({ inicio: br("11:00") })).toBe(0);
    expect(duas({ inicio: br("09:10"), unidade: null })).toBe(0);
    expect(duas({ inicio: br("08:30") })).toBe(0);
    expect(duas({ inicio: br("09:10"), iniciadaEm: br("09:05") })).toBe(0);
    expect(duas({ inicio: br("09:10"), situacao: "CANCELADA" })).toBe(0);
  });
});

describe("Quem recebe as visitas do técnico que falta", () => {
  const T = [{ id: "a", nome: "Ana" }, { id: "b", nome: "Bia" }, { id: "c", nome: "Caio", ausencia: "férias" }, { id: "d", nome: "Davi" }, { id: "e", nome: "Eva" }];
  const minhas = [visita("1"), visita("2", { inicio: br("10:00") })];
  const todas = [...minhas, visita("3", { tecnicoIds: ["b"] }), visita("4", { tecnicoIds: ["d"], inicio: br("15:00") })];
  it("livre primeiro, depois sem conflito, com conflito e por último quem está ausente; quem sai não entra", () => {
    expect(quemPodeReceber(minhas, "a", T, todas, DIA).map((q) => [q.id, q.visitas, q.conflitos])).toEqual([["e", 0, 0], ["d", 1, 0], ["b", 1, 1], ["c", 0, 0]]);
  });
  it("a visita que os dois já fazem juntos não conta como conflito", () => {
    const juntos = visita("9", { tecnicoIds: ["a", "b"] });
    expect(quemPodeReceber([juntos], "a", T.slice(0, 2), [juntos], DIA)[0].conflitos).toBe(0);
  });
});
