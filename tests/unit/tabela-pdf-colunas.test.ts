/**
 * As colunas do PDF dos relatórios (lib/relatorios/tabela-exportar › colunasDoPdf): a largura sai do conteúdo, o título
 * não quebra no meio da palavra e a última coluna não vai sozinha para outra leva de folhas.
 */
import { describe, expect, it } from "vitest";
import { colunasDoPdf, desenharTabela } from "@/lib/relatorios/tabela-exportar";
import type { SecaoTabela } from "@/lib/relatorios/tabela";

const UTIL = 757.89; // A4 deitada, sem as margens
const medir = (t: string, negrito: boolean) => t.length * (negrito ? 4.9 : 4.5);
const soma = (l: number[]) => l.reduce((t, x) => t + x, 0);
const linhas = (n: number, celulas: (i: number) => SecaoTabela["linhas"][number]["celulas"]) => Array.from({ length: n }, (_, i) => ({ celulas: celulas(i) }));

const MARGEM: SecaoTabela = {
  titulo: "Margem por OS",
  colunas: [{ titulo: "OS" }, { titulo: "Cliente", largura: 34 }, ...["Receita", "Material", "Mão de obra", "Despesa de campo", "Custo total", "Lucro bruto"].map((titulo) => ({ titulo, tipo: "valor" as const })), { titulo: "Margem", tipo: "percentual" }],
  linhas: linhas(50, (i) => [`OS-${10000 + i}`, `Condomínio Exemplo ${i}`, 3000, -120.5, -86.72, 0, -207.22, 2792.78, 93.1]),
};

describe("as colunas do PDF", () => {
  it("a Margem cabe inteira: nove colunas numa leva só, e o código da OS não toma a largura do cliente", () => {
    const { larguras, blocos } = colunasDoPdf(MARGEM, UTIL, medir);
    expect(blocos).toEqual([[1, 2, 3, 4, 5, 6, 7, 8]]);
    expect(soma(larguras)).toBeLessThan(UTIL - medir("OS-10000", false));
    expect(larguras[0]).toBeGreaterThanOrEqual(medir("Condomínio Exemplo 49", false));
  });

  it("o título não quebra no meio da palavra e a data com a hora fica numa linha", () => {
    const s: SecaoTabela = {
      titulo: "Movimentações", colunas: [{ titulo: "Produto" }, { titulo: "Data", largura: 12 }, { titulo: "Vencimento", largura: 12 }, { titulo: "Negociação", largura: 12 }],
      linhas: linhas(10, () => ["Filtro", "20/12/2026, 09:00", "20/12/2026", "Avulsa"]),
    };
    const { larguras } = colunasDoPdf(s, UTIL, medir);
    expect(larguras[0]).toBeGreaterThanOrEqual(medir("20/12/2026, 09:00", false) + 12);
    expect(larguras[1]).toBeGreaterThanOrEqual(medir("Vencimento", true) + 12);
    expect(larguras[2]).toBeGreaterThanOrEqual(medir("Negociação", true) + 12);
  });

  it("um nome fora do comum não alarga a coluna, e o texto cheio ainda cabe no aperto", () => {
    const comum = colunasDoPdf(MARGEM, UTIL, medir).larguras[0];
    const s = { ...MARGEM, linhas: [...MARGEM.linhas, ...linhas(1, () => ["OS-1", "Condomínio ".repeat(12), 1, 1, 1, 1, 1, 1, 1])] };
    expect(colunasDoPdf(s, UTIL, medir).larguras[0]).toBeCloseTo(comum, 5);
    // Recebimentos: seis textos e cinco valores
    const baixas: SecaoTabela = {
      titulo: "Recebimentos", colunas: [...["Data da baixa", "Cliente", "Descrição", "Categoria", "Centro de custo", "Conta e forma"].map((titulo) => ({ titulo })), ...["Valor da parcela", "Juros e multa", "Desconto", "Tarifa", "Recebido"].map((titulo) => ({ titulo, tipo: "valor" as const }))],
      linhas: linhas(30, () => ["28/05/2026", "Restaurante Exemplo 427", "Serviço — OS-03923", "Descontos incondicionais", "Administrativo", "Conta principal, PIX", 12500, 80, 0, 3.49, 12576.51]),
    };
    expect(colunasDoPdf(baixas, UTIL, medir).blocos).toHaveLength(1);
  });

  it("o que não cabe segue em blocos, com a 1ª coluna em todos", () => {
    const dre: SecaoTabela = { titulo: "DRE", colunas: [{ titulo: "Categoria" }, ...Array.from({ length: 13 }, (_, i) => ({ titulo: `mês ${i}`, tipo: "valor" as const }))], linhas: linhas(5, () => ["Receitas operacionais brutas", ...Array(13).fill(-1234567.89)]) };
    const { blocos } = colunasDoPdf(dre, UTIL, medir);
    expect(blocos.length).toBeGreaterThan(1);
    expect(blocos.flat()).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
  });

  it("no arquivo, as 50 linhas da Margem saem em 3 folhas, sem repetir as linhas para a última coluna", async () => {
    const r = await desenharTabela({ relatorio: { titulo: "Margem", arquivo: "m", filtros: ["Período: 2026"], secoes: [MARGEM] }, empresa: { nome: "Empresa Exemplo", cnpj: "" }, geradoEm: "24/12/2026 às 08:00" });
    expect(r.folhas).toBeLessThanOrEqual(3);
  });
});
