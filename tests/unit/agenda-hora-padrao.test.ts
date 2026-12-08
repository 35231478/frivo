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
