/** Frente E, item 8 — as regras puras dos Impostos por nota fiscal (lib/financeiro/impostos-notas.ts) */
import { describe, expect, it } from "vitest";
import {
  arquivoImpostosNotas, federaisDaNota, federaisPorItem, filtroIssDaUrl, hrefImpostosNotas, montarImpostosNotas, tabelaImpostosNotas,
} from "@/lib/financeiro/impostos-notas";

describe("Impostos por nota (regras puras)", () => {
  it("as federais saem da fatura como na emissão: sem desconto e sem produto, a base é o valor do item", () => {
    const porItem = federaisPorItem({ valorTotal: 1000, valorLiquido: 1000, itens: [{ id: "a", tipo: "SERVICO", valorTotal: 1000 }], retencoes: { retInssAliquota: 11, retIrAliquota: 1.5 } });
    expect(porItem.get("a")).toEqual({ pis: 0, cofins: 0, ir: 15, csll: 0, inss: 110 });
    expect(federaisDaNota(["a", null, "x"], porItem)).toEqual({ pis: 0, cofins: 0, ir: 15, csll: 0, inss: 110 });
    expect(federaisDaNota([null], porItem)).toEqual({ pis: 0, cofins: 0, ir: 0, csll: 0, inss: 0 });
  });

  it("ISS retido entra no total retido; o filtro e a ordem", () => {
    const base = { clienteId: "c", cliente: "C", fatura: null, valorDesconto: 0, federais: { pis: 0, cofins: 0, ir: 0, csll: 0, inss: 10 } };
    const r = montarImpostosNotas([
      { ...base, id: "2", numero: "10", dia: "2026-03-02", valorServicos: 100, aliquotaIss: 5, issRetido: true },
      { ...base, id: "1", numero: "9", dia: "2026-03-02", valorServicos: 200, aliquotaIss: null, issRetido: false },
    ]);
    expect(r.linhas.map((l) => [l.numero, l.iss, l.totalRetido, l.liquido])).toEqual([["9", 0, 10, 190], ["10", 5, 15, 85]]);
    expect(r.total.issRetido).toBe(5);
    expect(montarImpostosNotas(r.linhas, "recolher").linhas.map((l) => l.numero)).toEqual(["9"]);
    expect(filtroIssDaUrl("retido")).toBe("retido");
    expect(filtroIssDaUrl("x")).toBeNull();
  });

  it("endereços, arquivos e o Exportar", () => {
    expect(hrefImpostosNotas({ iss: "retido", mes: "2026-03" })).toBe("/financeiro/relatorios/impostos-notas?iss=retido&mes=2026-03");
    expect(hrefImpostosNotas({}, "csv")).toBe("/api/financeiro/relatorios/impostos-notas?formato=csv");
    expect(hrefImpostosNotas({ situacao: "canceladas", cliente: "c1", mes: "2026-03" }, "pdf")).toBe("/api/financeiro/relatorios/impostos-notas?formato=pdf&cliente=c1&mes=2026-03&situacao=canceladas");
    expect(hrefImpostosNotas({ situacao: "autorizadas" })).toBe("/financeiro/relatorios/impostos-notas");
    expect(arquivoImpostosNotas(null, "2026-03")).toBe("impostos-por-nota-2026-03");
    expect(arquivoImpostosNotas({ de: "2026-01-01", ate: "2026-12-31" })).toBe("impostos-por-nota-2026");
    const t = tabelaImpostosNotas(montarImpostosNotas([]), { rotuloPeriodo: "março de 2026", filtro: "retido", arquivo: "x" });
    expect(t.filtros).toEqual(["Autorização: março de 2026", "ISS retido pelo tomador"]);
    expect(t.secoes[0].colunas.map((c) => c.titulo).slice(7, 15)).toEqual(["ISS", "ISS retido", "PIS", "COFINS", "IRRF", "CSLL", "INSS", "Total retido"]);
  });
});
