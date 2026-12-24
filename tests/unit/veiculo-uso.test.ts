import { describe, expect, it } from "vitest";
import { fimDoChecklist, quemEstava, usoPorDia, type UsoDoVeiculo } from "@/lib/veiculos/uso";

const em = (s: string) => new Date(`${s}:00-03:00`);
const uso = (o: Partial<UsoDoVeiculo> & Pick<UsoDoVeiculo, "inicio">): UsoDoVeiculo => ({ tecnicoId: "gil", nome: "Gil", origem: "checklist", fim: null, ...o });
const RESP = { id: "ana", nome: "Ana" };

describe("quem estava com o veículo", () => {
  const manha = uso({ inicio: em("2026-12-17T07:10"), fim: em("2026-12-17T13:00") });
  const tarde = uso({ tecnicoId: "ivo", nome: "Ivo", inicio: em("2026-12-17T13:00") });
  const os = uso({ tecnicoId: "leo", nome: "Leo", origem: "atividade", inicio: em("2026-12-17T14:00"), fim: em("2026-12-17T15:30"), os: "OS-9" });

  it("a OS em execução na hora vale mais que o checklist", () => {
    expect(quemEstava([manha, tarde, os], em("2026-12-17T15:20"), RESP)).toEqual({ tecnicoId: "leo", nome: "Leo", certeza: "uso", motivo: "OS-9, das 14:00 às 15:30" });
  });
  it("na troca no meio do dia, cada hora tem a sua pessoa", () => {
    expect(quemEstava([manha, tarde], em("2026-12-17T12:59"), RESP)?.nome).toBe("Gil");
    expect(quemEstava([manha, tarde], em("2026-12-17T16:00"), RESP)?.nome).toBe("Ivo");
  });
  it("antes do primeiro checklist do dia, quem fez o checklist", () => {
    expect(quemEstava([manha, tarde], em("2026-12-17T06:50"), RESP)).toMatchObject({ nome: "Gil", certeza: "uso", motivo: "Checklist do dia, às 07:10" });
  });
  it("a dupla que saiu junta: os dois nomes, sem apontar um condutor", () => {
    const dupla = [uso({ inicio: em("2026-12-17T07:10") }), uso({ tecnicoId: "hugo", nome: "Hugo", inicio: em("2026-12-17T07:20") })];
    const os2 = uso({ origem: "atividade", inicio: em("2026-12-17T14:00"), fim: em("2026-12-17T15:30"), os: "OS-9" });
    for (const h of ["06:50", "11:00", "15:20"]) expect(quemEstava([...dupla, os2], em(`2026-12-17T${h}`), RESP)).toMatchObject({ tecnicoId: null, nome: "Gil e Hugo", certeza: "varios" });
    // Entre um checklist e o outro, só o primeiro tinha saído
    expect(quemEstava(dupla, em("2026-12-17T07:15"), RESP)).toMatchObject({ nome: "Gil", certeza: "uso" });
    // Um deles pegou outro veículo no meio do dia: fica o outro
    expect(quemEstava([{ ...dupla[0], fim: em("2026-12-17T10:00") }, dupla[1]], em("2026-12-17T11:00"), RESP)).toMatchObject({ nome: "Hugo", certeza: "uso" });
  });
  it("dia sem uso: o último a usar, dito como indício; depois, o responsável; sem nada, ninguém", () => {
    expect(quemEstava([tarde], em("2026-12-19T10:00"), RESP)).toMatchObject({ nome: "Ivo", certeza: "ultimo" });
    expect(quemEstava([tarde], em("2027-02-19T10:00"), RESP)).toMatchObject({ nome: "Ana", certeza: "cadastro" });
    expect(quemEstava([], em("2026-12-19T10:00"), null)).toBeNull();
  });
  it("o dia é o de Brasília: 22h do dia 17 não cai no dia 18", () => {
    expect(quemEstava([tarde], em("2026-12-17T22:30"), null)).toMatchObject({ nome: "Ivo", certeza: "uso" });
  });
});

describe("o uso por dia", () => {
  it("o checklist acaba quando a pessoa pega outro veículo ou outra pessoa pega este", () => {
    const c = { veiculoId: "v1", colaboradorId: "gil", criadoEm: em("2026-12-17T07:10") };
    const outroCarro = { veiculoId: "v2", colaboradorId: "gil", criadoEm: em("2026-12-17T13:00") };
    expect(fimDoChecklist(c, [c, outroCarro])).toEqual(outroCarro.criadoEm);
    expect(fimDoChecklist(c, [c, { ...outroCarro, veiculoId: "v1", colaboradorId: "ivo" }])).toEqual(outroCarro.criadoEm);
    expect(fimDoChecklist(c, [c, { veiculoId: "v1", colaboradorId: "hugo", criadoEm: em("2026-12-17T07:20") }])).toBeNull();
    // Outra pessoa em outro veículo, e o dia seguinte, não mudam nada
    expect(fimDoChecklist(c, [c, { ...outroCarro, colaboradorId: "ivo" }, { ...outroCarro, criadoEm: em("2026-12-18T07:00") }])).toBeNull();
  });
  it("uma linha por pessoa e dia, com as OS e o hodômetro da saída", () => {
    const l = usoPorDia([
      uso({ inicio: em("2026-12-17T07:10"), km: 100 }), uso({ origem: "atividade", inicio: em("2026-12-17T09:00"), fim: em("2026-12-17T11:00"), os: "OS-1" }),
      uso({ tecnicoId: "ivo", nome: "Ivo", inicio: em("2026-12-18T07:00") }),
    ]);
    expect(l.map((x) => [x.dia, x.nome, x.das, x.ate, x.km, x.os])).toEqual([["2026-12-18", "Ivo", "07:00", null, null, []], ["2026-12-17", "Gil", "07:10", "11:00", 100, ["OS-1"]]]);
  });
});
