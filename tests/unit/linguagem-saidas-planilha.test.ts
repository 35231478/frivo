/**
 * Linguagem (9): o que sai do sistema. Na planilha do Excel o valor em reais sai como 1.234,56 e o percentual
 * como 12,5 (o formato da célula; o número continua número, a planilha soma). Nas mensagens, o valor tem ponto de
 * milhar e vírgula, como na tela.
 */
import { describe, expect, it } from "vitest";
import { gerarXlsx, lerXlsx } from "@/lib/folha/planilha";
import { planilhaDaTabela } from "@/lib/relatorios/tabela-exportar";
import { REGRA_PADRAO, retencoesAutomaticas } from "@/lib/financeiro/regra-retencao";
import { validarParcial } from "@/lib/faturamento/fatura";

/** O gerarZip grava sem compactar: o XML de cada parte fica legível no próprio arquivo */
const xml = (b: Buffer) => b.toString("utf8");

describe("planilha: valor e percentual no formato brasileiro", () => {
  it("as colunas marcadas como valor e percentual ganham o formato; o resto e o cabeçalho ficam como estão", () => {
    const b = gerarXlsx([{ nome: "Teste", linhas: [["Etapa", "Qtd", "%", "Valor"], ["Aprovado", 3, 37.5, 12178.8]], formatos: [undefined, undefined, "percentual", "valor"] }]);
    const x = xml(b);
    expect(x).toContain('<numFmt numFmtId="164" formatCode="0.0"/>');
    expect(x).toContain('<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>');
    expect(x).toContain('<c r="B2"><v>3</v></c>');
    expect(x).toContain('<c r="C2" s="3"><v>37.5</v></c>');
    expect(x).toContain('<c r="D2" s="2"><v>12178.8</v></c>');
    expect(x).toContain('<c r="D1" t="inlineStr" s="1">');
    // o número continua número: a leitura devolve o mesmo valor
    expect(lerXlsx(b)[1]).toEqual(["Aprovado", 3, 37.5, 12178.8]);
  });

  it("sem formatos, a planilha sai como antes", () => {
    const x = xml(gerarXlsx([{ nome: "A", linhas: [["Valor"], [10]] }]));
    expect(x).toContain('<c r="A2"><v>10</v></c>');
  });

  it("os relatórios em tabela usam o tipo da coluna (valor e percentual)", () => {
    const x = xml(planilhaDaTabela({
      titulo: "Situação dos orçamentos", filtros: [], arquivo: "x",
      secoes: [{ titulo: "Por etapa", colunas: [{ titulo: "Etapa" }, { titulo: "Orçamentos", tipo: "numero" }, { titulo: "%", tipo: "percentual" }, { titulo: "Valor", tipo: "valor" }], linhas: [{ celulas: ["Aprovado", 3, 37.5, 6548.8] }] }],
    }, "22/12/2026 às 10:00"));
    expect(x).toContain('<c r="B2"><v>3</v></c>');
    expect(x).toContain('<c r="C2" s="3"><v>37.5</v></c>');
    expect(x).toContain('<c r="D2" s="2"><v>6548.8</v></c>');
  });
});

describe("mensagens: valor com ponto de milhar e vírgula", () => {
  it("regra de retenção: o limite sai como R$ 5.000,00", () => {
    const regra = { ...REGRA_PADRAO, ativa: true, csrf: { ...REGRA_PADRAO.csrf, modo: "ACIMA_LIMITE" as const, limite: 5000 } };
    expect(retencoesAutomaticas(4000, "NORMAL", regra).motivos).toContain("PIS, COFINS e CSLL: nota até R$ 5.000,00, sem retenção.");
  });

  it("fatura parcial acima do saldo: R$ 1.250,50 e R$ 1.000,00", () => {
    expect(validarParcial({ total: 2000, saldo: 1000 }, { valor: 1250.5 })).toEqual({ ok: false, erro: "A parte (R$ 1.250,50) passa do saldo a faturar (R$ 1.000,00)." });
  });
});
