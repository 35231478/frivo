/**
 * O aviso de acréscimo perto de 25% no contrato com órgão público ou Sistema S (lib/contratos/acrescimos): lê as mudanças
 * de valor do Histórico e os reajustes; o reajuste corrige a base e não conta como acréscimo. Massa fictícia.
 */
import { describe, expect, it } from "vitest";
import { acrescimosDoContrato, avisoDeAcrescimo, comNovoValor, mudancaDeValor } from "@/lib/contratos/acrescimos";
import { motivoDoValor } from "@/lib/contratos/valor-contrato";

const proxima = { contaId: "c", numero: 5, total: 12, refAno: 2027, refMes: 5, vencimento: "2027-06-03", valor: 1000 } as never;
const muda = (antes: number, depois: number, quando: string, aplicar: "TODAS" | "PROXIMA" = "TODAS") => ({ motivo: motivoDoValor({ antes, depois, aplicar, proxima }), quando });
const reaj = (valorAnterior: number, valorNovo: number, quando: string, x = {}) => ({ quando, valorAnterior, valorNovo, situacao: "APLICADO", desfeito: false, ...x });
const calc = (valorAtual: number, historico: { motivo: string | null; quando: string }[] = [], reajustes: ReturnType<typeof reaj>[] = []) => acrescimosDoContrato({ valorAtual, historico, reajustes });

describe("acréscimos do contrato", () => {
  it("lê a mesma linha que o Editar grava no Histórico; as outras linhas não são valor", () => {
    expect(mudancaDeValor(muda(9999.83, 10691.17, "2027-05-20").motivo)).toEqual({ antes: 9999.83, depois: 10691.17 });
    expect(mudancaDeValor(motivoDoValor({ antes: 1000, depois: 1100, aplicar: null, proxima: null }))).toEqual({ antes: 1000, depois: 1100 });
    for (const m of [muda(1000, 1500, "2027-05-20", "PROXIMA").motivo, "Renovação: vigência de 10/01/2028 para 10/01/2029", null]) expect(mudancaDeValor(m)).toBeNull();
  });

  it("dois aditivos somam sobre o valor INICIAL; longe do limite não avisa, perto avisa, além diz que passou", () => {
    const a = calc(1250, [muda(1100, 1250, "2027-09-15"), muda(1000, 1100, "2027-05-20")]); // fora de ordem de propósito
    expect(a.base).toBe(1000); expect(a.acrescimo).toBeCloseTo(25);
    expect(avisoDeAcrescimo(a)).toMatchObject({ passou: false, texto: expect.stringContaining("25% do valor inicial reajustado. Perto de 25%") });
    expect(avisoDeAcrescimo(calc(1100, [muda(1000, 1100, "2027-05-20")]))).toBeNull();
    expect(avisoDeAcrescimo(comNovoValor(a, 1250, 1300))).toMatchObject({ passou: true, texto: expect.stringContaining("somam 30%") });
  });

  it("o reajuste corrige a base e não é acréscimo; o desfeito e o dispensado não contam", () => {
    const a = calc(1210, [muda(1100, 1210, "2028-03-01")], [reaj(1000, 1100, "2028-01-12"), reaj(1100, 1300, "2028-02-01", { desfeito: true }), reaj(1100, 1100, "2027-01-01", { situacao: "DISPENSADO" })]);
    expect(a.base).toBe(1100); expect(a.acrescimo).toBeCloseTo(10);
    expect(calc(1500, [], [reaj(1000, 1500, "2028-01-12")]).acrescimo).toBe(0);
  });

  it("supressão não abre espaço para acréscimo", () => {
    const a = calc(1100, [muda(1000, 800, "2027-03-01"), muda(800, 1100, "2027-06-01")]);
    expect(a.acrescimo).toBeCloseTo(30); expect(a.supressao).toBeCloseTo(20);
    expect(avisoDeAcrescimo(a)?.passou).toBe(true);
  });

  it("contrato sem mudança não avisa; o que nasceu sem valor começa do primeiro valor", () => {
    expect(avisoDeAcrescimo(calc(1000))).toBeNull();
    expect(calc(1000, [muda(0, 1000, "2027-02-01")])).toMatchObject({ base: 1000, acrescimo: 0 });
  });
});
