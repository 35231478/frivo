/** Duas versões do orçamento lado a lado: o que entrou, saiu e mudou, com item repetido e na ordem certa */
import { describe, expect, it } from "vitest";
import { compararVersoes, type LadoDaVersao, type LinhaDaVersao } from "@/lib/orcamentos/comparar-versoes";

const l = (descricao: string, quantidade: number, valorUnitario: number, extra: Partial<LinhaDaVersao> = {}): LinhaDaVersao =>
  ({ tipo: "PRODUTO", catalogoId: null, descricao, quantidade, valorUnitario, valorTotal: quantidade * valorUnitario, observacao: null, grupo: null, ...extra });
const lado = (linhas: LinhaDaVersao[], resumo: LadoDaVersao["resumo"] = []): LadoDaVersao => ({ linhas, resumo, total: linhas.reduce((s, x) => s + x.valorTotal, 0) });
const situacoes = (c: ReturnType<typeof compararVersoes>) => c.pares.map((p) => `${p.situacao} ${(p.para ?? p.de)!.descricao}`);

describe("comparar versões do orçamento", () => {
  it("iguais: nenhuma diferença", () => {
    const a = lado([l("Split 12.000", 2, 1800), l("Suporte", 2, 60)]);
    expect(compararVersoes(a, a)).toMatchObject({ diferencas: 0, pares: [{ situacao: "IGUAL" }, { situacao: "IGUAL" }] });
  });

  it("entrou, saiu e mudou, na ordem da versão da direita, com o que saiu no lugar em que estava", () => {
    const c = compararVersoes(
      lado([l("Split 12.000", 2, 1800), l("Ponto elétrico", 2, 350), l("Suporte", 2, 60)]),
      lado([l("Split 12.000", 3, 1700), l("Suporte", 2, 60), l("Dreno", 1, 90)]));
    expect(situacoes(c)).toEqual(["MUDOU Split 12.000", "SAIU Ponto elétrico", "IGUAL Suporte", "ENTROU Dreno"]);
    expect(c.pares[0].mudou).toEqual(["quantidade", "valorUnitario", "valorTotal"]);
    expect(c.diferencas).toBe(3);
  });

  it("o mesmo item em salas diferentes casa pela sala, também fora de ordem", () => {
    const sala = (n: number, preco = 1800) => l("Split 12.000", 1, preco, { observacao: `Sala ${n}` });
    const c = compararVersoes(lado([sala(1), sala(2), sala(3)]), lado([sala(3), sala(1, 1500)]));
    expect(c.pares.map((p) => `${p.situacao} ${(p.para ?? p.de)!.observacao}`)).toEqual(["IGUAL Sala 3", "MUDOU Sala 1", "SAIU Sala 2"]);
  });

  it("item repetido sem nada que o diferencie casa um a um: a linha a mais é a que entrou", () => {
    const c = compararVersoes(lado([l("Suporte", 1, 60), l("Suporte", 1, 60)]), lado([l("Suporte", 1, 60), l("Suporte", 1, 60), l("Suporte", 1, 60)]));
    expect(c.pares.map((p) => p.situacao)).toEqual(["IGUAL", "IGUAL", "ENTROU"]);
  });

  it("descrição reescrita casa pelo item do cadastro; serviço nunca casa com produto", () => {
    const c = compararVersoes(
      lado([l("Split 12.000", 1, 1800, { catalogoId: "p1" }), l("Instalação", 1, 900, { tipo: "SERVICO" })]),
      lado([l("Split 12.000 inverter", 1, 1800, { catalogoId: "p1" }), l("Instalação", 1, 900)]));
    expect(c.pares[0]).toMatchObject({ situacao: "MUDOU", mudou: ["descricao"] });
    expect(c.pares.slice(1).map((p) => p.situacao).sort()).toEqual(["ENTROU", "SAIU"]);
  });

  it("mudar de pavimento é mudança do item, não um item novo", () => {
    const c = compararVersoes(lado([l("Split", 1, 10, { grupo: "Térreo" })]), lado([l("Split", 1, 10, { grupo: "1º andar" })]));
    expect(c.pares).toMatchObject([{ situacao: "MUDOU", mudou: ["grupo"] }]);
  });

  it("o resumo junta os dois lados, some com o que é zero nos dois, e o desconto conta como diferença", () => {
    const c = compararVersoes(
      lado([l("Split", 1, 100)], [{ rotulo: "Produtos", valor: 100 }, { rotulo: "Desconto", valor: 0 }, { rotulo: "ISS", valor: 0 }]),
      lado([l("Split", 1, 100)], [{ rotulo: "Produtos", valor: 100 }, { rotulo: "Desconto", valor: -10 }, { rotulo: "ISS", valor: 0 }]));
    expect(c.resumo).toEqual([{ rotulo: "Produtos", de: 100, para: 100 }, { rotulo: "Desconto", de: 0, para: -10 }]);
    expect(c.diferencas).toBe(1);
  });
});
