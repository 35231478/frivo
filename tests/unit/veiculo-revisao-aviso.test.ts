/**
 * Mês da frota: o aviso da próxima revisão pela data e pela quilometragem, o que chegar primeiro. Antes, a revisão por
 * quilometragem só aparecia depois de vencida, e nenhuma chegava ao sino. A lista no banco: conferencia-estoque-frota-pg.
 */
import { describe, expect, it } from "vitest";
import { avisoDaRevisao } from "@/lib/veiculos/revisao-aviso";
import { datasAviso } from "@/lib/veiculo-listagem";
import { hrefRevisoes } from "@/lib/alertas/destinos-sino";
import { itemPendencia } from "@/lib/alertas/pendencias";

const datas = datasAviso(new Date("2026-12-24T12:00:00Z"), 30);
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const aviso = (quilometragemAtual: number | null, proximaRevisaoKm: number | null, data?: string) =>
  avisoDaRevisao({ quilometragemAtual, proximaRevisaoKm, proximaRevisaoData: data ? dia(data) : null }, datas);

describe("aviso da próxima revisão", () => {
  it("pela quilometragem: avisa 1.000 km antes, com quanto falta, e vence quando chega", () => {
    expect(aviso(58_999, 60_000)).toBeNull();
    expect(aviso(59_000, 60_000)).toEqual({ situacao: "proxima", km: 60_000, faltam: 1_000 });
    expect(aviso(59_422, 60_000)).toEqual({ situacao: "proxima", km: 60_000, faltam: 578 });
    expect(aviso(60_000, 60_000)).toEqual({ situacao: "vencida", km: 60_000, faltam: null });
  });
  it("pela data: nos dias de aviso da empresa; a de ontem já venceu, a de hoje ainda não", () => {
    expect(aviso(null, null, "2027-01-23")).toMatchObject({ situacao: "proxima", km: null });
    expect(aviso(null, null, "2027-01-24")).toBeNull();
    expect(aviso(null, null, "2026-12-24")).toMatchObject({ situacao: "proxima" });
    expect(aviso(null, null, "2026-12-23")).toMatchObject({ situacao: "vencida", km: null });
  });
  it("vale o que chegar primeiro; sem quilometragem atual, só a data avisa", () => {
    expect(aviso(59_500, 60_000, "2026-12-01")).toMatchObject({ situacao: "vencida", km: null });
    expect(aviso(60_500, 60_000, "2027-06-01")).toMatchObject({ situacao: "vencida", km: 60_000 });
    expect(aviso(59_500, 60_000, "2027-06-01")).toMatchObject({ situacao: "proxima", faltam: 500 });
    expect(aviso(null, 60_000)).toBeNull();
    expect(aviso(59_500, null)).toBeNull();
  });
  it("no sino e nas Pendências: um veículo abre as manutenções dele; mais, a frota com o aviso", () => {
    expect(hrefRevisoes(1, "v1")).toBe("/veiculos/v1/editar?aba=manutencoes");
    expect(itemPendencia("revisoesVeiculo", { revisoesVeiculo: 3, revisaoVeiculoId: null } as never)).toMatchObject({ valor: 3, href: "/veiculos?aviso=revisao" });
  });
});
