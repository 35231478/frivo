/**
 * O DIA DO ENCARREGADO pelo celular (24/12) — as regras puras: o motivo ao remarcar, a visita que o "Acompanhar" abre, o
 * cliente ausente e os horários da equipe em Atividades do dia.
 */
import { describe, expect, it } from "vitest";
import { lerMotivoReagendar, MOTIVO_REAGENDAR_MAX, MOTIVOS_REAGENDAR, textoDoMotivo } from "@/lib/os/motivo-reagendar";
import { visitaEmCurso } from "@/lib/os/visita-em-curso";
import { clienteAusenteSchema, foiAusencia, motivoDaRecusa, MOTIVO_AUSENTE } from "@/lib/os/aceite";
import { horariosDaEquipe, resumoDoHorario, textoDaJornada, type PessoaDaEquipe } from "@/lib/operacao/horarios-equipe";

describe("Motivo ao remarcar", () => {
  it("vira uma linha do histórico; vazio, texto estranho ou comprido não atrapalha", () => {
    expect(textoDoMotivo(lerMotivoReagendar(MOTIVOS_REAGENDAR[0]))).toBe(". Motivo: Cliente não estava no local.");
    expect(textoDoMotivo(lerMotivoReagendar("  Chuva\n forte. "))).toBe(". Motivo: Chuva forte.");
    for (const v of [undefined, null, "", "   ", 7, {}]) expect(textoDoMotivo(lerMotivoReagendar(v))).toBe("");
    expect(lerMotivoReagendar("x".repeat(500))).toHaveLength(MOTIVO_REAGENDAR_MAX);
  });
});

describe("A visita que o Acompanhar abre", () => {
  const v = (id: string, status: string, iniciadaEm: string | null = null, arquivadaEm: string | null = null) => ({ id, status, iniciadaEm, arquivadaEm });
  it("a que está em andamento, a mais recente; nunca a concluída nem a arquivada", () => {
    expect(visitaEmCurso([v("a", "CONCLUIDA", "2026-12-24T14:00:00Z"), v("b", "EM_ANDAMENTO", "2026-12-23T11:00:00Z"), v("c", "EM_ANDAMENTO", "2026-12-24T11:00:00Z")])?.id).toBe("c");
    expect(visitaEmCurso([v("a", "EM_ANDAMENTO", null, "2026-12-24T11:00:00Z"), v("b", "AGENDADA")])).toBeNull();
    expect(visitaEmCurso([])).toBeNull();
  });
});

describe("Cliente ausente", () => {
  it("a observação é opcional e tem limite; o motivo é reconhecido com e sem observação", () => {
    expect(clienteAusenteSchema.safeParse({}).success).toBe(true);
    expect(clienteAusenteSchema.safeParse({ observacao: "x".repeat(400) }).success).toBe(false);
    expect(clienteAusenteSchema.safeParse({ nome: "Cliente" }).success, "ninguém assina no lugar do cliente").toBe(false);
    expect(foiAusencia({ motivo: motivoDaRecusa(MOTIVO_AUSENTE, "") })).toBe(true);
    expect(foiAusencia({ motivo: motivoDaRecusa(MOTIVO_AUSENTE, "loja fechada") })).toBe(true);
    expect(foiAusencia({ motivo: "Discorda do serviço" })).toBe(false);
  });
});

describe("Horários da equipe", () => {
  const DIA = "2026-12-24"; // quinta-feira
  const faixa = (dias: string[], entrada = "08:00", saida = "18:00") => ({ dias, entrada, saida, intervaloInicio: null, intervaloFim: null });
  const pessoa = (id: string, extra: Partial<PessoaDaEquipe> = {}): PessoaDaEquipe => ({ id, nome: id, jornadaFaixas: [faixa(["SEG", "TER", "QUA", "QUI", "SEX"])], ...extra });
  const visita = (id: string, tecnicoIds: string[], extra: object = {}) => ({
    osId: `os-${id}`, numero: `OS-${id}`, cliente: "Hospital", tecnicoIds, iniciadaEm: null, concluidaEm: null, deslocamento: null, situacao: "AGENDADA" as const, desde: null, ...extra,
  });

  it("começou no deslocamento (antes do início da visita); onde está agora; quantas concluiu", () => {
    const [h] = horariosDaEquipe([pessoa("ana")], [
      visita("1", ["ana"], { situacao: "CONCLUIDA", deslocamento: { de: "2026-12-24T11:05:00Z", ate: null }, iniciadaEm: "2026-12-24T11:30:00Z", concluidaEm: "2026-12-24T12:40:00Z" }),
      visita("2", ["bia", "ana"], { situacao: "EM_ANDAMENTO", iniciadaEm: "2026-12-24T13:00:00Z" }),
      visita("3", ["ana"], { situacao: "CANCELADA" }),
    ], DIA);
    expect(h).toMatchObject({ jornada: "Jornada 08:00 às 18:00", comecou: "08:05", terminou: null, visitas: 2, concluidas: 1, agora: { osId: "os-2", desde: "10:00" } });
    expect(resumoDoHorario(h)).toBe("Começou às 08:05 · 1 de 2 visitas concluídas");
  });

  it("tudo concluído mostra a hora da última conclusão; agendado sem começar e sem visita também são ditos", () => {
    const [a, b, c] = horariosDaEquipe([pessoa("a"), pessoa("b"), pessoa("c")], [
      visita("1", ["a"], { situacao: "CONCLUIDA", iniciadaEm: "2026-12-24T11:30:00Z", concluidaEm: "2026-12-24T19:40:00Z" }), visita("2", ["b"]),
    ], DIA);
    expect(resumoDoHorario(a)).toBe("Começou às 08:30 · terminou às 16:40 · 1 de 1 visita concluída");
    expect(resumoDoHorario(b)).toBe("Ainda não começou · 0 de 1 visita concluída");
    expect(resumoDoHorario(c)).toBe("Sem visita neste dia");
  });

  it("a visita que atravessou a meia-noite não vira hora de hoje: diz o dia em que começou", () => {
    const [h] = horariosDaEquipe([pessoa("a")], [visita("1", ["a"], { situacao: "EM_ANDAMENTO", iniciadaEm: "2026-12-23T20:00:00Z", desde: "23/12" })], DIA);
    expect([h.comecou, h.agora?.desde, resumoDoHorario(h)]).toEqual([null, "23/12", "0 de 1 visita concluída"]);
  });

  it("a jornada: férias, afastado, escala, dia sem jornada, sem cadastro e o cadastro antigo", () => {
    expect(textoDaJornada(pessoa("a", { statusColaborador: "FERIAS" }), DIA)).toBe("Férias");
    expect(textoDaJornada(pessoa("a", { statusColaborador: "AFASTADO" }), DIA)).toBe("Afastado");
    expect(textoDaJornada(pessoa("a", { jornadaEscala: "12x36" }), DIA)).toBe("Escala 12x36");
    expect(textoDaJornada(pessoa("a"), "2026-12-26")).toBe("Não trabalha neste dia");
    expect(textoDaJornada(pessoa("a", { jornadaFaixas: null }), DIA)).toBeNull();
    expect(textoDaJornada(pessoa("a", { jornadaFaixas: null, jornadaEntrada: "07:00", jornadaSaida: "16:00", jornadaDias: ["QUI"] }), DIA)).toBe("Jornada 07:00 às 16:00");
  });
});
