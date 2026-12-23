// @vitest-environment happy-dom
/**
 * Decisões da fiscalização do PMOC (regras puras e a tela):
 *  - D-25: os valores medidos do laudo (opcionais), com o limite da RE 9/2003 ao lado e o que passa dele marcado;
 *  - D-28: a aprovação do registro do mês pelo RT — o mês aprovável e o texto que vai ao PDF.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  diferencasDoLaudo, laudoSchema, linhasDosParametros, numeroDoCampo, parametrosDoBanco, PARAMETROS_RE9,
} from "@/lib/pmoc-laudos";
import { linhasDosLaudos } from "@/lib/pmoc-documento";
import { mesAprovavel, textoDaAprovacao } from "@/lib/pmoc-aprovacao-mes";

const AGORA = new Date("2027-03-15T15:00:00.000Z");
const BASE = { dataColeta: "2027-01-10", laboratorio: "Laboratório Ar Puro (fictício)", validade: "2027-07-10", resultado: "CONFORME", observacao: "" };

describe("D-25: os valores medidos do laudo", () => {
  it("os sete parâmetros da RE 9/2003, cada um com o limite", () => {
    expect(PARAMETROS_RE9.map((p) => [p.chave, p.limite])).toEqual([
      ["co2", "até 1.000 ppm"], ["temperatura", "23 a 26 °C no verão; 20 a 22 °C no inverno"], ["umidade", "40 a 65% no verão; 35 a 65% no inverno"],
      ["velocidade", "até 0,25 m/s"], ["aerodispersoides", "até 80 µg/m³"], ["fungos", "até 750 ufc/m³"], ["relacaoIE", "até 1,5"],
    ]);
  });

  it("o número como se digita no Brasil: vírgula decimal e ponto de milhar; vazio é não informado", () => {
    expect(["820", "0,25", "1.000", "1.000,5", "0.25", " 24 ", "", null, undefined].map(numeroDoCampo)).toEqual([820, 0.25, 1000, 1000.5, 0.25, 24, null, null, null]);
    expect(Number.isNaN(numeroDoCampo("abc") as number)).toBe(true);
  });

  it("a validação: opcionais; inválido aponta o parâmetro; nada informado grava null", () => {
    const ok = laudoSchema(AGORA).parse({ ...BASE, parametros: { co2: "820", temperatura: "24,5", umidade: "", fungos: "1.200" } });
    expect(ok.parametros).toEqual({ co2: 820, temperatura: 24.5, fungos: 1200 });
    expect(laudoSchema(AGORA).parse({ ...BASE }).parametros).toBeNull();
    expect(laudoSchema(AGORA).parse({ ...BASE, parametros: { co2: "" } }).parametros).toBeNull();
    const ruim = laudoSchema(AGORA).safeParse({ ...BASE, parametros: { velocidade: "rápido", co2: "-3" } });
    expect(ruim.success).toBe(false);
    expect(ruim.error!.issues.map((i) => [i.path.join("."), i.message])).toEqual([
      ["parametros.co2", "CO₂: informe um número válido ou deixe vazio."],
      ["parametros.velocidade", "Velocidade do ar: informe um número válido ou deixe vazio."],
    ]);
  });

  it("o que passa do limite fica marcado; o JSON do banco é lido com segurança", () => {
    const l = linhasDosParametros({ co2: 1250, temperatura: 24, umidade: 70, velocidade: 0.2, relacaoIE: 1.5 });
    expect(l.map((x) => [x.chave, x.valor, x.fora])).toEqual([["co2", "1.250 ppm", true], ["temperatura", "24 °C", false], ["umidade", "70 %", true], ["velocidade", "0,2 m/s", false], ["relacaoIE", "1,5", false]]);
    expect(linhasDosParametros(null)).toEqual([]);
    expect(parametrosDoBanco({ co2: 900, lixo: 3, fungos: "x" })).toEqual({ co2: 900 });
    expect(parametrosDoBanco("texto")).toBeNull();
  });

  it("a trilha diz quando os valores mudaram; o documento do plano mostra os valores com o limite", () => {
    const antes = { ...BASE, dataColeta: new Date("2027-01-10T00:00:00Z"), validade: new Date("2027-07-10T00:00:00Z"), observacao: null, parametros: { co2: 800 } };
    const depois = { ...BASE, resultado: "CONFORME" as const, observacao: null };
    expect(diferencasDoLaudo(antes, { ...depois, parametros: { co2: 800 } })).toEqual([]);
    expect(diferencasDoLaudo(antes, { ...depois, parametros: { co2: 900 } })).toEqual(["Valores medidos alterados"]);
    const [linha] = linhasDosLaudos({ laudos: [{ local: "Sede", laudo: { ...BASE, observacao: null, parametros: { co2: 1250, umidade: 50 } } }], diasAvisoLaudo: 30, geradoEm: AGORA });
    expect(linha.valores).toBe("CO₂: 1.250 ppm (fora do limite: até 1.000 ppm)\nUmidade relativa: 50 % (40 a 65% no verão; 35 a 65% no inverno)");
  });

  it("a linha do laudo (escritório e portal) mostra os valores e marca o que passou do limite", async () => {
    const { LinhaLaudo } = await import("@/components/pmoc/laudos-qualidade-ar");
    const l = { id: "l1", ...BASE, resultado: "CONFORME" as const, observacao: null, arquivoNome: "laudo.pdf", situacao: "VIGENTE" as const, dias: 40, atual: true, parametros: { co2: 1250, fungos: 300 } };
    document.body.innerHTML = renderToStaticMarkup(createElement("ul", null, createElement(LinhaLaudo, { l, urlArquivo: "/x" })));
    const itens = [...document.querySelectorAll("[data-parametro]")].map((e) => [e.getAttribute("data-parametro"), e.getAttribute("data-fora"), e.textContent]);
    expect(itens).toEqual([
      ["co2", "1", "CO₂: 1.250 ppm (fora do limite: até 1.000 ppm)"],
      ["fungos", null, "Fungos: 300 ufc/m³ (até 750 ufc/m³)"],
    ]);
    document.body.innerHTML = renderToStaticMarkup(createElement("ul", null, createElement(LinhaLaudo, { l: { ...l, parametros: null }, urlArquivo: "/x" })));
    expect(document.querySelector("[data-parametros-laudo]")).toBeNull();
  });
});

describe("D-28: a aprovação do mês pelo RT", () => {
  const VIG = { dataInicio: "2026-11-12", dataExpiracao: "2027-11-11" };
  it("só o mês já encerrado da vigência", () => {
    expect(["2026-11", "2027-02", "2027-03", "2027-04", "2026-10", "x", null].map((m) => mesAprovavel(m, VIG, "2027-03-15"))).toEqual([true, true, false, false, false, false, false]);
  });
  it("o texto: nome, registro e data e hora de Brasília, sem dizer que substitui a assinatura", () => {
    const t = textoDaAprovacao({ rtNome: "Eng. Paula Rezende (fictícia)", rtRegistro: "CREA GO-0000123/D", aprovadoEm: "2027-03-05T17:32:00.000Z" });
    expect(t).toBe("Aprovado no sistema por Eng. Paula Rezende (fictícia) · CREA GO-0000123/D em 05/03/2027 às 14:32.");
    expect(t).not.toMatch(/substitu|assinatura/i);
    expect(textoDaAprovacao({ rtNome: "Rita", rtRegistro: null, aprovadoEm: "2027-03-06T02:10:00.000Z" })).toBe("Aprovado no sistema por Rita em 05/03/2027 às 23:10.");
  });
});
