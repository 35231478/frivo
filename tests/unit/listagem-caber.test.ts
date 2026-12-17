/**
 * A tabela cabe na tela (anotação do Edione, 17/12): as colunas com `sai` saem, na ordem, só enquanto a soma passa
 * da largura disponível.
 */
import { describe, expect, it } from "vitest";
import { LARGURA_ELASTICA, colunasQueSaem } from "@/lib/listagem/caber";

const COLUNAS = [
  { id: "numero", largura: 176 },
  { id: "cliente" },
  { id: "localizacao", largura: 160, sai: 2 },
  { id: "status", largura: 200 },
  { id: "tecnico", largura: 140, sai: 1 },
  { id: "previsao", largura: 96, sai: 3 },
];
// 176 + 160 (elástica) + 160 + 200 + 140 + 96 = 932
const TOTAL = 932;

describe("colunasQueSaem", () => {
  it("cabe: nenhuma sai", () => {
    expect([...colunasQueSaem(COLUNAS, TOTAL)]).toEqual([]);
    expect([...colunasQueSaem(COLUNAS, 1920)]).toEqual([]);
  });

  it("sem a largura medida (primeiro desenho), nenhuma sai", () => {
    expect([...colunasQueSaem(COLUNAS, 0)]).toEqual([]);
  });

  it("falta pouco: só a primeira da fila sai", () => {
    expect([...colunasQueSaem(COLUNAS, TOTAL - 1)]).toEqual(["tecnico"]);
    expect([...colunasQueSaem(COLUNAS, TOTAL - 140)]).toEqual(["tecnico"]);
  });

  it("falta mais: saem na ordem de `sai`, não na ordem da tela", () => {
    expect([...colunasQueSaem(COLUNAS, TOTAL - 141)]).toEqual(["tecnico", "localizacao"]);
    expect([...colunasQueSaem(COLUNAS, TOTAL - 301)]).toEqual(["tecnico", "localizacao", "previsao"]);
  });

  it("coluna sem `sai` nunca sai, mesmo sem caber", () => {
    expect([...colunasQueSaem(COLUNAS, 100)]).toEqual(["tecnico", "localizacao", "previsao"]);
  });

  it("a coluna elástica conta como o respiro padrão", () => {
    expect(LARGURA_ELASTICA).toBe(160);
    expect([...colunasQueSaem([{ id: "a" }, { id: "b", largura: 50, sai: 1 }], 200)]).toEqual(["b"]);
    expect([...colunasQueSaem([{ id: "a" }, { id: "b", largura: 40, sai: 1 }], 200)]).toEqual([]);
  });
});
