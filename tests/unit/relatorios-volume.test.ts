import { describe, expect, it, vi } from "vitest";
import { emLotesDeIds, lotesDeIds, LOTE_IDS } from "@/lib/lotes-ids";
import { paginaDoRelatorio } from "@/lib/relatorios/pagina";

/** Relatórios com volume grande (docs/financeiro/relatorios-volume.md): os lotes de ids e a página da lista */
describe("consultas com muitos ids, em lotes", () => {
  it("parte os ids abaixo do limite do PostgreSQL (32.767 parâmetros)", () => {
    expect(LOTE_IDS).toBeLessThan(32_767);
    const ids = Array.from({ length: 42_906 }, (_, i) => `id${i}`);
    const lotes = lotesDeIds(ids);
    expect(lotes.map((l) => l.length)).toEqual([10_000, 10_000, 10_000, 10_000, 2_906]);
    expect(lotes.flat()).toEqual(ids);
    expect(lotesDeIds([])).toEqual([]);
  });

  it("junta o resultado de cada lote, na ordem; sem ids, nem consulta", async () => {
    const consulta = vi.fn(async (lote: number[]) => lote.map((n) => n * 2));
    expect(await emLotesDeIds([1, 2, 3, 4, 5], consulta, 2)).toEqual([2, 4, 6, 8, 10]);
    expect(consulta).toHaveBeenCalledTimes(3);
    consulta.mockClear();
    expect(await emLotesDeIds([], consulta)).toEqual([]);
    expect(consulta).not.toHaveBeenCalled();
  });
});

describe("a página da lista de um relatório", () => {
  const linhas = Array.from({ length: 120 }, (_, i) => i + 1);

  it("50 por página; a página e o tamanho vêm da URL", () => {
    expect(paginaDoRelatorio(linhas, {})).toMatchObject({ pagina: 1, porPagina: 50, total: 120 });
    expect(paginaDoRelatorio(linhas, {}).linhas).toEqual(linhas.slice(0, 50));
    const p3 = paginaDoRelatorio(linhas, { pagina: "3" });
    expect(p3.linhas).toEqual([101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120]);
    expect(paginaDoRelatorio(linhas, { por: "100", pagina: "2" }).linhas).toHaveLength(20);
  });

  it("página além do fim vira a última; tamanho fora da lista vira 50; lista vazia fica na 1", () => {
    expect(paginaDoRelatorio(linhas, { pagina: "99" })).toMatchObject({ pagina: 3, total: 120 });
    expect(paginaDoRelatorio(linhas, { por: "7" }).porPagina).toBe(50);
    expect(paginaDoRelatorio([], { pagina: "4" })).toEqual({ linhas: [], pagina: 1, porPagina: 50, total: 0 });
  });
});
