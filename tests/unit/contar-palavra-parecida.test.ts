// A palavra que só começa como uma peça não responde o item do checklist: "gastei 45 reais" não é "Carga de gás: OK".
import { describe, expect, it } from "vitest";
import { contarPelaRegra, validarDoModelo, type ContextoContar } from "@/lib/ia/contar";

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

  it("a resposta da IA com o trecho parecido também não entra", () => {
    const fala = "troquei 1 capacitor e gastei 45 reais", c = contexto(), regra = contarPelaRegra(fala, c);
    const saida = { equipamentos: [{ equipamentoId: "e1", itens: [{ itemId: "i2", status: "OK", valor: null, unidade: null, observacao: null, trecho: "gastei 45 reais" }], campos: [], pecas: [], observacao: null }], perguntas: [] };
    expect(respondidos(validarDoModelo(saida as unknown as Parameters<typeof validarDoModelo>[0], fala, c, regra))).not.toContain(ITENS[2]);
  });
});
