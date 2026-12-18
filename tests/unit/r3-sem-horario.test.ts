/**
 * Teste de campo 05/12, R3 (3): OS aberta pelo escritório sem hora informada nascia às 08:00. Agora nasce
 * "sem horário" (o meio-dia de Brasília do dia, com a marca `semHorario`), e as telas mostram "sem horário".
 */
import { describe, expect, it } from "vitest";
import { meioDiaBR, horaBR, chaveDiaBR } from "@/lib/fuso";
import { agendaDaAbertura, execucaoSchema } from "@/lib/os/abertura";
import { posicaoNoCalendario, textoDaHora } from "@/lib/calendario/grid";
import { msgOsNova } from "@/lib/push/tipos";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("meioDiaBR", () => {
  it("o meio-dia de Brasília do dia (chave ou instante)", () => {
    expect(meioDiaBR("2026-12-05").toISOString()).toBe("2026-12-05T15:00:00.000Z");
    // 23:30 de Brasília do dia 05 (02:30 UTC do dia 06): continua o dia 05
    expect(meioDiaBR(new Date("2026-12-06T02:30:00.000Z")).toISOString()).toBe("2026-12-05T15:00:00.000Z");
  });
});

describe("agendaDaAbertura (1ª atividade da OS nova)", () => {
  it("dia sem hora: meio-dia de Brasília, marcado sem horário", () => {
    const r = agendaDaAbertura(new Date("2026-12-05T11:00:00.000Z"), true);
    expect(r).toEqual({ dataAgendada: new Date("2026-12-05T15:00:00.000Z"), semHorario: true });
  });
  it("com hora: a hora escolhida, sem a marca", () => {
    const d = new Date("2026-12-05T17:30:00.000Z");
    expect(agendaDaAbertura(d, false)).toEqual({ dataAgendada: d, semHorario: false });
    expect(agendaDaAbertura(d, undefined)).toEqual({ dataAgendada: d, semHorario: false });
  });
  it("sem data: nada (a marca não fica ligada sozinha)", () => {
    expect(agendaDaAbertura(null, true)).toEqual({ dataAgendada: null, semHorario: false });
  });
  it("o corpo aceita semHorario", () => {
    expect(execucaoSchema.parse({ dataAgendada: "2026-12-05T15:00:00.000Z", semHorario: true }).semHorario).toBe(true);
  });
});

describe("as telas mostram 'sem horário' e não a hora gravada", () => {
  const meio = meioDiaBR("2026-12-05");
  it("calendário: o cartão da visita sem horário fica no dia, sem hora", () => {
    expect(posicaoNoCalendario(meio, true, true)).toEqual({ chave: "2026-12-05", hora: null });
    expect(textoDaHora(posicaoNoCalendario(meio, true, true).hora)).toBe("sem horário");
  });
  it("início (Equipe hoje, 18/12): a visita sem horário fica sem hora, e a tabela diz 'sem horário'", () => {
    const fonte = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
    expect(fonte("lib/dashboard/visao-geral-server.ts")).toContain("a.semHorario || !a.dataAgendada ? null : horaBR(a.dataAgendada)");
    expect(fonte("components/dashboard/secoes.tsx")).toContain('l.atual.hora ?? "sem horário"');
  });
  it("o aviso da OS nova ao técnico leva só o dia", () => {
    const m = msgOsNova({ atividadeId: "a1", osId: "o1", osNumero: "OS-1", cliente: "Cliente", titulo: "Preventiva", quando: meio, soDia: true });
    expect(JSON.stringify(m)).not.toContain("12:00");
    expect(chaveDiaBR(meio)).toBe("2026-12-05");
    expect(horaBR(meio)).toBe("12:00");
  });
});
