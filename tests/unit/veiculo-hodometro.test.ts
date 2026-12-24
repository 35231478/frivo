/** O hodômetro do veículo: ler o número, avisar a leitura menor e contar os quilômetros do período (regras puras) */
import { describe, expect, it } from "vitest";
import { avisoKm, kmRodados, lerKm, somaKm, textoKm, trechosDasLeituras, ultimaValida } from "@/lib/veiculos/hodometro";
import { faltaHodometro, HODOMETRO_VAZIO } from "@/components/veiculos/campo-hodometro";
import { envioDiarioSchema } from "@/lib/checklist-diario/envio";

const L = (km: number, noPeriodo = true) => ({ km, noPeriodo });

describe("hodômetro", () => {
  it("lê o número com ponto, espaço ou km; recusa letra, sinal, decimal e número longo demais", () => {
    expect(["45230", "45.230", " 45 230 km ", "0", "9999999"].map(lerKm)).toEqual([45230, 45230, 45230, 0, 9999999]);
    expect(["", "  ", "abc", "-5", "45230,5", "12345678", null, undefined].map(lerKm)).toEqual(Array(8).fill(null));
  });

  it("avisa a leitura menor que a anterior; igual, maior ou sem anterior não avisa", () => {
    const a = (km: number | null, anterior: number | null) => avisoKm(km === null ? null : { km }, anterior === null ? null : { km: anterior });
    expect(a(45000, 45230)).toBe(`Menor que a leitura anterior: ${textoKm(45230)}.`);
    expect([a(45230, 45230), a(45231, 45230), a(10, null), a(null, 45230)]).toEqual([null, null, null, null]);
  });

  it("avisa o número alto demais para os dias que passaram; sem o dia da anterior (a do cadastro), não", () => {
    const em = (km: number, dia: string) => avisoKm({ km, dia }, { km: 41935, dia: "2026-12-11" });
    expect(em(415500, "2026-12-14")).toBe(`Muito acima da leitura anterior: ${textoKm(41935)}.`);
    expect([em(43935, "2026-12-12"), em(47935, "2026-12-14")]).toEqual([null, null]); // até 2.000 km por dia
    expect(em(43936, "2026-12-12")).not.toBeNull();
    expect(avisoKm({ km: 90000, dia: "2026-12-14" }, { km: 10000 })).toBeNull();
  });

  const S = (...kms: number[]) => kms.map((km, i) => ({ km, dia: `2026-12-${String(i + 1).padStart(2, "0")}` }));
  it("a leitura fora da sequência não vale; a seguinte, certa, volta a valer", () => {
    expect(trechosDasLeituras(S(42048, 42096, 4240, 42192, 42240))).toEqual([0, 0, null, 0, 0]);
    expect(trechosDasLeituras(S(41495, 415500, 41605))).toEqual([0, null, 0]);
    expect(ultimaValida(S(42048, 42096, 4240))!.km).toBe(42096);
    expect(ultimaValida([])).toBeNull();
  });
  it("o painel trocado: a leitura menor que a de outro dia confirma começa outro trecho, e os rodados somam os dois", () => {
    const trocado = S(99900, 99950, 10, 60, 100);
    expect(trechosDasLeituras(trocado)).toEqual([0, 0, 1, 1, 1]);
    expect(ultimaValida(trocado)!.km).toBe(100);
    expect(kmRodados(trocado.map((l) => ({ ...l, noPeriodo: true })))).toBe(140);
    // No mesmo dia, o colega que copiou o número errado não confirma
    expect(trechosDasLeituras([{ km: 42000, dia: "2026-12-01" }, { km: 4240, dia: "2026-12-02" }, { km: 4241, dia: "2026-12-02" }, { km: 42100, dia: "2026-12-03" }])).toEqual([0, null, null, 0]);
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
