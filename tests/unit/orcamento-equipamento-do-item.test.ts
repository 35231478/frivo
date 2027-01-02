/** O equipamento de cada linha do orçamento: os nomes, as sequências e o que entra no cálculo. Regras puras. */
import { describe, expect, it } from "vitest";
import { equipamentosDasLinhas, idsDeEquipamento, juntarSequencia, listaDeNomes } from "@/lib/orcamentos/equipamentos-do-item";
import { oferecidos } from "@/components/orcamento/equipamentos-da-linha";
import { montarValoresOrcamento } from "@/lib/orcamento-helpers";
import { itensParaOs } from "@/lib/orcamentos/gerar-os";
import { retratoDosItens } from "@/lib/orcamentos/editar-venda";
import { sugerirItensDaOs } from "@/lib/orcamentos/sugestoes-os";
import { mudancasDoOrcamento } from "@/lib/orcamentos/historico-campos";

describe("os nomes", () => {
  it("salas em sequência juntam; duas seguidas e as soltas ficam como são", () => {
    expect(juntarSequencia(["Consultório 1", "Consultório 2", "Consultório 3"])).toEqual(["Consultório 1 a 3"]);
    expect(juntarSequencia(["Sala 1", "Sala 2", "Recepção", "Sala 4"])).toEqual(["Sala 1", "Sala 2", "Recepção", "Sala 4"]);
    expect(juntarSequencia(["Sala 101", "Sala 102", "Sala 103", "Loja 104"])).toEqual(["Sala 101 a 103", "Loja 104"]);
  });
  it("em ordem, sem repetir, e acima de quatro nomes termina em e mais N", () => {
    expect(listaDeNomes(["Sala 10", "Sala 2", "Sala 2 ", ""])).toBe("Sala 2, Sala 10");
    expect(listaDeNomes(["Copa", "Diretoria", "Estoque", "Recepção", "Sala 1", "Sala 2", "Sala 3"])).toBe("Copa, Diretoria, Estoque, Recepção e mais 1");
    expect(listaDeNomes([])).toBe("");
  });
  it("ids: sem vazio, sem repetido, e o que não é lista vira nada", () => {
    expect(idsDeEquipamento(["a", "", "a", 3, "b"])).toEqual(["a", "b"]);
    expect(idsDeEquipamento(undefined)).toEqual([]);
    expect(equipamentosDasLinhas([{ equipamentoIds: ["a", "b"] }, {}, { equipamentoIds: ["b", "c"] }])).toEqual(["a", "b", "c"]);
  });
});

describe("a escolha na linha", () => {
  const lista = [{ id: "a", rotulo: "A", localId: "l1" }, { id: "b", rotulo: "B", localId: "l2" }, { id: "c", rotulo: "C", localId: "l2" }];
  it("com o local escolhido, os dele e os que a linha já tem; local sem equipamento, todos", () => {
    expect(oferecidos(lista, "l2", []).map((e) => e.id)).toEqual(["b", "c"]);
    expect(oferecidos(lista, "l2", ["a"]).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(oferecidos(lista, "l3", []).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(oferecidos(lista, null, []).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });
});

describe("nenhum valor depende do equipamento", () => {
  const material = { produtoId: null, descricao: "Capacitor", unidade: "un", comportamento: "VENDA_A_PARTE", quantidade: 2, quantidadePadrao: 2, valorVendaUnit: 35.5, custoUnit: null, origem: "AVULSO", kitNome: null, ordem: 0 };
  const dados = (equipamentoIds?: string[]) => ({
    servicos: [{ catalogoId: null, descricao: "Corretiva", quantidade: 3, valorUnitario: 133.33, valorManual: false, materiais: [material], equipamentoIds }],
    produtos: [{ catalogoId: null, descricao: "Filtro", quantidade: 7, valorUnitario: 12.47, valorManual: false, equipamentoIds }],
    desconto: 0, tipoDesconto: "VALOR", descontoServicos: 7.5, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 10, tipoDescontoProdutos: "VALOR",
  }) as any;
  const sem = montarValoresOrcamento(dados(), 5), com = montarValoresOrcamento(dados(["e1", "e2"]), 5);
  it("total, ISS e descontos são os mesmos com e sem ele", () => {
    expect(com.totais).toEqual(sem.totais);
    expect(com.campos).toEqual(sem.campos);
    expect(com.totais.valorIss).toBeGreaterThan(0);
  });
  it("a peça que nasce do serviço leva os dele, e a OS recebe os de cada linha", () => {
    expect([com.servicos[0], com.produtos[0], com.pecas[0]].map((l) => l.equipamentoIds)).toEqual([["e1", "e2"], ["e1", "e2"], ["e1", "e2"]]);
    expect(itensParaOs(com.servicos as any, [...com.produtos, ...com.pecas] as any).map((i) => i.equipamentoIds)).toEqual([["e1", "e2"], ["e1", "e2"], ["e1", "e2"]]);
    expect(itensParaOs([{ descricao: "Antiga", quantidade: 1, valorUnitario: 1, valorTotal: 1 }], [])[0].equipamentoIds).toEqual([]);
  });
  it("na venda aprovada, trocar o equipamento conta como mudança de item; a linha antiga, sem o campo, não", () => {
    const l = (x: object) => ({ servicos: [{ descricao: "Limpeza", quantidade: 1, valorTotal: 10, ...x }], produtos: [] }) as any;
    expect(retratoDosItens(l({}))).toBe(retratoDosItens(l({ equipamentoIds: [] })));
    expect(retratoDosItens(l({ equipamentoIds: ["a"] }))).not.toBe(retratoDosItens(l({ equipamentoIds: ["b"] })));
  });
});

it("o item sugerido pela OS leva os equipamentos em que foi visto", () => {
  const { itens } = sugerirItensDaOs({
    trechos: [{ fonte: "PEDIDO", texto: "Trocar o capacitor da recepção. Trocar capacitor da copa" }],
    equipamentos: [{ id: "eR", titulo: "Split Recepção", capacidadeBtu: null }, { id: "eC", titulo: "Split Copa", capacidadeBtu: null }, { id: "eS", titulo: "Split Sala", capacidadeBtu: null }],
    servicos: [{ id: "s1", nome: "Troca de capacitor", valorPadrao: 120 }], produtos: [],
  });
  expect(itens).toHaveLength(1);
  expect(itens[0]).toMatchObject({ catalogoId: "s1", quantidade: 2, equipamentoIds: ["eR", "eC"] });
});

it("o histórico diz o equipamento de antes e o de depois", () => {
  const r = (equipamentos: string | null) => ({ campos: [], itens: [{ grupo: "Serviço" as const, descricao: "Limpeza", valor: "1 × R$ 10,00", equipamentos }] });
  expect(mudancasDoOrcamento(r(null), r("Recepção"))).toEqual([{ campo: "Equipamentos: Limpeza", antes: "", depois: "Recepção" }]);
  expect(mudancasDoOrcamento(r("Recepção"), r("Recepção"))).toEqual([]);
});
