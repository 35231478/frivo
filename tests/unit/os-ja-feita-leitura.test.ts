/** OS do que já foi feito: o que a fala diz, e o que fica em branco (lib/os/ja-feita/leitura). Agora = terça, 15/12/2026, 10:00 */
import { describe, expect, it } from "vitest";
import { lerSaidaJaFeita, regraDoTempo, validarLeitura } from "@/lib/os/ja-feita/leitura";

const AGORA = new Date("2026-12-15T13:00:00Z");
const tempo = (fala: string) => { const r = regraDoTempo(fala, AGORA); return [r.dia?.valor, r.inicio?.valor, r.fim?.valor]; };

describe("o dia e a hora ditos", () => {
  it.each<[string, (string | undefined)[]]>([
    ["Ontem das 14h às 15h30 limpei o split", ["2026-12-14", "14:00", "15:30"]],
    ["das 2 às 4 da tarde", [undefined, "14:00", "16:00"]],
    ["comecei às 8 e terminei às 11 e meia", [undefined, "08:00", "11:30"]],
    ["sexta de manhã, cheguei às 9h e saí ao meio-dia", ["2026-12-11", "09:00", "12:00"]],
    ["dia 12 às 14:20", ["2026-12-12", "14:20", undefined]],
    ["dia 10/12, entre 8 e 10 horas", ["2026-12-10", "08:00", "10:00"]],
    ["cheguei às 8, limpei tudo, saí às 9:15 hoje", ["2026-12-15", "08:00", "09:15"]],
    ["comecei às duas e meia da tarde e terminei às cinco da tarde", [undefined, "14:30", "17:00"]],
  ])("%s", (fala, certo) => expect(tempo(fala)).toEqual(certo));

  it.each(["das duas às quatro", "ontem à tarde", "limpei 12 filtros e medi 118 psi", "terminei as 12 máquinas", "troquei o capacitor de 35, volto amanhã", "das 15h às 14h"])(
    "não supõe a hora: %s", (fala) => expect(tempo(fala).slice(1)).toEqual([undefined, undefined]));

  it.each([["Ontem das 14h às 15h30 limpei", "Ontem", "das 14h às 15h30"], ["Cheguei às 8h, hoje", "hoje", "Cheguei às 8h"]])("o trecho volta como foi dito: %s", (fala, dia, inicio) => {
    expect(regraDoTempo(fala, AGORA)).toMatchObject({ dia: { trecho: dia }, inicio: { trecho: inicio } });
  });

  it("dia futuro ou dois dias na mesma fala ficam em branco", () => {
    expect(tempo("volto amanhã")[0]).toBeUndefined();
    expect(tempo("ontem limpei, hoje troquei o filtro")[0]).toBeUndefined();
  });
});

describe("o que o modelo aponta", () => {
  const fala = "Ontem fui na Padaria Pão Quente, limpei o split do salão, sucção 118 psi. Foi eu e o Rafael.";
  const ler = (o: unknown) => validarLeitura(o as Record<string, unknown>, fala, AGORA);

  it("vale o que tem o trecho na fala", () => {
    expect(ler({
      cliente: { valor: "Padaria Pão Quente", trecho: "na Padaria Pão Quente" }, equipamentos: [{ valor: "split do salão", trecho: "o split do salão" }],
      servico: { valor: "limpei o split do salão", trecho: "limpei o split do salão" }, tecnico: { valor: "Rafael", trecho: "o Rafael" }, dia: { valor: "ontem", trecho: "Ontem" },
    })).toMatchObject({ cliente: { valor: "Padaria Pão Quente" }, equipamentos: [{ valor: "split do salão" }], tecnico: { valor: "Rafael" }, dia: { valor: "2026-12-14" } });
  });

  it("inventado sai: trecho que não está na fala, palavra a mais, hora e dia do modelo", () => {
    const r = ler({
      cliente: { valor: "Hospital Santa Clara", trecho: "Hospital Santa Clara" }, local: { valor: "Loja Centro", trecho: "" }, tipo: { valor: "Preventiva" },
      servico: { valor: "limpeza completa com sucção de 120 psi", trecho: "limpei o split do salão, sucção 118 psi" },
      dia: { valor: "2026-12-01", trecho: "Ontem" }, inicio: { valor: "14:00", trecho: "Ontem" }, tecnico: "Rafael",
    });
    expect(r).toEqual({ servico: { valor: "limpei o split do salão, sucção 118 psi", trecho: "limpei o split do salão, sucção 118 psi" }, dia: { valor: "2026-12-14", trecho: "Ontem" } });
  });

  it("resposta que não é JSON fica só com a regra", () => {
    expect(lerSaidaJaFeita("Não entendi")).toBeNull();
    expect(lerSaidaJaFeita('Segue: {"cliente": {}} fim')).toEqual({ cliente: {} });
    expect(validarLeitura(null, fala, AGORA)).toEqual({ dia: { valor: "2026-12-14", trecho: "Ontem" } });
  });
});
