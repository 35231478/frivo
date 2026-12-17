/**
 * Agenda (anotação do Edione, 07/12): agendar exige horário, com a hora padrão da empresa no campo.
 *  - a regra pura (hora gravada ou a de fábrica, o formato aceito, a separação "A definir horário");
 *  - nenhuma tela de agendar do escritório oferece mais o dia "sem horário".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  GRUPO_A_DEFINIR_HORARIO, HORA_PADRAO_AGENDA_FABRICA, horaPadraoAgenda, horaPadraoAgendaSchema, separarPorHorario,
} from "@/lib/calendario/hora-padrao";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("hora padrão da agenda", () => {
  it("padrão de fábrica 08:00; a gravada vale quando é uma hora", () => {
    expect(HORA_PADRAO_AGENDA_FABRICA).toBe("08:00");
    expect(horaPadraoAgenda(null)).toBe("08:00");
    expect(horaPadraoAgenda("")).toBe("08:00");
    expect(horaPadraoAgenda("25:00")).toBe("08:00");
    expect(horaPadraoAgenda("07:30")).toBe("07:30");
  });
  it("a configuração aceita só hh:mm de 00:00 a 23:59", () => {
    expect(horaPadraoAgendaSchema.safeParse({ horaPadrao: "13:45" }).success).toBe(true);
    expect(horaPadraoAgendaSchema.safeParse({ horaPadrao: "24:00" }).success).toBe(false);
    expect(horaPadraoAgendaSchema.safeParse({ horaPadrao: "8:00" }).success).toBe(false);
    expect(horaPadraoAgendaSchema.safeParse({}).success).toBe(false);
  });
  it("separa as com hora das 'a definir', mantendo a ordem de cada grupo", () => {
    const r = separarPorHorario([{ id: 1, hora: null }, { id: 2, hora: "09:00" }, { id: 3, hora: null }, { id: 4, hora: "10:00" }]);
    expect(r.comHora.map((c) => c.id)).toEqual([2, 4]);
    expect(r.aDefinir.map((c) => c.id)).toEqual([1, 3]);
    expect(GRUPO_A_DEFINIR_HORARIO).toBe("A definir horário");
  });
});

describe("as telas de agendar do escritório não oferecem mais o dia sem horário", () => {
  const TELAS = [
    "app/(dashboard)/ordens/nova/page.tsx", "components/orcamento/gerar-os.tsx", "components/calendario/calendario-grid.tsx",
    "components/os/os-atividades.tsx", "components/ocorrencias/painel-ocorrencias.tsx", "components/pmoc/pmoc-ocorrencias.tsx",
  ];
  it.each(TELAS)("%s: sem permiteSemHorario e com a hora padrão da empresa", (f) => {
    const src = ler(f);
    expect(src).not.toMatch(/permiteSemHorario/);
    // Com ou sem o "ativo" (a modal só busca a hora quando abre)
    expect(src).toMatch(/useHoraPadraoAgenda\((aberto)?\)/);
  });
});

describe("17/12, nenhuma OS sem horário: a hora dos geradores (PMOC, obra e plano de visitas)", () => {
  it("naHora: o dia (chave ou instante, em Brasília) na hora dada; hora inválida = a de fábrica", async () => {
    const { naHora } = await import("@/lib/calendario/hora-padrao");
    expect(naHora("2026-11-25", "07:30").toISOString()).toBe("2026-11-25T10:30:00.000Z");
    // o meio-dia "sem horário" do gerador (15:00Z) e as 23:30 de Brasília (02:30Z do dia seguinte) são o mesmo dia
    expect(naHora(new Date("2026-11-25T15:00:00.000Z"), "08:00").toISOString()).toBe("2026-11-25T11:00:00.000Z");
    expect(naHora(new Date("2026-11-26T02:30:00.000Z"), "08:00").toISOString()).toBe("2026-11-25T11:00:00.000Z");
    expect(naHora("2026-11-25", "25:99").toISOString()).toBe("2026-11-25T11:00:00.000Z");
  });

  it("horaAoRemarcar: a hora que a visita tinha; sem horário ou sem data, a padrão", async () => {
    const { horaAoRemarcar } = await import("@/lib/calendario/hora-padrao");
    expect(horaAoRemarcar({ dataAgendada: new Date("2026-11-25T17:00:00.000Z"), semHorario: false }, "07:30")).toBe("14:00");
    expect(horaAoRemarcar({ dataAgendada: new Date("2026-11-25T15:00:00.000Z"), semHorario: true }, "07:30")).toBe("07:30");
    expect(horaAoRemarcar({ dataAgendada: null, semHorario: false }, "07:30")).toBe("07:30");
    expect(horaAoRemarcar(null, "")).toBe("08:00");
  });

  it("os geradores não gravam mais 'sem horário'", () => {
    for (const f of ["lib/pmoc-cronograma-server.ts", "lib/projetos/os-server.ts", "lib/os/visitas-server.ts"]) {
      // grava (não lê): "dataAgendada: <valor>, semHorario: true" ou a cópia do modelo
      expect(ler(f), f).not.toMatch(/dataAgendada: (?!true)[^,]+, semHorario: true|semHorario: semHorarioModelo/);
    }
    expect(ler("lib/projetos/entrega-server.ts")).not.toContain("T12:00:00-03:00");
  });
});
