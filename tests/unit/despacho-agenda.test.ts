/**
 * O DIA DE QUEM DESPACHA, na Agenda (regras puras): o feriado no quadro e o nome curto do período para o celular (em 390 px a
 * semana por extenso era cortada).
 */
import { describe, expect, it } from "vitest";
import { gridCalendario, rotuloCurtoDoPeriodo } from "@/lib/calendario/grid";
import { feriadosNacionais, nomeDoFeriado } from "@/lib/dias-uteis";

describe("Período e feriado", () => {
  it("o rótulo do celular é curto", () => {
    const semana = gridCalendario({ ano: 2026, mes: 12, view: "semanal", dia: 28 });
    expect(rotuloCurtoDoPeriodo("semanal", semana.dias, 12, 2026)).toBe("27 dez – 2 jan 2027");
    expect(rotuloCurtoDoPeriodo("mensal", semana.dias, 12, 2026)).toBe("Dezembro 2026");
  });
  it("todo feriado nacional tem nome, e dia comum não tem", () => {
    for (const ano of [2023, 2026, 2027]) for (const d of feriadosNacionais(ano)) expect(nomeDoFeriado(d), d).toBeTruthy();
    expect([nomeDoFeriado("2026-12-25"), nomeDoFeriado("2027-03-26"), nomeDoFeriado("2026-12-28"), nomeDoFeriado("2023-11-20")]).toEqual(["Natal", "Sexta-feira Santa", null, null]);
  });
});
