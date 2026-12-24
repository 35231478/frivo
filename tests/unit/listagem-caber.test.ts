/**
 * A tabela cabe na tela (anotação do Edione, 17/12): as colunas com `sai` saem, na ordem, só enquanto a soma passa
 * da largura disponível.
 */
import { describe, expect, it } from "vitest";
import { LARGURA_ELASTICA, PISO_TEXTO, PISO_VALOR, colunasQueSaem, ordemDeSaida, largurasQueCabem, pisoDaColuna, folgaParaQuemCorta, pisoMedidoDoTitulo, sobraParaQuemCorta } from "@/lib/listagem/caber";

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

describe("folgaParaQuemCorta: a coluna com folga cede para a que corta (24/12)", () => {
  const soma = (cs: { id: string; largura: number }[], n: Map<string, number>) => cs.reduce((s, c) => s + (n.get(c.id) ?? c.largura), 0);
  // Contas a receber em 1366: o Resumo corta com a Situação e a Forma sobrando
  const receber = [
    { id: "vencimento", largura: 110, natural: 86, piso: 110 },
    { id: "resumo", largura: 220, natural: 420, piso: 160 },
    { id: "situacao", largura: 136, natural: 78, piso: 96 },
    { id: "forma", largura: 184, natural: 60, piso: 104 },
  ];
  it("a folga vai inteira para a que corta, e a soma não muda", () => {
    const n = folgaParaQuemCorta(receber);
    expect(n.get("situacao")).toBe(96); expect(n.get("forma")).toBe(104);
    expect(n.get("resumo")).toBe(220 + 40 + 80);
    expect(n.has("vencimento")).toBe(false);
    expect(soma(receber, n)).toBe(soma(receber, new Map()));
  });
  it("sobra mais do que falta: ninguém recebe além do que pede, e cada uma cede na proporção da folga", () => {
    const cs = receber.map((c) => (c.id === "resumo" ? { ...c, natural: 250 } : c));
    const n = folgaParaQuemCorta(cs);
    expect(n.get("resumo")).toBe(250); expect(n.get("situacao")).toBe(126); expect(n.get("forma")).toBe(164);
    expect(soma(cs, n)).toBe(soma(cs, new Map()));
  });
  it("a coluna mais estreita que o próprio título recebe antes da que só corta o conteúdo", () => {
    // Contas a receber em 1280, com a ⓘ no título: Recebimento pede 140 e o Resumo ficava com quase toda a folga
    const cs = [...receber, { id: "recebimento", largura: 118, natural: 140, piso: 140 }];
    const n = folgaParaQuemCorta(cs);
    expect(n.get("recebimento")).toBe(140); expect(n.get("resumo")).toBe(220 + 40 + 80 - 22);
    expect(soma(cs, n)).toBe(soma(cs, new Map()));
  });
  it("a que a pessoa ajustou não cede nem recebe", () => {
    const n = folgaParaQuemCorta(receber.map((c) => (c.id === "forma" ? { ...c, parada: true } : c)));
    expect(n.has("forma")).toBe(false); expect(n.get("resumo")).toBe(260);
    expect(folgaParaQuemCorta(receber.map((c) => (c.id === "resumo" ? { ...c, parada: true } : c))).size).toBe(0);
  });
  it("nada cortado, ou sem folga: nada muda", () => {
    expect(folgaParaQuemCorta(receber.map((c) => ({ ...c, natural: 50 }))).size).toBe(0);
    expect(folgaParaQuemCorta(receber.map((c) => ({ ...c, natural: 900 }))).size).toBe(0);
  });
  it("a soma fecha com qualquer arredondamento", () => {
    for (let k = 1; k < 60; k++) {
      const cs = [7, 13, 29, 41, 3].map((x, i) => ({ id: `c${i}`, largura: 90 + ((x * k) % 57), natural: 80 + ((x * k * 5) % 91), piso: 60 }));
      const n = folgaParaQuemCorta(cs);
      expect(soma(cs, n)).toBe(soma(cs, new Map()));
      for (const c of cs) { const l = n.get(c.id) ?? c.largura; expect(l).toBeGreaterThanOrEqual(Math.min(c.largura, Math.max(c.natural, c.piso))); expect(l).toBeLessThanOrEqual(Math.max(c.largura, c.natural)); }
    }
  });
});

describe("o piso do título medido na tela (24/12)", () => {
  // A célula com 40 px de seta e respiro e 10 px por letra
  const medir = (t: string) => ({ linha: 40 + t.length * 10, palavra: 40 + Math.max(...t.split(" ").map((p) => p.length)) * 10 });
  it("uma ou duas palavras: a mais longa, inteira", () => {
    for (const t of ["Recebimento", "Total (R$)"]) { const m = medir(t); expect(pisoMedidoDoTitulo(t, m.linha, m.palavra)).toBe(m.palavra); }
  });
  it("três ou mais: a melhor quebra em duas linhas, nunca abaixo da palavra mais longa", () => {
    const m = medir("Forma de recebimento");
    expect(pisoMedidoDoTitulo("Forma de recebimento", m.linha, m.palavra)).toBe(m.palavra + 4); // "Forma de" / "recebimento"
    const c = medir("Data de pagto em dia");
    expect(pisoMedidoDoTitulo("Data de pagto em dia", c.linha, c.palavra)).toBe(40 + 12 * 10 + 4); // "Data de" / "pagto em dia"
  });
});

describe("largura real: a sobra vai antes para quem corta (24/12)", () => {
  const os = [{ id: "sel", largura: 56, natural: 90, parada: true }, { id: "cliente", largura: 260, natural: 210 }, { id: "equipe", largura: 170, natural: 230 }, { id: "status", largura: 150, natural: 170 }];
  const total = os.reduce((s, c) => s + c.largura, 0);
  it("cada uma recebe o que falta, o resto fica com a que cresce e ninguém encolhe", () => {
    expect([...sobraParaQuemCorta(os, "cliente", total + 100)]).toEqual([["equipe", 230], ["status", 170], ["cliente", 280]]);
  });
  it("sobra menor do que o que falta: na proporção, e a soma fecha", () => {
    const n = sobraParaQuemCorta(os, "cliente", total + 41);
    expect(n.has("sel")).toBe(false);
    for (const c of os) expect(n.get(c.id) ?? c.largura).toBeGreaterThanOrEqual(c.largura);
    expect(os.reduce((s, c) => s + (n.get(c.id) ?? c.largura), 0)).toBe(total + 41);
  });
  it("sem sobra, sem nada cortado ou sem medida: vazio", () => {
    expect(sobraParaQuemCorta(os, "cliente", total).size).toBe(0);
    expect(sobraParaQuemCorta(os.map((c) => ({ ...c, natural: 10 })), "cliente", 2000).size).toBe(0);
    expect(sobraParaQuemCorta(os, "cliente", 0).size).toBe(0);
  });
});
