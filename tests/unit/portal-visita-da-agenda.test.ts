import { describe, expect, it } from "vitest";
import { visitaParaOCliente } from "@/lib/portal/inicio";
import { separarVisitas } from "@/lib/portal/agenda-server";

/** A visita marcada dentro da OS (sem mudar a previsão) aparece igual no Início, na Agenda, nos Chamados e no detalhe */
const agora = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const at = (d: string | null, o: { semHorario?: boolean; iniciada?: string; status?: string } = {}) => ({
  dataAgendada: d ? new Date(d) : null, semHorario: o.semHorario ?? false, iniciadaEm: o.iniciada ? new Date(o.iniciada) : null, status: o.status ?? "AGENDADA",
});
const ver = (...p: Parameters<typeof visitaParaOCliente>) => { const { atividade: _a, ...v } = visitaParaOCliente(p[0], p[1], p[2] ?? agora); return v; };

describe("Portal: o dia da visita é o da agenda da OS", () => {
  it("visita marcada dentro da OS, sem previsão: dia e hora", () => {
    expect(ver([at("2026-12-12T17:00:00Z")], null)).toEqual({ dia: "2026-12-12", hora: "14:00", passou: false });
  });
  it("remarcada dentro da OS: vale o dia novo, não a previsão velha", () => {
    expect(ver([at("2026-12-15T12:30:00Z")], dia("2026-12-11"))).toEqual({ dia: "2026-12-15", hora: "09:30", passou: false });
    expect(ver([at("2026-12-15T12:30:00Z")], dia("2026-12-01"))).toEqual({ dia: "2026-12-15", hora: "09:30", passou: false });
  });
  it("a visita das 22:30 é do dia de Brasília; a sem horário não ganha hora", () => {
    expect(ver([at("2026-12-13T01:30:00Z")], null)).toEqual({ dia: "2026-12-12", hora: "22:30", passou: false });
    expect(ver([at("2026-12-12T15:00:00Z", { semHorario: true })], null)).toEqual({ dia: "2026-12-12", hora: null, passou: false });
  });
  it("a de hoje cedo ainda não ficou para trás; a de ontem, sim", () => {
    expect(ver([at("2026-12-10T11:00:00Z")], null).passou).toBe(false);
    expect(ver([at("2026-12-09T11:00:00Z")], null)).toEqual({ dia: "2026-12-09", hora: "08:00", passou: true });
  });
  it("sem atividade marcada vale a previsão; atividade velha com previsão nova também", () => {
    expect(ver([], dia("2026-12-20"))).toEqual({ dia: "2026-12-20", hora: null, passou: false });
    expect(ver([], dia("2026-12-01"))).toEqual({ dia: "2026-12-01", hora: null, passou: true });
    expect(ver([at("2026-12-01T11:00:00Z")], dia("2026-12-20"))).toEqual({ dia: "2026-12-20", hora: null, passou: false });
  });
  it("a primeira visita aconteceu e o retorno está marcado: vale o retorno", () => {
    const feita = at("2026-12-05T11:00:00Z", { iniciada: "2026-12-05T11:05:00Z", status: "CONCLUIDA" });
    expect(ver([feita, at("2026-12-14T13:00:00Z")], dia("2026-12-05"))).toEqual({ dia: "2026-12-14", hora: "10:00", passou: false });
    // só a que já aconteceu, sem previsão: não é visita a reagendar
    expect(ver([feita], null)).toEqual({ dia: "2026-12-05", hora: "08:00", passou: false });
  });
  it("sem nada marcado, sem dia", () => { expect(ver([at(null)], null)).toEqual({ dia: null, hora: null, passou: false }); });
});

describe("Portal: a Agenda separa e ordena pelo dia da visita", () => {
  const os = (id: string, status: string, atividades: ReturnType<typeof at>[], previsaoConclusao: Date | null = null) => ({ id, status, atividades, previsaoConclusao });
  it("próximas por dia e hora; para trás só o que ainda não começou", () => {
    const r = separarVisitas([
      os("tarde", "AGENDADA", [at("2026-12-12T19:00:00Z")]), os("sem-hora", "AGENDADA", [], dia("2026-12-12")), os("cedo", "AGENDADA", [at("2026-12-12T11:00:00Z")]),
      os("retorno", "PAUSADA", [at("2026-12-11T11:00:00Z")]), os("passou", "AGENDADA", [at("2026-12-08T11:00:00Z")]), os("em-servico", "PAUSADA", [at("2026-12-08T11:00:00Z")]), os("nada", "AGENDADA", []),
    ], agora);
    expect(r.proximas.map((x) => x.os.id)).toEqual(["retorno", "cedo", "tarde", "sem-hora"]);
    expect(r.atrasadas.map((x) => x.os.id)).toEqual(["passou"]);
  });
});
