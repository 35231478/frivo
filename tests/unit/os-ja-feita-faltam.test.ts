/** Serviço já feito, antes de registrar: a sugestão de Antes e Depois e os itens do checklist que faltam (regras puras) */
import { describe, expect, it } from "vitest";
import { sugestaoAntesDepois, type FotoDoCartao } from "@/lib/os/ja-feita/cartao";
import { itensQueFaltam, textoItensQueFaltam } from "@/lib/os/ja-feita/faltam";
import { estadoDaConferencia, operacoesDaConferencia, type Conferencia } from "@/lib/tecnico/contar-gravar";
import type { EquipamentoContado, ItemProposto } from "@/lib/ia/contar";

const foto = (clientId: string, tiradaEm: string | null = null, de?: FotoDoCartao["de"]): FotoDoCartao => ({ clientId, dataUrl: "", tiradaEm, ...(de && { de }) });
const UM = [{ id: "q1" }], ANTES = { equipamentoId: "q1", momento: "ANTES" }, DEPOIS = { equipamentoId: "q1", momento: "DEPOIS" };

describe("sugestão de Antes e Depois", () => {
  it("um equipamento e duas fotos ou mais: a primeira e a última; as do meio ficam como Foto geral", () => {
    expect(sugestaoAntesDepois([foto("a"), foto("b"), foto("c")], UM)).toEqual({ a: ANTES, c: DEPOIS });
    // Com a hora de todas, vale a hora; faltando a de uma, a ordem em que entraram
    expect(sugestaoAntesDepois([foto("b", "2026-01-05T18:00:00Z"), foto("a", "2026-01-05T17:00:00Z")], UM)).toEqual({ a: ANTES, b: DEPOIS });
    expect(sugestaoAntesDepois([foto("b", "2026-01-05T18:00:00Z"), foto("a")], UM)).toEqual({ b: ANTES, a: DEPOIS });
  });
  it("sem sugestão com uma foto, sem equipamento, com dois equipamentos ou com alguma foto já marcada", () => {
    expect(sugestaoAntesDepois([foto("a")], UM)).toBeNull();
    expect(sugestaoAntesDepois([foto("a"), foto("b")], [])).toBeNull();
    expect(sugestaoAntesDepois([foto("a"), foto("b")], [...UM, { id: "q2" }])).toBeNull();
    expect(sugestaoAntesDepois([foto("a"), foto("b", null, { equipamentoId: "q1", momento: "ANTES" })], UM)).toBeNull();
  });
});

const item = (itemId: string, extra: Partial<ItemProposto> = {}): ItemProposto => ({ itemId, texto: itemId, trecho: "", status: "OK", umAUm: null, atual: null, origem: "regra", ...extra });
const contado: EquipamentoContado = {
  equipamentoId: "q1", nome: "Split", itens: [item("filtro"), item("dreno", { umAUm: "obrigatorio" })], campos: [], pecas: [{ descricao: "Gás", quantidade: 1, unidade: "kg", trecho: "1 kg de gás" }], observacao: "limpei", parado: null, tudoNormal: null,
  perguntas: [{ chave: "p", tipo: "sem_status", texto: "Correia?", trecho: "correia", itemId: "correia" }], faltam: [{ itemId: "pressao", texto: "Pressão", tipoResposta: "MEDICAO", unidade: "psi" }, { itemId: "gabinete", texto: "Gabinete", tipoResposta: "OK_ATENCAO_NA" }],
};
const conferencia: Conferencia = { itens: [item("filtro"), item("pressao", { status: undefined, valor: 118 })], campos: [], pecas: [], observacao: null, parado: false, tudoNormal: ["gabinete"] };
const operacoes = (c: Conferencia) => operacoesDaConferencia("", { equipamento: { id: "q1" } as never, observacao: null }, c);

describe("itens que faltam", () => {
  it("antes de conferir, conta a pergunta aberta e o que a fala não citou; depois, só vale o que foi confirmado", () => {
    expect(itensQueFaltam(contado)).toBe(3);
    // Faltam o item um a um não confirmado (dreno) e a pergunta (correia)
    expect(itensQueFaltam(contado, { operacoes: operacoes(conferencia) })).toBe(2);
    expect(itensQueFaltam(contado, { operacoes: [] })).toBe(5);
    expect([0, 1, 3].map(textoItensQueFaltam)).toEqual(["", "Falta 1 item", "Faltam 3 itens"]);
  });
  it("a observação sem resposta não completa o item", () => {
    expect(itensQueFaltam({ itens: [item("a", { status: undefined, observacao: "barulho" })], perguntas: [], faltam: [] })).toBe(1);
  });
  it("a folha reabre com o que foi respondido, tirado e confirmado um a um", () => {
    const e = estadoDaConferencia(contado, conferencia);
    expect(e.respostas).toEqual({ pressao: conferencia.itens[1] });
    expect([...e.tirados]).toEqual(["peca:0"]);
    expect([...e.confirmados]).toEqual([]);
    expect([...estadoDaConferencia(contado, { ...conferencia, itens: [item("dreno")] }).confirmados]).toEqual(["item:dreno"]);
  });
});
