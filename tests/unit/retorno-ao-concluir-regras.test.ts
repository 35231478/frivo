/** Retorno programado (PR 2 de 4): a escolha do Concluir (em 6 ou 12 meses, ou a data) e o aviso depois de concluir. */
import { describe, expect, it } from "vitest";
import { dataDaEscolha, proximaManutencaoSchema } from "@/lib/retornos/regras";
import { textoRetornoCombinado } from "@/components/retornos/concluir-com-retorno";

describe("Próxima manutenção no Concluir", () => {
  it("aceita só 6 ou 12 meses, ou uma data válida, sem campo a mais", () => {
    expect(proximaManutencaoSchema.safeParse({ meses: 6 }).success).toBe(true);
    expect(proximaManutencaoSchema.safeParse({ meses: 12 }).success).toBe(true);
    expect(proximaManutencaoSchema.safeParse({ dataPrevista: "2027-12-09" }).success).toBe(true);
    for (const ruim of [{ meses: 3 }, { meses: "12" }, { dataPrevista: "2027-02-30" }, { dataPrevista: "09/12/2027" }, { meses: 6, dataPrevista: "2027-12-09" }, {}, "12"])
      expect(proximaManutencaoSchema.safeParse(ruim).success).toBe(false);
  });

  it("conta os meses do dia da conclusão, sem pular de mês; a data escolhida vale como está", () => {
    expect(dataDaEscolha({ meses: 12 }, "2026-12-09")).toBe("2027-12-09");
    expect(dataDaEscolha({ meses: 6 }, "2026-08-31")).toBe("2027-02-28");
    expect(dataDaEscolha({ dataPrevista: "2027-03-15" }, "2026-12-09")).toBe("2027-03-15");
  });

  it("o aviso depois de concluir: a data combinada, ou o que impediu", () => {
    expect(textoRetornoCombinado({})).toBeNull();
    expect(textoRetornoCombinado({ retornoProgramado: { dataPrevista: "2027-12-09" } }))
      .toEqual({ tipo: "ok", texto: "Atividade concluída. Próxima manutenção prevista para 09/12/2027." });
    expect(textoRetornoCombinado({ retornoProgramado: { erro: "Falhou. A atividade foi concluída." } }))
      .toEqual({ tipo: "erro", texto: "Falhou. A atividade foi concluída." });
  });
});
