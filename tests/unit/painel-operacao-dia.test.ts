/**
 * "Operação do dia" do Painel operacional (correção do Edione, 18/12: o Início do Field) — a regra pura: o dia com as
 * setas, "X de Y atividades concluídas", a contagem por situação e a lista por horário com as atividades em paralelo.
 */
import { describe, expect, it } from "vitest";
import {
  concluidasDoDia, contagemPorSituacao, diaAnterior, diaSeguinte, faixaDeAgora, faixasDoDia, fimPrevisto, hrefCalendarioDia, hrefPainelDia, naoIniciadaHa, semSinalHa,
  rotuloDoDia, tecnicosDoGrupo, textoConcluidas, type AtividadePainel,
} from "@/lib/dashboard/operacao-dia";
import { SITUACOES, type Situacao } from "@/lib/operacao/situacao";

const at = (id: string, inicio: string | null, situacao: Situacao = "AGENDADA", tecnicoIds = [`t${id}`]): AtividadePainel => ({
  id, osId: `os${id}`, numero: `OS-${id}`, cliente: "Cliente", titulo: "Preventiva",
  inicio, semHorario: !inicio, duracaoMin: 90, situacao, tecnicoIds,
});

describe("o dia", () => {
  it("as setas andam um dia (virando mês e ano); hoje é o painel sem parâmetro", () => {
    expect(diaAnterior("2027-01-01")).toBe("2026-12-31");
    expect(diaSeguinte("2026-02-28")).toBe("2026-03-01");
    expect(hrefPainelDia("2026-12-18", "2026-12-18")).toBe("/dashboard");
    expect(hrefPainelDia("2026-12-19", "2026-12-18")).toBe("/dashboard?dia=2026-12-19");
  });

  it("o cabeçalho: número, mês (com o ano fora do ano corrente) e Hoje/Ontem/Amanhã ou o dia da semana", () => {
    expect(rotuloDoDia("2026-12-18", "2026-12-18")).toEqual({ numero: "18", mes: "Dezembro", semana: "Hoje, sexta-feira" });
    expect(rotuloDoDia("2026-12-17", "2026-12-18").semana).toBe("Ontem, quinta-feira");
    expect(rotuloDoDia("2026-12-19", "2026-12-18").semana).toBe("Amanhã, sábado");
    expect(rotuloDoDia("2026-12-23", "2026-12-18").semana).toBe("Quarta-feira");
    expect(rotuloDoDia("2027-01-04", "2026-12-18")).toEqual({ numero: "4", mes: "Janeiro de 2027", semana: "Segunda-feira" });
  });

  it("Ver no calendário: a Agenda na semana do dia", () => {
    expect(hrefCalendarioDia("2026-12-08")).toBe("/calendario?view=semanal&ano=2026&mes=12&dia=8");
  });
});

describe("o resumo", () => {
  const lista = [at("1", null, "CONCLUIDA"), at("2", null, "CONCLUIDA"), at("3", null, "AGENDADA"), at("4", null, "CANCELADA")];

  it("X de Y concluídas: a cancelada não conta no total; singular com uma", () => {
    expect(concluidasDoDia(lista)).toEqual({ concluidas: 2, total: 3 });
    expect(textoConcluidas(concluidasDoDia(lista))).toBe("2 de 3 atividades concluídas");
    expect(textoConcluidas({ concluidas: 0, total: 1 })).toBe("0 de 1 atividade concluída");
    expect(textoConcluidas({ concluidas: 0, total: 0 })).toBe("0 de 0 atividades concluídas");
  });

  it("a contagem traz as sete situações do Field, mesmo com zero; a sem executor conta como agendada", () => {
    const c = contagemPorSituacao(lista);
    expect(c.map((x) => x.situacao)).toEqual(SITUACOES.filter((s) => s !== "PENDENTE"));
    expect(Object.fromEntries(c.map((x) => [x.situacao, x.quantidade]))).toEqual({
      AGENDADA: 1, EM_DESLOCAMENTO: 0, EM_ANDAMENTO: 0, PAUSADA: 0, IMPEDIDA: 0, CONCLUIDA: 2, CANCELADA: 1,
    });
  });
});

describe("a lista por horário", () => {
  it("faixas pela hora de Brasília; o mesmo minuto junto; sem horário no fim", () => {
    const faixas = faixasDoDia([
      at("c", "2026-12-18T13:30:00Z"), // 10:30
      at("a", "2026-12-18T11:00:00Z"), // 08:00
      at("s", null),
      at("b", "2026-12-18T11:00:00Z"), // 08:00, em paralelo com a
      at("d", "2026-12-18T11:45:00Z"), // 08:45
    ]);
    expect(faixas.map((f) => f.rotulo)).toEqual(["8 h", "10 h", "Sem horário"]);
    expect(faixas[0].grupos.map((g) => [g.hora, g.atividades.map((a) => a.id)])).toEqual([["08:00", ["a", "b"]], ["08:45", ["d"]]]);
    expect(faixas[2].grupos).toEqual([{ hora: null, atividades: [expect.objectContaining({ id: "s" })] }]);
  });

  it("o fim previsto é o início mais a duração; sem horário ou sem duração, nada", () => {
    expect(fimPrevisto(at("a", "2026-12-18T11:00:00Z"))).toBe("09:30");
    expect(fimPrevisto(at("s", null))).toBeNull();
    expect(fimPrevisto({ ...at("a", "2026-12-18T11:00:00Z"), duracaoMin: null })).toBeNull();
  });

  it("os técnicos de um grupo em paralelo, sem repetir", () => {
    expect(tecnicosDoGrupo({ hora: "08:00", atividades: [at("a", "x", "AGENDADA", ["t1", "t2"]), at("b", "x", "AGENDADA", ["t2", "t3"])] })).toEqual(["t1", "t2", "t3"]);
  });
});

describe("o que salta aos olhos na tela aberta o dia todo", () => {
  const AGORA = "2026-12-18T17:20:00Z"; // 14:20
  it("não iniciada: a hora passou e ninguém começou; a caminho, em andamento, sem horário e de outro dia, não", () => {
    expect(naoIniciadaHa(at("1", "2026-12-18T16:00:00Z"), AGORA)).toBe("Não iniciada há 1 h 20 min");
    expect(naoIniciadaHa(at("1", "2026-12-18T17:15:00Z", "PENDENTE"), AGORA)).toBe("Não iniciada há 5 min");
    for (const s of ["EM_DESLOCAMENTO", "EM_ANDAMENTO", "CONCLUIDA", "CANCELADA"] as const) expect(naoIniciadaHa(at("1", "2026-12-18T16:00:00Z", s), AGORA)).toBeNull();
    expect(naoIniciadaHa(at("1", "2026-12-18T18:00:00Z"), AGORA)).toBeNull();
    expect(naoIniciadaHa({ ...at("1", "2026-12-18T11:00:00Z"), semHorario: true }, AGORA)).toBeNull();
    expect(naoIniciadaHa({ ...at("1", "2026-12-17T11:00:00Z"), desde: "17/12" }, AGORA)).toBeNull();
  });
  it("a lista abre na última hora que já começou", () => {
    const faixas = faixasDoDia([at("a", "2026-12-18T11:00:00Z"), at("b", "2026-12-18T16:30:00Z"), at("c", "2026-12-18T19:00:00Z"), at("d", null)]);
    expect(faixaDeAgora(faixas, AGORA)).toBe("13 h");
    expect(faixaDeAgora(faixas, "2026-12-18T09:00:00Z")).toBeNull();
  });
  it("sem sinal só a partir de uma hora; quem nunca entrou no app não aparece", () => {
    expect(semSinalHa("2026-12-18T16:30:00Z", AGORA)).toBeNull();
    expect(semSinalHa("2026-12-18T16:00:00Z", AGORA)).toBe("Sem sinal há 1 h 20 min");
    expect(semSinalHa("2026-12-16T16:00:00Z", AGORA)).toBe("Sem sinal há mais de um dia");
    expect(semSinalHa(null, AGORA)).toBeNull();
  });
});
