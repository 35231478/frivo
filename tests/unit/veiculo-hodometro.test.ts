/** O hodômetro do veículo: ler o número, avisar a leitura menor e contar os quilômetros do período (regras puras) */
import { describe, expect, it } from "vitest";
import { avisoKmMenor, kmRodados, lerKm, somaKm, textoKm } from "@/lib/veiculos/hodometro";
import { faltaHodometro, HODOMETRO_VAZIO } from "@/components/veiculos/campo-hodometro";
import { envioDiarioSchema } from "@/lib/checklist-diario/envio";

const L = (km: number, noPeriodo = true) => ({ km, noPeriodo });

describe("hodômetro", () => {
  it("lê o número com ponto, espaço ou km; recusa letra, sinal, decimal e número longo demais", () => {
    expect(["45230", "45.230", " 45 230 km ", "0", "9999999"].map(lerKm)).toEqual([45230, 45230, 45230, 0, 9999999]);
    expect(["", "  ", "abc", "-5", "45230,5", "12345678", null, undefined].map(lerKm)).toEqual(Array(8).fill(null));
  });

  it("avisa a leitura menor que a anterior; igual, maior ou sem anterior não avisa", () => {
    expect(avisoKmMenor(45000, 45230)).toBe(`Menor que a leitura anterior: ${textoKm(45230)}.`);
    expect([avisoKmMenor(45230, 45230), avisoKmMenor(45231, 45230), avisoKmMenor(10, null), avisoKmMenor(null, 45230)]).toEqual([null, null, null, null]);
  });

  it("quilômetros do período: da última leitura antes dele até a última dentro dele", () => {
    expect(kmRodados([L(900, false), L(1000, false), L(1050), L(1200)])).toBe(200);
    expect(kmRodados([L(1000), L(1200)])).toBe(200); // sem leitura antes: a primeira do período
    expect(kmRodados([L(1000, false), L(1080)])).toBe(80);
    expect(kmRodados([L(1000), L(1000)])).toBe(0);
    expect(kmRodados([L(1000), L(100), L(1200)])).toBe(200); // um número errado no meio não muda a conta
  });

  it("sem leitura que baste, ou com a última menor que a primeira: não dá número", () => {
    expect([kmRodados([]), kmRodados([L(1000)]), kmRodados([L(1000, false)]), kmRodados([L(1000), L(900)])]).toEqual([null, null, null, null]);
    expect([somaKm([null, 10, 5]), somaKm([null, null]), somaKm([])]).toEqual([15, null, null]);
  });

  it("o campo do app: pede o número, e o painel sem leitura libera", () => {
    expect(faltaHodometro(HODOMETRO_VAZIO)).toBe("Informe a quilometragem do painel.");
    expect(faltaHodometro({ ...HODOMETRO_VAZIO, texto: "abc" })).toBe("Quilometragem inválida. Use só números.");
    expect([faltaHodometro({ ...HODOMETRO_VAZIO, texto: "45.230" }), faltaHodometro({ ...HODOMETRO_VAZIO, semLeitura: true })]).toEqual([null, null]);
  });

  it("o envio aceita a quilometragem, com ou sem foto, e o envio antigo sem ela; recusa negativo e decimal", () => {
    const base = { clientId: "11111111-1111-4111-8111-111111111111", dia: "2027-01-04", feitoEm: "2027-01-04T12:00:00.000Z", veiculoId: "v1", situacao: "FEITO", templateId: "t", itens: [{ itemTemplateId: "i", valor: "OK" }] };
    const vale = (hodometro?: unknown) => envioDiarioSchema.safeParse({ ...base, ...(hodometro !== undefined && { hodometro }) }).success;
    expect([vale(), vale({ km: 45230 }), vale({ km: 45230, foto: null }), vale({ km: 0, foto: "data:image/jpeg;base64,AAAA" })]).toEqual([true, true, true, true]);
    expect([vale({ km: -1 }), vale({ km: 1.5 }), vale({ km: 10_000_000 }), vale({ km: "45230" })]).toEqual([false, false, false, false]);
  });
});
