import { describe, expect, it } from "vitest";
import { consumoDoVeiculo, textoKmPorLitro, type AbastecimentoDoDia, type LeituraDoDia } from "@/lib/veiculos/consumo";

const dia = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
const em = (d: number, h: string) => new Date(`${dia(d)}T${h}:00-03:00`);
const ab = (d: number, litros: number | null, extra: Partial<AbastecimentoDoDia> = {}): AbastecimentoDoDia => ({ dia: dia(d), litros, noPeriodo: true, ultimoEm: null, ...extra });
const le = (d: number, km: number, h = "07:00"): LeituraDoDia => ({ dia: dia(d), km, lidoEm: em(d, h) });

describe("km por litro do veículo", () => {
  it("os quilômetros entre dois abastecimentos, pelos litros do segundo", () => {
    expect(consumoDoVeiculo([ab(1, 38), ab(5, 40)], [le(1, 1000), le(3, 1200), le(5, 1400)])).toEqual({ kmPorLitro: 10, km: 400, litros: 40, trechos: 1 });
    expect(textoKmPorLitro(10)).toBe("10,0");
  });

  it("sem dois abastecimentos seguidos com litros e hodômetro, não há número", () => {
    const l = [le(1, 1000), le(5, 1400), le(9, 1800)];
    expect(consumoDoVeiculo([ab(1, 38)], l), "um só").toBeNull();
    expect(consumoDoVeiculo([ab(1, null), ab(5, 40)], l), "o primeiro sem litros").toBeNull();
    expect(consumoDoVeiculo([ab(1, 38), ab(5, null), ab(9, 40)], l), "o do meio sem litros: não pula").toBeNull();
    expect(consumoDoVeiculo([ab(1, 38), ab(6, 40)], l), "sem leitura no dia").toBeNull();
    expect(consumoDoVeiculo([ab(1, 38), ab(5, 40)], [le(1, 1000), le(5, 1000)]), "não andou").toBeNull();
  });

  it("a leitura errada e o painel trocado não entram", () => {
    expect(consumoDoVeiculo([ab(1, 38), ab(5, 40)], [le(1, 1000), le(5, 14000), le(6, 1450)])).toBeNull();
    expect(consumoDoVeiculo([ab(1, 38), ab(5, 40), ab(9, 30)], [le(1, 90000), le(5, 100), le(9, 400)])).toEqual({ kmPorLitro: 10, km: 300, litros: 30, trechos: 1 });
  });

  it("vale a leitura de antes do abastecimento; o de antes do período só abre o trecho", () => {
    const leituras = [le(1, 1000), le(5, 1400), le(5, 1500, "18:00")];
    expect(consumoDoVeiculo([ab(1, 38), ab(5, 40, { ultimoEm: em(5, "12:00") })], leituras)?.km).toBe(400);
    expect(consumoDoVeiculo([ab(1, 38), ab(5, 40, { ultimoEm: em(5, "19:00") })], leituras)?.km).toBe(500);
    expect(consumoDoVeiculo([ab(1, 38, { noPeriodo: false }), ab(5, 40)], leituras)?.trechos).toBe(1);
    expect(consumoDoVeiculo([ab(1, 38, { noPeriodo: false }), ab(5, 40, { noPeriodo: false })], leituras)).toBeNull();
  });
});
