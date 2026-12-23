/**
 * O período "Este mês" na VIRADA DO MÊS em Brasília (UTC−3), sobre a previsão da OS — coluna que guarda os dois jeitos:
 * DIA CIVIL (meia-noite UTC, data sem hora) e INSTANTE (com hora, OS do calendário).
 *
 * O defeito (CI #771, 01/12/2026 03:03 UTC = 00:03 em Brasília): o filtro era "dia civil OU instante"; a faixa do dia
 * civil de dezembro começa às 00:00 UTC de 01/12 (21 h de 30/11 em Brasília), então a OS prevista para as 23 h de 30/11
 * aparecia em dezembro; e o dia civil 01/01 (00:00 UTC) caía na faixa de instante de dezembro. Agora: lib/periodo ›
 * faixasDiaOuInstante, usada pela lista de OS e pela sugestão da busca (o mesmo where).
 */
import { describe, expect, it } from "vitest";
import { faixasDiaOuInstante, instanteNoPeriodo, lerPeriodo } from "@/lib/periodo";
import { whereOrdens } from "@/lib/listas/filtros";

const Z = (iso: string) => new Date(iso);
type F = { gte?: Date; lt?: Date; gt?: Date; equals?: Date };
const dentro = (f: F, d: Date) =>
  (f.equals ? d.getTime() === f.equals.getTime() : true) && (!f.gte || d >= f.gte) && (!f.lt || d < f.lt) && (!f.gt || d > f.gt);
const noPeriodo = (fs: F[], d: Date) => fs.some((f) => dentro(f, d));

// 00:03 de 01/12/2026 em Brasília (03:03 UTC) — o instante do CI #771
const AGORA = Z("2026-12-01T03:03:00.000Z");

describe("período na virada do mês em Brasília", () => {
  it("'Este mês' às 00:03 de 01/12 em Brasília é dezembro (mês e pontas no fuso de Brasília)", () => {
    const p = lerPeriodo({}, AGORA, { padrao: "mes" });
    expect(p.mes).toBe("2026-12");
    expect([p.gte?.toISOString(), p.lt?.toISOString()]).toEqual(["2026-12-01T03:00:00.000Z", "2027-01-01T03:00:00.000Z"]);
    // Às 23:49 de 30/11 em Brasília (02:49 UTC de 01/12) ainda é novembro
    expect(lerPeriodo({}, Z("2026-12-01T02:49:00.000Z"), { padrao: "mes" }).mes).toBe("2026-11");
  });

  it("previsão: a última noite de novembro fica FORA de dezembro; o dia civil 01/12 e a última noite de dezembro DENTRO; o dia civil 01/01 FORA", () => {
    const fs = faixasDiaOuInstante(lerPeriodo({}, AGORA, { padrao: "mes" }))!;
    const casos: [string, string, boolean][] = [
      ["2026-12-01T02:03:00.000Z", "instante 23:03 de 30/11 em Brasília", false],
      ["2026-12-01T00:30:00.000Z", "instante 21:30 de 30/11 em Brasília", false],
      ["2026-12-01T00:00:00.000Z", "dia civil 01/12", true],
      ["2026-12-01T03:00:00.000Z", "instante 00:00 de 01/12 em Brasília", true],
      ["2026-12-15T00:00:00.000Z", "dia civil 15/12", true],
      ["2026-12-15T17:00:00.000Z", "instante 14:00 de 15/12", true],
      ["2026-12-31T00:00:00.000Z", "dia civil 31/12", true],
      ["2027-01-01T01:30:00.000Z", "instante 22:30 de 31/12 em Brasília", true],
      ["2027-01-01T00:00:00.000Z", "dia civil 01/01", false],
      ["2027-01-01T03:00:00.000Z", "instante 00:00 de 01/01 em Brasília", false],
      ["2026-11-30T00:00:00.000Z", "dia civil 30/11", false],
    ];
    for (const [iso, rotulo, esperado] of casos) expect(noPeriodo(fs, Z(iso)), rotulo).toBe(esperado);
  });

  it("intervalo aberto de um lado e 'todo o período'", () => {
    const desde = faixasDiaOuInstante(lerPeriodo({ de: "2026-12-01" }, AGORA))!;
    expect(noPeriodo(desde, Z("2026-12-01T02:03:00.000Z"))).toBe(false); // 23:03 de 30/11
    expect(noPeriodo(desde, Z("2026-12-01T00:00:00.000Z"))).toBe(true); // dia civil 01/12
    expect(noPeriodo(desde, Z("2030-01-01T00:00:00.000Z"))).toBe(true);
    const ate = faixasDiaOuInstante(lerPeriodo({ ate: "2026-11-30" }, AGORA))!;
    expect(noPeriodo(ate, Z("2026-12-01T02:03:00.000Z"))).toBe(true); // 23:03 de 30/11
    expect(noPeriodo(ate, Z("2026-12-01T00:00:00.000Z"))).toBe(false); // dia civil 01/12
    expect(faixasDiaOuInstante(lerPeriodo({ periodo: "todos" }, AGORA, { permitirTodos: true }))).toBeNull();
  });

  it("a lista de OS (e a sugestão da busca, que usa o mesmo where) filtra a previsão por essas faixas", () => {
    const w = whereOrdens("e1", { mes: "2026-12" }, AGORA); // sem o mês, a lista abre com todas (linha 20)
    const ou = JSON.parse(JSON.stringify(w.AND ?? w)).flatMap((c: any) => c.OR ?? []);
    const previsoes = ou.filter((c: any) => c.previsaoConclusao).map((c: any) => c.previsaoConclusao);
    expect(previsoes).toEqual([
      { gte: "2026-12-01T03:00:00.000Z", lt: "2027-01-01T00:00:00.000Z" },
      { equals: "2026-12-01T00:00:00.000Z" },
      { gt: "2027-01-01T00:00:00.000Z", lt: "2027-01-01T03:00:00.000Z" },
    ]);
  });

  it("atendimento do cliente: a OS aberta às 22h de 30/11 em Brasília é de novembro, não de dezembro", () => {
    const dez = lerPeriodo({}, AGORA, { padrao: "mes" });
    expect(instanteNoPeriodo(dez, "2026-12-01T01:00:00.000Z")).toBe(false); // 22:00 de 30/11
    expect(instanteNoPeriodo(dez, "2026-12-01T03:30:00.000Z")).toBe(true); // 00:30 de 01/12
    expect(instanteNoPeriodo(lerPeriodo({ mes: "2026-11" }, AGORA), "2026-12-01T01:00:00.000Z")).toBe(true);
    expect(instanteNoPeriodo(lerPeriodo({ periodo: "todos" }, AGORA, { permitirTodos: true }), "1999-01-01T00:00:00.000Z")).toBe(true);
  });
});
