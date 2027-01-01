// A palavra que só começa como uma peça não responde o item do checklist: "gastei 45 reais" não é "Carga de gás: OK".
import { describe, expect, it } from "vitest";
import { contarPelaRegra, validarDoModelo, type ContextoContar } from "@/lib/ia/contar";
import { materiaisDaFala } from "@/lib/os/ja-feita/ler-server";

const ITENS = [
  "Limpeza dos filtros de ar", "Dreno e bandeja: limpeza e verificação de vazamento de água", "Carga de gás refrigerante e verificação de vazamentos",
  "Conexões elétricas e aperto de bornes", "Aterramento", "Compressor", "Motor do ventilador", "Controle remoto", "Capacitor", "Correias e polias", "Pressostato",
];
const contexto = (itens = ITENS): ContextoContar => ({
  equipamentos: [{ id: "e1", nome: "Salão", apelidos: ["Salão"], respostas: {}, itens: itens.map((texto, i) => ({ id: `i${i}`, texto, tipoResposta: "OK_ATENCAO_NA" as const, ativo: true, unidade: null })) }],
  atualId: "e1", pmoc: false,
});
const respondidos = (r: ReturnType<typeof contarPelaRegra>) => r.equipamentos.flatMap((e) => e.itens.map((i) => i.texto));

describe("palavra parecida com a peça", () => {
  it.each([
    "troquei 1 capacete e gastei 45 reais", "gastei duas horas, tudo certo", "o gasto foi de 30 reais, ok", "comprei um disjuntor, tudo certo", "a compra da peça está ok",
    "o cliente tem contrato e está tudo certo", "contratei um ajudante, tudo certo", "deixei na entrada do terraço, tudo certo", "o motorista chegou, tudo certo",
    "a correspondência está ok", "peguei a chave no corredor, tudo certo", "almocei com pressa, tudo certo", "chamei o eletricista, tudo certo", "o sistema de refrigeração está ok",
  ])("não responde item nenhum: %s", (fala) => {
    const r = contarPelaRegra(fala, contexto());
    expect(respondidos(r)).toEqual([]);
  });

  it.each([
    ["gás ok", ITENS[2]], ["gás refrigerante ok", ITENS[2]], ["os gases estão ok", ITENS[2]], ["testei o compressor, ok", "Compressor"], ["motor do ventilador ok", "Motor do ventilador"],
    ["controle remoto testado, ok", "Controle remoto"], ["fio terra conferido, ok", "Aterramento"], ["troquei o capacitor, ok", "Capacitor"], ["correias ok", "Correias e polias"],
  ])("a peça dita continua valendo: %s", (fala, item) => {
    expect(respondidos(contarPelaRegra(fala, contexto()))).toEqual([item]);
  });

  it("a palavra parecida vale quando o próprio item a traz", () => {
    expect(respondidos(contarPelaRegra("limpei o terraço, ok", contexto(["Limpeza do terraço técnico", "Aterramento"])))).toEqual(["Limpeza do terraço técnico"]);
  });

  const pecas = (r: ReturnType<typeof contarPelaRegra>) => r.equipamentos.flatMap((e) => e.pecas.map((p) => `${p.quantidade} ${p.unidade} ${p.descricao}`));
  it.each([
    "gastei 45 reais", "gastei quarenta e cinco reais", "gastei R$ 45", "gastei R$ 45,50 no almoço", "gastei uns 45 reais de gasolina", "gastei 45,90 reais com pedágio", "gastei 1 real", "gastei 1.200 reais",
    "gastei 45 reais e 50 centavos", "gastei 45 no posto", "gastei dois mil reais", "gastei mais de 45 reais", "gastei 45", "gastei duas horas", "usei 40 minutos", "gastei 45 contos",
  ])("dinheiro e tempo nunca viram material: %s", (fala) => {
    expect(pecas(contarPelaRegra(fala, contexto()))).toEqual([]);
    expect(materiaisDaFala(fala)).toEqual([]);
  });
  it.each([
    ["gastei 45 reais e usei 2 filtros", ["2 un filtros"]], ["troquei o capacitor e gastei 45 reais", ["1 un capacitor"]], ["troquei o capacitor de 45 reais", ["1 un capacitor"]],
    ["usei 2 capacitores de R$ 45 cada", ["2 un capacitores"]], ["troquei o capacitor que custou 45 reais", ["1 un capacitor"]], ["gastei 3 metros de tubo", ["3 m tubo"]], ["gastei 2 filtros", ["2 un filtros"]],
    ["troquei o capacitor de 35", ["1 un capacitor de 35"]], ["usei 45 parafusos", ["45 un parafusos"]], ["coloquei 1 contator", ["1 un contator"]], ["usei 2 realces", ["2 un realces"]],
  ])("a peça dita junto do gasto continua valendo: %s", (fala, esperado) => {
    expect(pecas(contarPelaRegra(fala, contexto()))).toEqual(esperado);
  });
  it.each([
    ["gastei 45 reais", { descricao: "reais", quantidade: 45 }, []], ["gastei 45 reais de gasolina", { descricao: "gasolina", quantidade: 45 }, []], ["gastei duas horas no serviço", { descricao: "horas", quantidade: 2 }, []],
    ["o capacitor eu troquei, paguei 45 reais", { descricao: "45 reais", quantidade: 1 }, []], ["botei um capacitor novo de 45 reais", { descricao: "capacitor novo", quantidade: 45 }, ["1 un capacitor novo"]],
  ])("nem quando vem da IA: %s", (fala, peca, esperado) => {
    const c = contexto(), semPecas = { ...contarPelaRegra(fala, c), equipamentos: [] };
    const r = validarDoModelo({ itens: [], pecas: [{ equipamentoId: "e1", unidade: "un", trecho: fala, ...peca }] }, fala, c, semPecas);
    expect(pecas(r)).toEqual(esperado);
  });

  it("a resposta da IA com o trecho parecido também não entra", () => {
    const fala = "troquei 1 capacitor e gastei 45 reais", c = contexto(), regra = contarPelaRegra(fala, c);
    const saida = { equipamentos: [{ equipamentoId: "e1", itens: [{ itemId: "i2", status: "OK", valor: null, unidade: null, observacao: null, trecho: "gastei 45 reais" }], campos: [], pecas: [], observacao: null }], perguntas: [] };
    expect(respondidos(validarDoModelo(saida as unknown as Parameters<typeof validarDoModelo>[0], fala, c, regra))).not.toContain(ITENS[2]);
  });
});
