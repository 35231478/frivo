/** D-54 — repetir a etapa por andar: nomes e datas (regras puras). Dados fictícios. */
import { describe, expect, it } from "vitest";
import { andarDoNome, diasDeTrabalho, nomeNoAndar, nomesRepetidos, proporCopias, repetirEtapaSchema } from "@/lib/projetos/repetir-etapa";
import { ehDiaUtil } from "@/lib/dias-uteis";

const BASE = { nome: "1º andar: infraestrutura", dataInicio: "2026-12-28", dataFim: "2026-12-29" };

describe("o nome segue o andar", () => {
  it.each([
    ["1º andar: infraestrutura", 3, "3º andar: infraestrutura"],
    ["Evaporadoras 24.000 BTU/h do andar 1", 4, "Evaporadoras 24.000 BTU/h do andar 4"],
    ["Pavimento 09 - dutos", 10, "Pavimento 10 - dutos"],
    ["Pavimento 01 - dutos", 2, "Pavimento 02 - dutos"],
    ["Infra 2", 3, "Infra 3"],
    ["Infraestrutura", 2, "2º andar: Infraestrutura"],
    ["Tubo 3/8 e 5/8", 2, "2º andar: Tubo 3/8 e 5/8"],
    ["Torre 2: 3º andar", 4, "Torre 2: 4º andar"],
  ])("%s no andar %i", (nome, andar, esperado) => { expect(nomeNoAndar(nome, andar)).toBe(esperado); });
  it("o andar atual do nome", () => {
    expect([andarDoNome("12º andar"), andarDoNome("Cobertura"), andarDoNome("Split 24000")]).toEqual([12, null, null]);
  });
  it("o que a obra já tem, ou repetido na lista, é marcado", () => {
    expect(nomesRepetidos(["2º andar: infra", "3º andar: infra", "3º  Andar: infra"], ["1º andar: infra", "2º ANDAR: infra"])).toEqual([true, false, true]);
  });
});

describe("as datas andam em dias de trabalho", () => {
  it("de 2 em 2 dias, sem fim de semana nem feriado, com a mesma duração", () => {
    expect(proporCopias(BASE, { deAndar: 2, ateAndar: 6, intervalo: 2 }, ehDiaUtil).map((c) => [c.nome.slice(0, 2), c.dataInicio, c.dataFim])).toEqual([
      ["2º", "2026-12-30", "2026-12-31"], ["3º", "2027-01-04", "2027-01-05"], ["4º", "2027-01-06", "2027-01-07"], ["5º", "2027-01-08", "2027-01-11"], ["6º", "2027-01-12", "2027-01-13"],
    ]);
  });
  it("intervalo zero repete o período; sem data, sem data; só o início, só o início; faixa invertida, nada", () => {
    expect(proporCopias(BASE, { deAndar: 2, ateAndar: 2, intervalo: 0 }, ehDiaUtil)[0]).toMatchObject({ dataInicio: "2026-12-28", dataFim: "2026-12-29" });
    expect(proporCopias({ ...BASE, dataInicio: null, dataFim: null }, { deAndar: 2, ateAndar: 2, intervalo: 2 }, ehDiaUtil)[0]).toMatchObject({ dataInicio: null, dataFim: null });
    expect(proporCopias({ ...BASE, dataFim: null }, { deAndar: 2, ateAndar: 2, intervalo: 1 }, ehDiaUtil)[0]).toMatchObject({ dataInicio: "2026-12-29", dataFim: null });
    expect(proporCopias(BASE, { deAndar: 5, ateAndar: 2, intervalo: 1 }, ehDiaUtil)).toEqual([]);
    expect(proporCopias(BASE, { deAndar: 1, ateAndar: 999, intervalo: 1 }, ehDiaUtil)).toHaveLength(60);
  });
  it("a duração conta só os dias de trabalho", () => {
    expect(diasDeTrabalho("2027-01-08", "2027-01-11", ehDiaUtil)).toBe(2);
    expect(diasDeTrabalho("2027-01-09", "2027-01-10", ehDiaUtil)).toBe(1);
  });
  it("o pedido confere nome, data e fim depois do início", () => {
    const ok = (c: object) => repetirEtapaSchema.safeParse({ copias: [{ nome: "2º andar", ...c }] }).success;
    expect([ok({}), ok({ dataInicio: "2027-01-04", dataFim: "2027-01-05" }), ok({ dataInicio: "2027-01-05", dataFim: "2027-01-04" }), ok({ dataInicio: "2027-02-31" }), ok({ nome: " " })]).toEqual([true, true, false, false, false]);
    expect(repetirEtapaSchema.safeParse({ copias: [] }).success).toBe(false);
  });
});
