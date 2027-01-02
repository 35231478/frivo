/**
 * As regras do documento novo do orçamento, sem tela: a cor da empresa, o valor por extenso, as letras dos equipamentos e
 * o texto das condições. A régua de medida (CorpoTabela, folhas) está em orcamento-documento-novo-ui.
 */
import { describe, expect, it } from "vitest";
import { CONTRASTE_DO_DOCUMENTO, coresDoDocumento } from "@/lib/documento-cor";
import { acento, contraste } from "@/lib/ui/tokens";
import { valorPorExtenso } from "@/lib/valor-por-extenso";
import { agruparEquipamentos, gruposDasLinhas, letraDoGrupo, letrasDaLinha, textoDoGrupo } from "@/lib/orcamentos/equipamentos-do-documento";
import { comPonto, nomeDaParcela, textoDaGarantia, textoDoAtendimento, textoDoNaoIncluso, textoDasVisitas, textosDoBanco, unidadeNoDocumento } from "@/lib/orcamentos/condicoes-do-documento";

describe("cor da empresa no documento", () => {
  it("qualquer cor deixa o texto branco legível, e a que já serve fica como está", () => {
    for (const c of ["#ffffff", "#ffff00", "#f97316", "#22c55e", "#000000", "#808080", "#FF0000", "#0e7490", "#a5f3fc"]) {
      const { cor } = coresDoDocumento(c);
      expect(contraste("#ffffff", cor), c).toBeGreaterThanOrEqual(CONTRASTE_DO_DOCUMENTO);
    }
    expect(coresDoDocumento("#1f4e63").cor).toBe("#1f4e63");
  });
  it("sem cor, ou com uma inválida, vale a do sistema; as faixas são claras e da mesma cor", () => {
    for (const c of [null, undefined, "", "verde", "#12", "#fff;}"]) expect(coresDoDocumento(c).cor).toBe(coresDoDocumento(acento.DEFAULT).cor);
    const { faixa, linha, cor } = coresDoDocumento("#2e7d32");
    expect(contraste(cor, faixa)).toBeGreaterThan(4.5);
    expect(contraste("#ffffff", faixa)).toBeLessThan(contraste("#ffffff", linha));
  });
});

describe("valor por extenso", () => {
  it.each([
    [0, "Zero reais."], [0.01, "Um centavo."], [0.5, "Cinquenta centavos."], [1, "Um real."], [1.01, "Um real e um centavo."], [2, "Dois reais."], [16, "Dezesseis reais."],
    [100, "Cem reais."], [101, "Cento e um reais."], [200.1, "Duzentos reais e dez centavos."], [999.99, "Novecentos e noventa e nove reais e noventa e nove centavos."],
    [1000, "Mil reais."], [1001, "Mil e um reais."], [1100, "Mil e cem reais."], [1234.56, "Mil, duzentos e trinta e quatro reais e cinquenta e seis centavos."],
    [2000, "Dois mil reais."], [5100, "Cinco mil e cem reais."], [21500, "Vinte e um mil e quinhentos reais."], [100000, "Cem mil reais."],
    [1e6, "Um milhão de reais."], [2e6, "Dois milhões de reais."], [1000001, "Um milhão e um reais."], [1200000, "Um milhão e duzentos mil reais."],
    [1234567.89, "Um milhão, duzentos e trinta e quatro mil, quinhentos e sessenta e sete reais e oitenta e nove centavos."],
    [3e9, "Três bilhões de reais."],
  ])("%s", (valor, texto) => expect(valorPorExtenso(valor)).toBe(texto));
  it("o centavo do ponto flutuante não some", () => {
    expect(valorPorExtenso(0.1 + 0.2)).toBe("Trinta centavos.");
    expect(valorPorExtenso(1.005 * 100)).toBe("Cem reais e cinquenta centavos.");
  });
});

const eq = (id: string, tipo: string, capacidade: string, localizacao: string | null, extra = {}) => ({ id, tipo: "OUTRO", tipoEquipamento: { nome: tipo }, capacidade, fluido: "R-32", tensao: "220", localizacao, ...extra });

describe("equipamentos do documento", () => {
  const split = [3, 1, 2, 5, 4].map((n) => eq(`s${n}`, "Split hi-wall", "12000", `Consultório ${n}`));
  const cassete = eq("c1", "Cassete", "36.000 BTU/h", "Sala de espera", { fluido: "R-410A" });
  it("os iguais viram um grupo, com a letra na ordem dos itens e as salas em sequência juntas", () => {
    const g = gruposDasLinhas([{ equipamentoIds: ["c1"] }, { equipamentoIds: split.map((s) => s.id) }, { equipamentoIds: null }], [...split, cassete]);
    expect(g.map((x) => `${x.letra} ${textoDoGrupo(x)}`)).toEqual([
      "A Cassete 36.000 BTU/h, R-410A, 220 V, Sala de espera",
      "B Split hi-wall 12.000 BTU/h, R-32, 220 V (5), Consultório 1 a 5",
    ]);
    expect(letrasDaLinha(["s1", "s2"], g)).toBe("B");
    expect(letrasDaLinha(["s1", "c1"], g)).toBe("A, B");
    expect(letrasDaLinha(["x"], g)).toBe("");
    expect(letrasDaLinha(undefined, g)).toBe("");
  });
  it("equipamento excluído não aparece, e sem nenhum não há grupo", () => {
    expect(gruposDasLinhas([{ equipamentoIds: ["sumiu"] }], [])).toEqual([]);
    expect(gruposDasLinhas([{ equipamentoIds: ["sumiu", "c1"] }], [cassete])[0].ids).toEqual(["c1"]);
  });
  it("com mais de três letras a linha diz quantos tipos; depois do Z vem AA", () => {
    const g = agruparEquipamentos([1, 2, 3, 4, 5].map((n) => eq(`e${n}`, `Tipo ${n}`, "9000", null)));
    expect(letrasDaLinha(["e1", "e2", "e3", "e4"], g)).toBe("4 tipos");
    expect([0, 25, 26, 27, 52].map(letraDoGrupo)).toEqual(["A", "Z", "AA", "AB", "BA"]);
  });
  it("com mais de um local, cada ambiente diz de qual é", () => {
    const g = agruparEquipamentos([eq("a", "Split", "9000", "Sala 1", { unidade: { nome: "Matriz" } }), eq("b", "Split", "9000", "Sala 1", { unidade: { nome: "Filial" } })]);
    expect(g[0].onde).toBe("Matriz: Sala 1; Filial: Sala 1");
  });
});

describe("condições do documento", () => {
  it("parcelas: Entrada, Saldo, Parcela 1 de 3 ou Vencimento", () => {
    const nomes = (total: number, entrada: boolean) => Array.from({ length: total }, (_, i) => nomeDaParcela(i, total, entrada));
    expect(nomes(2, true)).toEqual(["Entrada", "Saldo"]);
    expect(nomes(4, true)).toEqual(["Entrada", "Parcela 1 de 3", "Parcela 2 de 3", "Parcela 3 de 3"]);
    expect(nomes(3, false)).toEqual(["Parcela 1 de 3", "Parcela 2 de 3", "Parcela 3 de 3"]);
    expect(nomes(1, false)).toEqual(["Vencimento"]);
  });
  it("garantia, não incluso, atendimento e visitas em uma frase", () => {
    expect(textoDaGarantia("90 dias", "12 meses")).toBe("Serviços, 90 dias; peças, 12 meses");
    expect(textoDaGarantia(null, "12 meses")).toBe("Peças, 12 meses");
    expect(textoDaGarantia(" ", null)).toBe("");
    expect(textoDoNaoIncluso(["Alvenaria.", "Pintura", "ART de projeto"])).toBe("Alvenaria, pintura, ART de projeto");
    expect(textoDoNaoIncluso(["Obra civil (forro, pintura)", "Andaime"])).toBe("Obra civil (forro, pintura), andaime");
    expect(textoDoNaoIncluso(["Forro, gesso e pintura", "Andaime"])).toBe("Forro, gesso e pintura; andaime");
    expect(textoDoAtendimento({ prazoEmergencial: 1, prazoNormal: 48, horarioAtendimento: "segunda a sexta" })).toBe("Emergencial em até 1 hora, normal em até 48 horas, segunda a sexta");
    expect(textoDoAtendimento({})).toBe("");
    expect(textoDasVisitas("Mensal", 5, null)).toBe("Mensais, no dia 5");
    expect(textoDasVisitas("A cada 4 meses", null, 2)).toBe("A cada 4 meses, 2 por período");
    expect(textoDasVisitas(null, null, null)).toBe("");
  });
  it("banco, unidade e ponto final", () => {
    expect(textosDoBanco([{ rotulo: "Banco", valor: "Itaú", coluna: "conta" }, { rotulo: "Conta", valor: "1-2", coluna: "conta" }, { rotulo: "Chave PIX", valor: "x", coluna: "favorecido" }])).toEqual(["Banco Itaú, Conta 1-2", "Chave PIX x"]);
    expect(textosDoBanco(null)).toEqual([]);
    expect(["m2", "M3", "kg", null, " "].map(unidadeNoDocumento)).toEqual(["m²", "M³", "kg", "un", "un"]);
    expect([comPonto("Com ponto."), comPonto("Sem ponto"), comPonto("Inclui:")]).toEqual(["Com ponto.", "Sem ponto.", "Inclui:"]);
  });
});
