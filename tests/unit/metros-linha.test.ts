/**
 * ESTOQUE-CONTAGEM (parte 3) — metros de linha, regra pura. As contas do pedido, à mão:
 *  - kit "Linha split" com 3 m e R$ 150,00 o metro adicional;
 *  - tubo de cobre 1/4: 1 m por metro (0,123 kg por metro, na unidade do estoque) → 3 m = 0,369 kg; 5 m = 0,615 kg;
 *  - isolamento em barra de 2 m: 0,5 barra por metro, arredonda para cima → 3 m = 1,5 → 2 barras; 5 m = 2,5 → 3 barras;
 *  - suporte: 1, não acompanha;
 *  - 5 m de linha = 2 m a mais × R$ 150,00 = + R$ 300,00 no serviço (no lugar do preço de venda dos materiais).
 */
import { describe, expect, it } from "vitest";
import {
  ajusteDosMetros, aplicarMetros, materiaisDaLinha, camposMetrosParaGravar, erroDosMetrosDoKit, marcarAlteracao, metrosDosKits, quantidadeDoItemNoKit, quantidadeNosMetros, voltarAoPadrao,
} from "@/lib/orcamentos/metros-linha";
import { expandirComposicao } from "@/lib/estoque/composicao";
import { materializarComposicao, prepararServicosComMateriais, valorDaLinha, type MaterialOrcamento } from "@/lib/orcamentos/materiais";

const PRODUTO = (id: string, nome: string, unidade: string) => ({ id, nome, unidade, ativo: true, categoriaProduto: { comportamento: "INCLUSO_NO_SERVICO" } });
const KIT = {
  id: "k1", nome: "Linha split", comprimentoPadrao: "3", valorMetroAdicional: "150",
  itens: [
    { produtoId: "tubo", quantidade: "0.123", escalaComprimento: true, arredondaCima: false, produto: PRODUTO("tubo", "Tubo de cobre 1/4", "kg") },
    { produtoId: "isol", quantidade: "0.5", escalaComprimento: true, arredondaCima: true, produto: PRODUTO("isol", "Isolamento (barra 2 m)", "un") },
    { produtoId: "sup", quantidade: "1", escalaComprimento: false, arredondaCima: false, produto: PRODUTO("sup", "Suporte", "un") },
  ],
};

describe("metros de linha", () => {
  it("quantidade nos metros: barra de 2 m (0,5/m) arredondando: 3 m = 2, 5 m = 3; tubo 0,123 kg/m: 3 m = 0,369, 5 m = 0,615", () => {
    expect([quantidadeNosMetros(0.5, 3, true), quantidadeNosMetros(0.5, 5, true), quantidadeNosMetros(0.5, 4, true)]).toEqual([2, 3, 2]);
    expect([quantidadeNosMetros(0.123, 3), quantidadeNosMetros(0.123, 5)]).toEqual([0.369, 0.615]);
    // Exato não sobe (1/3 por metro × 3 m = 1, nunca 2)
    expect(quantidadeNosMetros(1 / 3, 3, true)).toBe(1);
    expect(quantidadeDoItemNoKit(KIT.itens[2], KIT, 2)).toEqual({ quantidade: 2, porMetro: null });
    expect(quantidadeDoItemNoKit(KIT.itens[1], KIT, 1)).toEqual({ quantidade: 2, porMetro: 0.5 });
    // Kit sem comprimento: o item é como sempre (quantidade × kits)
    expect(quantidadeDoItemNoKit(KIT.itens[0], { comprimentoPadrao: null }, 2)).toEqual({ quantidade: 0.246, porMetro: null });
  });

  it("a composição expande o kit no comprimento padrão e o orçamento sai com os metros do kit", () => {
    const ef = expandirComposicao([{ kitId: "k1", quantidade: 1, kit: KIT }]);
    expect(ef.map((m) => [m.produtoId, m.quantidade, m.escalaComprimento ?? false, m.quantidadePorMetro ?? null])).toEqual([["tubo", 0.369, true, 0.123], ["isol", 2, true, 0.5], ["sup", 1, false, null]]);
    expect(metrosDosKits([{ comprimentoPadrao: null }, KIT])).toEqual({ metrosPadrao: 3, valorMetroAdicional: 150 });
    const ms = materializarComposicao(ef, () => 100, new Map());
    expect(ms.map((m) => [m.quantidade, m.quantidadePadrao, m.escalaComprimento ?? false, m.arredondaCima ?? false])).toEqual([[0.369, 0.369, true, false], [2, 2, true, true], [1, 1, false, false]]);
  });

  const linha = (metros: number, materiais: MaterialOrcamento[]) => ({ descricao: "Instalação split", quantidade: 1, valorUnitario: 800, metrosLinha: metros, metrosPadrao: 3, valorMetroAdicional: 150, materiais });
  const base = () => materializarComposicao(expandirComposicao([{ kitId: "k1", quantidade: 1, kit: KIT }]), () => 100, new Map()).map((m, i) => ({ ...m, id: `m${i}` }));

  it("5 m: os que acompanham se recalculam sem somar pela venda; o serviço soma 2 m × R$ 150 = R$ 300; menos de 3 m não abate", () => {
    const cinco = aplicarMetros(base(), 5);
    expect(cinco.map((m) => [m.quantidade, m.quantidadePadrao])).toEqual([[0.615, 0.615], [3, 3], [1, 1]]);
    expect(valorDaLinha(linha(5, cinco))).toMatchObject({ valorBase: 800, ajusteMetros: 300, ajuste: 300, valorTotal: 1100 });
    expect(ajusteDosMetros({ metrosLinha: 2, metrosPadrao: 3, valorMetroAdicional: 150 })).toBe(0);
    expect(valorDaLinha(linha(2, aplicarMetros(base(), 2)))).toMatchObject({ ajusteMetros: 0, valorTotal: 800 });
    // "Cobrado à parte": os materiais já vão em linha própria pela quantidade; o metro adicional não soma
    expect(valorDaLinha(linha(5, cinco), "A_PARTE")).toMatchObject({ ajusteMetros: 0, valorTotal: 800 });
  });

  it("alterado à mão: não é sobrescrito ao mudar os metros; a diferença soma pela venda; voltar ao padrão desfaz", () => {
    let ms = aplicarMetros(base(), 5);
    ms = ms.map((m) => (m.produtoId === "isol" ? marcarAlteracao(m, 4) : m));
    expect(ms[1]).toMatchObject({ quantidade: 4, quantidadePadrao: 3, alteradoMao: true });
    ms = aplicarMetros(ms, 6);
    // 6 m: o padrão das barras vira 3 (2,999…→3), a quantidade digitada (4) fica; tubo 0,738
    expect(ms.map((m) => [m.quantidade, m.quantidadePadrao])).toEqual([[0.738, 0.738], [4, 3], [1, 1]]);
    // (4 − 3) × R$ 100 = + R$ 100 pela regra de sempre; + 3 m × R$ 150 = R$ 450
    expect(valorDaLinha(linha(6, ms))).toMatchObject({ ajusteMetros: 450, ajuste: 550, valorTotal: 1350 });
    expect(voltarAoPadrao(ms[1])).toMatchObject({ quantidade: 3, alteradoMao: false });
    // Digitar o próprio padrão não marca
    expect(marcarAlteracao(ms[0], 0.738).alteradoMao).toBe(false);
    // Item fora do kit/que não acompanha: como sempre
    expect(marcarAlteracao(ms[2], 2)).toMatchObject({ quantidade: 2 });
    expect(marcarAlteracao(ms[2], 2).alteradoMao).toBeUndefined();
  });

  it("o servidor refaz o padrão pelos metros (o que veio da tela não vale) e grava os metros da linha", () => {
    const falsificado = aplicarMetros(base(), 5).map((m) => (m.produtoId === "isol" ? { ...m, quantidadePadrao: 99, quantidade: 99 } : m));
    const prep = prepararServicosComMateriais([linha(5, falsificado)]);
    expect(prep.linhas[0].materiais.map((m) => [m.quantidade, m.quantidadePadrao])).toEqual([[0.615, 0.615], [3, 3], [1, 1]]);
    expect(prep.linhas[0].valor.valorTotal).toBe(1100);
    expect(camposMetrosParaGravar({ metrosLinha: "5", metrosPadrao: 3, valorMetroAdicional: 150 })).toEqual({ metrosLinha: 5, metrosPadrao: 3, valorMetroAdicional: 150 });
    expect(camposMetrosParaGravar({})).toEqual({ metrosLinha: null, metrosPadrao: null, valorMetroAdicional: null });
  });

  it("conferência do kit", () => {
    expect(erroDosMetrosDoKit({ comprimentoPadrao: 3, valorMetroAdicional: 150 }, KIT.itens)).toBeNull();
    expect(erroDosMetrosDoKit({}, [{ quantidade: 1 }])).toBeNull();
    expect(erroDosMetrosDoKit({ comprimentoPadrao: 0 }, [])).toMatch(/maior que zero/);
    expect(erroDosMetrosDoKit({ valorMetroAdicional: 10 }, [])).toMatch(/Informe o comprimento padrão/);
    expect(erroDosMetrosDoKit({}, [{ quantidade: 1, escalaComprimento: true }])).toMatch(/itens que acompanham/);
    // Arredondar sem acompanhar os metros: não é erro (a gravação ignora; a tela nem oferece)
    expect(erroDosMetrosDoKit({ comprimentoPadrao: 3 }, [{ quantidade: 1, arredondaCima: true }])).toBeNull();
  });

  it("a quantidade do serviço multiplica: o padrão de uma unidade × a quantidade, menos o mudado à mão e o avulso", () => {
    const de = (quantidade: number, quantidadePorUnidade: number | null, extra = {}) => ({ quantidade, quantidadePadrao: quantidadePorUnidade ?? 0, quantidadePorUnidade, ...extra });
    const q = (ms: { quantidade: number; quantidadePadrao: number }[]) => ms.map((m) => [m.quantidade, m.quantidadePadrao]);
    const linha = [de(1, 1), de(0.2, 0.2), de(3, 1), de(0, 1), de(2, null)];
    const cinco = materiaisDaLinha(linha, { quantidade: 5 });
    expect(q(cinco)).toEqual([[5, 5], [1, 1], [3, 5], [0, 5], [2, 0]]);
    // Refazer não acumula; campo em digitação (vazio, zero) não mexe; voltar a 1 volta ao começo
    expect(materiaisDaLinha(cinco, { quantidade: 5 })).toEqual(cinco);
    expect(materiaisDaLinha(cinco, { quantidade: 0 })).toEqual(cinco);
    expect(materiaisDaLinha(cinco, { quantidade: "" })).toEqual(cinco);
    expect(materiaisDaLinha(cinco, { quantidade: 1 })).toEqual(linha);
    // Barra de 2 m arredondada em cada unidade: 2 instalações de 5 m = 2 × 3 barras; gravado sem o valor por unidade, uma vez
    const barra = de(2, 2, { escalaComprimento: true, arredondaCima: true, quantidadePorMetro: 0.5, alteradoMao: false });
    const cincoMetros = { quantidade: 2, metrosPadrao: 3, metrosLinha: 5 };
    expect(q(materiaisDaLinha([barra, { ...barra, quantidadePorUnidade: null }], cincoMetros))).toEqual([[6, 6], [3, 3]]);
  });
});
