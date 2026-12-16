/**
 * Anotação do Edione (varredura operacional, PR 6): no veículo, o campo Equipe só aparece se o motorista tem equipe,
 * e é só leitura (lib/veiculos/equipe-do-motorista). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { equipesDoMotorista } from "@/lib/veiculos/equipe-do-motorista";

const EQUIPES = [
  { id: "eqN", nome: "Norte", liderId: "t1", membroIds: ["t2"] },
  { id: "eqA", nome: "Alfa", liderId: null, membroIds: ["t1", "t3"] },
  { id: "eqS", nome: "Sul", liderId: "t4", membroIds: [] },
];

describe("a equipe do motorista", () => {
  it("as equipes em que ele é líder ou membro, por nome", () => {
    expect(equipesDoMotorista(EQUIPES, "t1")).toEqual([{ id: "eqA", nome: "Alfa" }, { id: "eqN", nome: "Norte" }]);
    expect(equipesDoMotorista(EQUIPES, "t2")).toEqual([{ id: "eqN", nome: "Norte" }]);
    expect(equipesDoMotorista(EQUIPES, "t4")).toEqual([{ id: "eqS", nome: "Sul" }]);
  });

  it("sem motorista, ou motorista sem equipe: nada (o campo some)", () => {
    expect(equipesDoMotorista(EQUIPES, "")).toEqual([]);
    expect(equipesDoMotorista(EQUIPES, null)).toEqual([]);
    expect(equipesDoMotorista(EQUIPES, "t9")).toEqual([]);
    expect(equipesDoMotorista([], "t1")).toEqual([]);
  });

  it("a edição do veículo sem a equipe no pedido mantém a gravada (o vínculo é no cadastro da equipe)", () => {
    const rota = readFileSync(path.resolve(__dirname, "../../app/api/veiculos/[id]/route.ts"), "utf8");
    expect(rota).toContain("...(equipeId !== undefined && { equipeId: equipeId || null })");
    expect(rota).not.toContain("      equipeId: equipeId || null,");
  });
});
