/** Quem pode ir a uma urgência: habilidade, horário e a ordem (lib/operacao/candidatos) */
import { describe, expect, it } from "vitest";
import { apto, foraAgora, horarioAgora, ordenarCandidatos, type Candidato } from "@/lib/operacao/candidatos";
import type { AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

const br = (h: string) => `2026-12-24T${h}:00.000-03:00`, iso = (h: string) => new Date(br(h)).toISOString();
const AGORA = new Date(br("13:30"));
const a = (x: Partial<AtividadeDoDia>): AtividadeDoDia => ({
  id: "a", osId: "o", numero: "1", cliente: "C", titulo: "t", unidade: null, tipoOs: null, responsavelId: "t1", tecnicoIds: ["t1"], inicio: iso("15:00"), semHorario: false, duracaoMin: 60,
  iniciadaEm: null, concluidaEm: null, deslocamento: null, situacao: "AGENDADA", movel: true, ...x });
const h = (...l: AtividadeDoDia[]) => horarioAgora(l, "t1", "urg", AGORA);

describe("o horário de cada um", () => {
  it("livre até a próxima, livre no resto do dia, com a sem horário à parte", () => {
    expect(h(a({}), a({ inicio: iso("16:00") }))).toEqual({ horario: "Livre até 15:00", livre: true });
    expect(h()).toEqual({ horario: "Livre no resto do dia", livre: true });
    expect(h(a({ situacao: "CONCLUIDA", inicio: iso("09:00") }), a({ semHorario: true }))).toEqual({ horario: "Livre no resto do dia (1 sem horário)", livre: true });
  });
  it("em atendimento diz até quando; passou do previsto, diz desde quando; a de outro técnico e a própria urgência não contam", () => {
    const anda = (ini: string, d: number) => a({ situacao: "EM_ANDAMENTO", inicio: iso(ini), iniciadaEm: iso(ini), duracaoMin: d });
    expect(h(anda("13:00", 90), a({}))).toEqual({ horario: "Em atendimento, previsto até 14:30; próxima às 15:00", livre: false });
    expect(h(anda("10:00", 60))).toEqual({ horario: "Em atendimento desde 10:00", livre: false });
    expect(h(a({ situacao: "EM_DESLOCAMENTO", inicio: iso("13:15") }))).toMatchObject({ horario: "A caminho de outra visita", livre: false });
    expect(h(a({ tecnicoIds: ["t2"] }), a({ osId: "urg" })).horario).toBe("Livre no resto do dia");
  });
  it("a visita que passou do horário não deixa parecer livre", () => {
    expect(h(a({ inicio: iso("10:00") }), a({}))).toEqual({ horario: "Visita das 10:00 não iniciada; próxima às 15:00", livre: false });
  });
});

describe("fora agora", () => {
  const p = (x: object) => ({ statusColaborador: "ATIVO", jornadaEscala: null, jornadaFaixas: [{ dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "06:00", saida: "12:00", intervaloInicio: null, intervaloFim: null }], ...x }) as any;
  it("férias, dia sem trabalho e depois do expediente; sem jornada ou com escala, não afirma", () => {
    expect(foraAgora(p({}), AGORA)).toBe("expediente das 06:00 às 12:00");
    expect(foraAgora(p({}), new Date(br("11:59")))).toBeNull();
    expect(foraAgora(p({ statusColaborador: "FERIAS" }), AGORA)).toBe("férias");
    expect(foraAgora(p({}), new Date("2026-12-26T10:00:00-03:00"))).toBe("não trabalha no dia");
    expect([foraAgora(p({ jornadaEscala: "12x36" }), AGORA), foraAgora(p({ jornadaFaixas: null }), AGORA)]).toEqual([null, null]);
  });
});

describe("a ordem", () => {
  const c = (x: Partial<Candidato> = {}): Candidato => ({ competente: true, especialidades: [], fora: null, horario: "", livre: true, ...x });
  const t = (id: string, lat: number, hora = "13:25") => ({ id, nome: id, posicao: { lat, lng: 0, registradoEm: iso(hora) } });
  it("aptos primeiro, do mais perto ao mais longe; sem habilidade, fora ou com posição antiga vêm depois", () => {
    const lista = [t("semHabilidade", 0.01), t("ferias", 0.02), t("antiga", 0.03, "08:10"), t("longe", 0.5), t("perto", 0.1)];
    const quem = { semHabilidade: c({ competente: false }), ferias: c({ fora: "férias" }), antiga: c(), longe: c(), perto: c({ livre: false }) };
    expect(ordenarCandidatos(lista, { lat: 0, lng: 0 }, quem, AGORA.getTime()).map((x) => x.id)).toEqual(["perto", "longe", "semHabilidade", "ferias", "antiga"]);
    expect(apto(c({ competente: null }), iso("13:25"), AGORA.getTime())).toBe(true); // OS sem tipo: não há trava
    expect(apto(undefined, iso("13:25"), AGORA.getTime())).toBe(false);
  });
});
