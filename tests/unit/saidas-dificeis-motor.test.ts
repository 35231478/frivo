// @vitest-environment node
/** Rodada 2 do que sai do sistema: símbolo, acento separado, texto maior que a folha e coluna que saía do papel. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Desenho } from "@/lib/pdf/desenho";
import { agruparPendencias, localNaTabela } from "@/lib/pmoc-documento";
import { ehTitulo, quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import { readFileSync } from "node:fs";

async function novo(empresa = "Polar Climatização") {
  const doc = await PDFDocument.create();
  const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa, titulo: "Documento", geradoEm: "22/12/2026" });
  d.novaPagina();
  return d;
}
/** Tudo que foi escrito, com a folha e a altura: prova que nada caiu fora do papel */
function espiar(d: Desenho) {
  const escritos: { texto: string; y: number; folha: number }[] = [];
  const original = d.escrever.bind(d);
  d.escrever = (t, x, y, op) => { escritos.push({ texto: t, y, folha: d.paginas.length }); original(t, x, y, op); };
  return escritos;
}

describe("SAI-39: símbolos e acentos no PDF", () => {
  it("o que a fonte não tem vira o equivalente, em vez de sumir", async () => {
    const d = await novo();
    expect(d.limpo("CO₂ ≤ 1.000 ppm, Δt 8 K, Ø ⅜″, 5 μF, 10 kΩ, 24 ℃")).toBe('CO2 <= 1.000 ppm, Delta t 8 K, Ø 3/8", 5 µF, 10 kohm, 24 °C');
    expect(d.limpo("Dvořák, Łódź")).toBe("Dvorák, Lódz");
  });
  it("acento separado da letra (texto colado do Mac) não perde til nem cedilha", async () => {
    expect((await novo()).limpo("Manutenção e higienização".normalize("NFD"))).toBe("Manutenção e higienização");
  });
});

describe("SAI-40: símbolo no nome da empresa não derruba o PDF", () => {
  it.each(["Polar ❄ Climatização → GO", "Climatização".normalize("NFD"), "冷房 Refrigeração"])("%s", async (nome) => {
    const d = await novo(nome);
    expect(() => d.rodapes(1)).not.toThrow();
  });
});

describe("SAI-41: texto maior que a folha continua na seguinte", () => {
  const palavras = Array.from({ length: 2500 }, (_, i) => `p${i}`);
  it.each(["tabela", "campos"])("%s: nenhuma palavra some nem passa do fim da folha", async (qual) => {
    const d = await novo(), escritos = espiar(d);
    if (qual === "tabela") d.tabela([{ titulo: "A", largura: 100 }, { titulo: "B", largura: d.util - 100 }], [["1", palavras.join(" ")], ["2", "fim"]]);
    else d.campos([{ rotulo: "Observação", valor: palavras.join(" ") }, { rotulo: "Outro", valor: "curto" }]);
    const saiu = new Set(escritos.flatMap((e) => e.texto.split(" ")));
    expect(palavras.filter((p) => !saiu.has(p))).toEqual([]);
    expect(Math.max(...escritos.map((e) => e.y))).toBeLessThan(d.fim);
    expect(d.paginas.length).toBeGreaterThan(1);
    if (qual === "tabela") expect(escritos.filter((e) => e.texto === "B")).toHaveLength(d.paginas.length); // cabeçalho em cada folha
  });
  it("a linha que cabe numa folha continua inteira", async () => {
    const d = await novo(), escritos = espiar(d);
    d.y = d.fim - 60;
    d.tabela([{ titulo: "A", largura: d.util }], [[Array.from({ length: 12 }, (_, i) => `linha ${i}`).join("\n")]]);
    expect(new Set(escritos.filter((e) => e.texto.startsWith("linha")).map((e) => e.folha)).size).toBe(1);
  });
});

describe("SAI-42: a descrição não empurra as colunas para fora da folha", () => {
  it.each([
    ["components/orcamento/orcamento-documento.tsx", /<td className=\{cn\(td, "text-ink \[overflow-wrap:anywhere\]"\)\}>\s*<TextoItemDocumento/],
    ["components/orcamento/proposta-documento.tsx", /\[overflow-wrap:anywhere\]`\}><TextoItemDocumento/],
    ["components/medicao/medicao-documento.tsx", /\[overflow-wrap:anywhere\]"\)\}>\s*\{it\.descricao\}/],
    ["components/medicao/relatorio-mensal-contrato.tsx", /\[overflow-wrap:anywhere\]">\{l\.descricao\}/],
    ["components/compras/pedido-compra-documento.tsx", /text-ink \[overflow-wrap:anywhere\]/],
  ])("%s", (arquivo, regra) => expect(readFileSync(arquivo, "utf8")).toMatch(regra));
  it("linha curta fica inteira; a muito longa pode ser partida", () => {
    expect(quebraDaLinha("Limpeza", null)).toBe("break-inside-avoid");
    expect(quebraDaLinha("x".repeat(500), "y".repeat(500))).toContain("break-inside-auto");
  });
  it("o termo longo sai em parágrafos e o título fica com o texto dele", () => {
    const html = renderToStaticMarkup(createElement(TextoCorrido, { texto: "CAPÍTULO 1\n\nCláusula 1. Texto\ncom quebra.\r\n\r\nCláusula 2." }));
    expect(html.match(/<p /g)).toHaveLength(3);
    expect(html.match(/break-after-avoid/g)).toHaveLength(1);
    expect(html).toContain("Texto\ncom quebra.");
    expect([ehTitulo("DO OBJETO"), ehTitulo("Cláusula curta."), ehTitulo("x".repeat(120))]).toEqual([true, false, false]);
  });
});

describe("SAI-43: PMOC com muitos equipamentos", () => {
  const e = (n: number, unidadeNome = "Matriz") => ({ unidadeNome, setor: `Setor ${n}`, localizacao: `Sala ${n}` });
  it("o local que já está na capa não se repete em cada linha; com mais de um local, continua", () => {
    expect(localNaTabela([e(1), e(2)], "Matriz")(e(1))).toBe("Setor 1 · Sala 1");
    expect(localNaTabela([e(1), e(2, "Filial")], "Matriz")(e(1))).toBe("Matriz · Setor 1 · Sala 1");
    expect(localNaTabela([e(1)], "Matriz")({ unidadeNome: "Matriz", setor: null, localizacao: null })).toBe("Matriz");
  });
  const p = (tag: string, data = "10/07/2026") => ({ data, equipamento: `${tag} · Split`, servico: "Preventiva", os: "—", situacao: "Atrasada" });
  it("pendências iguais numa linha, sem perder equipamento e com a conta certa", () => {
    expect(agruparPendencias([p("A1"), p("A2"), p("A3", "10/08/2026")]).map((x) => x.equipamento)).toEqual(["2 equipamentos: A1, A2", "A3 · Split"]);
    expect(agruparPendencias([p("A1"), p("A1"), p("A2")])[0].equipamento).toBe("3 manutenções: A1 (2), A2");
  });
});

describe("SAI-41: cabeçalho da tabela no fim da folha", () => {
  it("nunca fica sozinho: a primeira linha, baixa ou alta, começa embaixo dele", async () => {
    for (const sobra of [40, 55, 70, 100, 200]) for (const n of [1, 3, 12, 40]) {
      const d = await novo();
      d.novaPagina();
      d.y = (d as unknown as { fim: number }).fim - sobra;
      const onde: Record<string, number> = {};
      const original = d.escrever.bind(d);
      d.escrever = ((t: string, ...r: unknown[]) => { onde[t] ??= d.paginas.length; if (t === "COLUNA") onde.ultimo = d.paginas.length; return (original as (...a: unknown[]) => unknown)(t, ...r); }) as never;
      d.tabela([{ titulo: "Coluna", largura: 200 }], [[Array.from({ length: n }, (_, i) => `linha ${i}`).join("\n")]]);
      expect(onde["linha 0"], `sobra ${sobra}, ${n} linhas`).toBe(onde.COLUNA);
    }
  });
});
