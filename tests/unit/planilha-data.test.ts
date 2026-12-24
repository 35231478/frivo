/**
 * O dia sai como data de verdade na planilha dos relatórios: o Excel ordena, filtra e agrupa por mês. O texto que só
 * parece data ("30/02/2026", "Total") continua texto, e o modelo de importação não muda.
 */
import { describe, expect, it } from "vitest";
import { dataDoExcel, gerarXlsx, lerXlsx } from "@/lib/folha/planilha";
import { planilhaDaTabela } from "@/lib/relatorios/tabela-exportar";
import { FORMATOS_PLANILHA } from "@/lib/financeiro/relacao-contas-exportar";

const xml = (b: Buffer) => b.toString("utf8");

describe("a data na planilha", () => {
  it("vira os dias desde 30/12/1899, com a hora na fração", () => {
    expect(dataDoExcel("01/01/2026")).toEqual({ serie: 46023, comHora: false });
    expect(dataDoExcel("29/02/2024")?.serie).toBe(45351);
    expect(dataDoExcel("21/12/2026 06:00")).toEqual({ serie: 46377.25, comHora: true });
    expect(dataDoExcel("21/12/2026 às 12:00")?.serie).toBe(46377.5);
    expect(dataDoExcel("21/12/2026, 18:00")?.serie).toBe(46377.75); // Movimentações de estoque
  });

  it("o que não é um dia continua texto", () => {
    for (const t of ["", "Total", "30/02/2026", "12/2026", "Vence em 21/12/2026", "21/12/2026 25:00"]) expect(dataDoExcel(t)).toBeNull();
  });

  it("o relatório leva a data com o formato dd/mm/aaaa, o valor como número e o total como texto", () => {
    const b = planilhaDaTabela({
      titulo: "Recebimentos", arquivo: "x", filtros: [],
      secoes: [{
        titulo: "Recebimentos", colunas: [{ titulo: "Data da baixa" }, { titulo: "Cliente" }, { titulo: "Valor", tipo: "valor" }],
        linhas: [{ celulas: ["21/12/2026", "Cliente A", 1234.5] }, { celulas: ["Total", null, 1234.5], estilo: "total" }],
      }],
    }, "24/12/2026 às 08:00");
    expect(lerXlsx(b).slice(1)).toEqual([[46377, "Cliente A", 1234.5], ["Total", null, 1234.5]]);
    expect(xml(b)).toContain('<c r="A2" s="4"><v>46377</v></c>');
    expect(xml(b)).toContain('formatCode="dd/mm/yyyy"');
  });

  it("a Relação de contas leva o vencimento como data; a planilha sem o formato segue com texto", () => {
    expect(FORMATOS_PLANILHA[0]).toBe("data");
    expect(lerXlsx(gerarXlsx([{ nome: "Modelo", linhas: [["Data"], ["21/12/2026"]] }]))[1]).toEqual(["21/12/2026"]);
  });
});
