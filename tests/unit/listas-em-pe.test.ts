/** Tablet em pé (24/12): na lista estreita o texto não passa por cima da coluna do lado e o telefone sai inteiro */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LARGURA_ELASTICA, pisoDaColuna, PISO_TELEFONE, pisoDoConteudo } from "@/lib/listagem/caber";

describe("listas no tablet em pé", () => {
  it("a coluna do telefone nunca corta o número", () => {
    const minimo = pisoDoConteudo("Telefone");
    expect(minimo).toBe(PISO_TELEFONE);
    expect(pisoDaColuna("Telefone", 150, { minimo })).toBe(PISO_TELEFONE);
    expect(pisoDoConteudo("Cliente")).toBeUndefined();
  });
  it("o texto para na borda da coluna; ações e coluna presa continuam sem recorte, e no papel sai inteiro", () => {
    const tabela = readFileSync("components/listagem/tabela-pro.tsx", "utf8");
    expect(tabela).toContain('const NA_COLUNA = "overflow-x-clip text-ellipsis print:overflow-visible";');
    expect(tabela).toContain("!c.fixa && !c.grudada && cn(NA_COLUNA,");
    // a data que passava 4 px para dentro do respiro continua inteira; a medição das colunas guarda o respiro
    expect(tabela).toContain('"[table[data-tabela-planilha]_&]:pr-0"');
    expect(tabela).toMatch(/<table className=\{[^\n]*data-tabela-planilha/);
  });
  it("ARTs a 768 (720 px de tabela): os mínimos somam menos que a tela, e a Situação não sai da lista", () => {
    const tela = readFileSync("components/arts/arts-tela.tsx", "utf8");
    const colunas = [...tela.slice(tela.indexOf("const COLUNAS_ARTS"), tela.indexOf("];")).matchAll(/titulo: "([^"]+)"[^}\n]*/g)].map((m) => ({ titulo: m[1], largura: Number(m[0].match(/largura: (\d+)/)?.[1] ?? 0), minimo: Number(m[0].match(/minimo: (\d+)/)?.[1] ?? 0) || undefined }));
    expect(colunas).toHaveLength(6);
    expect(colunas.reduce((s, c) => s + (c.largura ? pisoDaColuna(c.titulo, c.largura, { minimo: c.minimo }) : LARGURA_ELASTICA), 0)).toBeLessThanOrEqual(720);
  });
});
