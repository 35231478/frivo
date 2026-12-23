/**
 * A tabela cabe na tela (anotação do Edione, 17/12): as colunas com `sai` saem, na ordem, só enquanto a soma passa
 * da largura disponível.
 */
import { describe, expect, it } from "vitest";
import { LARGURA_ELASTICA, PISO_TEXTO, PISO_VALOR, colunasQueSaem, ordemDeSaida, largurasQueCabem, pisoDaColuna } from "@/lib/listagem/caber";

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

describe("largurasQueCabem: as colunas encolhem até o piso antes de alguma sair (zoom de 110 e 125%)", () => {
  // Contas a receber, sem a seleção: 132 + 140 + 160 + 112 + 124 + 136 + 184 + 96 = 1084
  const RECEBER = [
    { id: "vencimento", largura: 132, piso: 102 },
    { id: "recebimento", largura: 140, piso: 112 },
    { id: "resumo", largura: 160, piso: 96 },
    { id: "total", largura: 112 },
    { id: "falta", largura: 124 },
    { id: "situacao", largura: 136, piso: 96 },
    { id: "forma", largura: 184, piso: 168 },
    { id: "acoes", largura: 96 },
  ];
  const soma = (m: Map<string, number>, cols: { id: string; largura?: number }[]) =>
    cols.reduce((s, c) => s + (m.get(c.id) ?? c.largura ?? LARGURA_ELASTICA), 0);

  it("cabe: nada muda; sem a largura medida, nada muda", () => {
    expect(largurasQueCabem(RECEBER, 1084).size).toBe(0);
    expect(largurasQueCabem(RECEBER, 0).size).toBe(0);
  });

  it("falta espaço: só as que têm piso cedem, na proporção da folga, e a soma cabe", () => {
    const m = largurasQueCabem(RECEBER, 979);
    expect(soma(m, RECEBER)).toBeLessThanOrEqual(979);
    expect(m.has("total")).toBe(false);
    expect(m.has("falta")).toBe(false);
    expect(m.has("acoes")).toBe(false);
    // A que tem mais folga cede mais
    expect(160 - m.get("resumo")!).toBeGreaterThan(184 - m.get("forma")!);
  });

  it("nunca abaixo do piso: sem folga bastante, encolhe tudo o que pode e a soma fica acima", () => {
    const m = largurasQueCabem(RECEBER, 700);
    for (const c of RECEBER) if (c.piso) expect(m.get(c.id)).toBe(c.piso);
    expect(soma(m, RECEBER)).toBeGreaterThan(700);
  });

  it("o piso: meio título (ele quebra em duas linhas) ou a palavra mais longa, a seta, 96 px de uma data e 55% da largura", () => {
    // "RECEBIMENTO" (11 letras) não quebra: 88 + 16 + 20 da seta
    expect(pisoDaColuna("Forma de recebimento", 184, { ordenavel: true })).toBe(124);
    // Título curto em duas linhas: a metade do título
    expect(pisoDaColuna("Centro de custo da obra", 300)).toBe(Math.max(165, Math.ceil((23 * 7) / 2 + 16)));
    expect(pisoDaColuna("Data", 140)).toBe(PISO_TEXTO);
    expect(pisoDaColuna("Data", 240)).toBe(132);
    // Coluna mais estreita que o piso não encolhe
    expect(pisoDaColuna("Situação", 90)).toBe(90);
  });

  it("o valor encolhe menos: 112 px (cabe 1.234.567,89) ou 70% da largura, e o título", () => {
    expect(pisoDaColuna("Total (R$)", 112, { valor: true })).toBe(PISO_VALOR);
    expect(pisoDaColuna("Saldo atual", 200, { valor: true })).toBe(140);
    // "Transferências" (14 letras) inteira: 112 + 16
    expect(pisoDaColuna("Transferências (entrada) (R$)", 150, { valor: true })).toBe(128);
  });
});

describe("ordemDeSaida: o corte automático vale para todas as listas (pedido do Edione, 22/12)", () => {
  const ordem = (cs: Parameters<typeof ordemDeSaida>[0]) => [...ordemDeSaida(cs).entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);

  it("sem ordem declarada: texto antes de valor, da direita para a esquerda; a 1ª coluna de dados fica", () => {
    expect(ordem([
      { id: "sel", fixa: true },
      { id: "data" },
      { id: "descricao", obrigatoria: true },
      { id: "categoria" },
      { id: "valor", valor: true },
      { id: "situacao" },
      { id: "saldo", valor: true },
      { id: "acoes", fixa: true, semTitulo: true },
    ])).toEqual(["situacao", "categoria", "saldo", "valor"]);
  });

  it("a ordem declarada vem primeiro; depois a automática continua com as outras", () => {
    expect(ordem([
      { id: "nome" },
      { id: "tipo", sai: 1 },
      { id: "obs" },
      { id: "conciliacoes", sai: 2 },
      { id: "total", valor: true },
    ])).toEqual(["tipo", "conciliacoes", "obs", "total"]);
  });

  it("fixa, obrigatória e sem título nunca saem", () => {
    expect(ordem([{ id: "a" }, { id: "b", fixa: true }, { id: "c", obrigatoria: true, sai: 1 }, { id: "d", semTitulo: true }])).toEqual([]);
  });
});
