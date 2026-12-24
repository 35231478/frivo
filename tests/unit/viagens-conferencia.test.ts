/** Viagens × hodômetro (lib/viagens/conferencia): o caminho do dia, os trechos entre leituras e quando a diferença pede conferência */
import { expect, it } from "vitest";
import { ordemDaConferencia, situacaoDaConferencia as sit, trechos, trechosDoHodometro } from "@/lib/viagens/conferencia";

const base = { lat: -16.3, lng: -48.9 }, a = { lat: -16.4, lng: -48.9 }, b = { lat: -16.5, lng: -48.9 };
const v = (id: string, saida: string, destino: typeof a | null, veiculoId: string | null = "v1", tecnicoId = "t1") => ({ id, veiculoId, tecnicoId, dia: saida.slice(0, 10), saida, destino });
const km = (n: number | null | undefined) => (n == null ? n : Math.round(n));

it("empresa → 1ª visita → 2ª → volta; outro veículo e outro dia começam da empresa de novo", () => {
  const r = trechos([v("2", "2026-12-23T12:00", b), v("1", "2026-12-23T10:00", a), v("3", "2026-12-24T10:00", b), v("4", "2026-12-23T11:00", a, null, "t2")], base);
  expect(["1", "2", "3", "4"].map((id) => [km(r.get(id)!.km), km(r.get(id)!.volta)])).toEqual([[14, null], [14, 29], [29, 29], [14, 14]]);
  expect(trechos([v("1", "2026-12-23T10:00", null), v("2", "2026-12-23T12:00", b)], base).get("2")!.km).toBeNull();
});

it("de uma leitura à seguinte: a segunda do mesmo dia não corta o trecho, e o que começa fora do período não entra", () => {
  const l = (dia: string, h: string, n: number) => ({ veiculoId: "v1", dia, lidoEm: `${dia}T${h}`, km: n });
  const r = trechosDoHodometro([l("2026-12-25", "10:00", 1090), l("2026-12-22", "10:00", 1000), l("2026-12-22", "18:00", 1040), l("2026-12-24", "10:00", 1080)], (d) => d <= "2026-12-24");
  expect(r.map((t) => [t.de, t.ate, t.km])).toEqual([["2026-12-22", "2026-12-24", 80], ["2026-12-24", "2026-12-25", 10]]);
});

it("a situação do trecho", () => {
  const c = { viagens: 3, estimado: 40, parcial: false };
  expect([sit({ ...c, hodometro: 55 }), sit({ ...c, hodometro: 60 }), sit({ ...c, hodometro: 61 }), sit({ ...c, hodometro: 10 })]).toEqual(["CONFERE", "CONFERE", "A_MAIS", "A_MENOS"]);
  expect([sit({ ...c, hodometro: null }), sit({ ...c, hodometro: -5 }), sit({ ...c, parcial: true, hodometro: 200 })]).toEqual(["SEM_LEITURA", "LEITURA_MENOR", "PARCIAL"]);
  expect([sit({ viagens: 0, estimado: 0, parcial: false, hodometro: 12 }), sit({ viagens: 0, estimado: 0, parcial: false, hodometro: 90 })]).toEqual(["CONFERE", "SEM_VIAGEM"]);
});

it("na lista, o que pede conferência vem primeiro e o que espera leitura, por último", () => {
  expect([...(["SEM_LEITURA", "CONFERE", "A_MAIS", "PARCIAL", "LEITURA_MENOR"] as const)].sort((a, b) => ordemDaConferencia(a) - ordemDaConferencia(b))).toEqual(["A_MAIS", "LEITURA_MENOR", "CONFERE", "PARCIAL", "SEM_LEITURA"]);
});
