/** A transferência de um veículo para outro: as duas pontas gravadas são uma só (lib/estoque/transferencia-par) */
import { describe, expect, it } from "vitest";
import { paresDeVeiculos, type PontaDeTransferencia } from "@/lib/estoque/transferencia-par";

const em = new Date("2026-12-30T22:58:16.062Z");
const ponta = (id: string, veiculoId: string, quantidade: number, p: Partial<PontaDeTransferencia> = {}): PontaDeTransferencia =>
  ({ id, veiculoId, quantidade, produtoId: "gas", criadoEm: em, localId: null, origem: "MANUAL", criadoPorId: "u1", ...p });
const pares = (l: PontaDeTransferencia[]) => [...paresDeVeiculos(l)].map(([a, b]) => `${a}>${b.id}`).sort();

describe("pontas da transferência entre veículos", () => {
  it("sai de um e entra no outro: um par, visto dos dois lados", () => {
    expect(pares([ponta("a", "v2", -2.125), ponta("b", "v1", 2.125)])).toEqual(["a>b", "b>a"]);
  });
  it("dois produtos e duas quantidades iguais no mesmo instante: cada um com o seu, sem repetir", () => {
    expect(pares([ponta("a", "v2", -1), ponta("b", "v1", 1), ponta("c", "v3", -1), ponta("d", "v1", 1), ponta("e", "v1", 1, { produtoId: "fita" })])).toEqual(["a>b", "b>a", "c>d", "d>c"]);
  });
  it("não junta: ida e volta do mesmo veículo, outra hora, outra pessoa, outra quantidade, com local ou vinda do app", () => {
    const saida = ponta("a", "v2", -1);
    for (const p of [ponta("b", "v2", 1), ponta("b", "v1", 1, { criadoEm: new Date(+em + 1) }), ponta("b", "v1", 1, { criadoPorId: "u2" }), ponta("b", "v1", 1.001),
      ponta("b", "v1", 1, { localId: "filial" }), ponta("b", "v1", 1, { origem: "APP" })]) expect(pares([saida, p])).toEqual([]);
  });
});
