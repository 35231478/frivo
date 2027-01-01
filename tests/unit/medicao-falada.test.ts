import { describe, expect, it } from "vitest";
import { contarPelaRegra, normalizarFala, validarDoModelo, type ContextoContar, type ItemContar, type ResultadoContar } from "@/lib/ia/contar";
import { contarComIA } from "@/lib/ia/contar-server";
import { COM_MEDICAO, OUTROS_CHECKLISTS, SEM_MEDICAO, type Fala } from "./helpers/falas-de-tecnico";

const medir = (id: string, texto: string, unidade: string, grandeza: string | null = null): ItemContar => ({ id, texto, tipoResposta: "MEDICAO", ativo: true, unidade, grandeza });
const ok = (id: string, texto: string): ItemContar => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", ativo: true, unidade: null });
const ITENS = [
  ok("filtro", "Limpeza dos filtros de ar"), ok("dreno", "Dreno e bandeja: limpeza e verificação de vazamento de água"), ok("eletrica", "Aperto dos terminais elétricos"),
  medir("succao", "Pressão de sucção", "psi", "SUCCAO"), medir("descarga", "Pressão de descarga", "psi", "DESCARGA"),
  medir("compressor", "Corrente do compressor", "A", "CORRENTE_COMPRESSOR"), medir("ventiladores", "Corrente dos ventiladores", "A", "CORRENTE_VENTILADORES"),
  medir("insuf", "Temperatura de insuflamento", "°C", "INSUFLAMENTO"), medir("retorno", "Temperatura de retorno", "°C", "RETORNO"),
  medir("tensao", "Tensão de alimentação", "V"), medir("super", "Superaquecimento", "K", "SUPERAQUECIMENTO"), medir("fluido", "Fluido refrigerante adicionado", "kg"),
];
const contexto = (itens: ItemContar[] = ITENS, formulario: ContextoContar["equipamentos"][0]["formulario"] = null): ContextoContar =>
  ({ atualId: "e", pmoc: false, equipamentos: [{ id: "e", nome: "Recepção", apelidos: [], itens, respostas: {}, formulario }] });
const medidos = (r: ResultadoContar) => Object.fromEntries(r.equipamentos.flatMap((e) => e.itens).filter((i) => i.valor !== undefined).map((i) => [i.itemId, i.valor]));
/** O pior modelo: diz cada número da fala em cada medição do checklist */
const modeloQueChuta = (fala: string, itens: ItemContar[]) => ({ itens: [...normalizarFala(fala).matchAll(/-?\d+(?:,\d+)?/g)].map((x) => Number(x[0].replace(",", ".")))
  .flatMap((valor) => itens.filter((i) => i.tipoResposta === "MEDICAO").map((i) => ({ equipamentoId: "e", itemId: i.id, valor, trecho: fala }))) });
const conferir = (falas: { fala: string; mede: object; itens?: ItemContar[] }[]) => {
  const erros = falas.flatMap(({ fala, mede, itens = ITENS }) => {
    const c = contexto(itens), regra = contarPelaRegra(fala, c), ia = validarDoModelo(modeloQueChuta(fala, itens), fala, c, regra);
    return [["sem IA", medidos(regra)], ["com IA", medidos(ia)]].flatMap(([como, leu]) => { try { expect(leu).toEqual(mede); return []; } catch { return [`${como}: "${fala}" leu ${JSON.stringify(leu)}, o certo é ${JSON.stringify(mede)}`]; } });
  });
  expect(erros).toEqual([]);
};

describe("medição dita na fala do técnico", () => {
  it(`${SEM_MEDICAO.length} falas sem medição: hora, data, quantidade, sala, telefone, dinheiro, modelo e peça não viram valor`, () => {
    expect(SEM_MEDICAO.length).toBeGreaterThanOrEqual(40);
    expect(SEM_MEDICAO.every((f: Fala) => !Object.keys(f.mede).length)).toBe(true);
    conferir(SEM_MEDICAO);
  });
  it(`${COM_MEDICAO.length} falas com medição: a grandeza ou a unidade dita junto entra, mesmo com hora e sala na mesma fala`, () => conferir(COM_MEDICAO));
  it("os outros checklists: câmara, água e o que só tem uma medição de cada grandeza", () =>
    conferir(OUTROS_CHECKLISTS.map((f) => ({ ...f, itens: f.itens.map((i) => medir(i.id, i.texto, i.unidade, i.grandeza)) }))));

  it("a IA que corta a hora do trecho não passa: o número vale pelo lugar dele na fala", () => {
    const fala = "Hoje das 13h às 13h30 fiz a manutenção corretiva no compressor, tudo limpo", c = contexto(), regra = contarPelaRegra(fala, c);
    for (const trecho of ["das 13", "13h às 13", "fiz a manutenção corretiva no compressor", "13h às 13h30 fiz a manutenção corretiva no compressor"]) {
      expect(medidos(validarDoModelo({ itens: [{ equipamentoId: "e", itemId: "compressor", valor: 13, unidade: "A", trecho }] }, fala, c, regra))).toEqual({});
    }
  });
  it("a IA completa a medição dita, com o valor e a unidade da fala", () => {
    const fala = "a linha de baixa ficou em 118 psi", c = contexto();
    const r = validarDoModelo({ itens: [{ equipamentoId: "e", itemId: "succao", valor: 118, trecho: fala }] }, fala, c, { equipamentos: [], semEquipamento: [], origem: "regra" });
    expect(r.equipamentos[0].itens).toEqual([expect.objectContaining({ itemId: "succao", valor: 118, unidade: "psi", origem: "ia" })]);
  });
  it("a temperatura abaixo de zero dita como \"menos dezoito\" vale na resposta da IA", () => {
    const itens = [medir("camara", "Temperatura medida na câmara", "°C")], fala = "a câmara tava em menos dezoito graus", c = contexto(itens);
    const ler = (valor: number) => medidos(validarDoModelo({ itens: [{ equipamentoId: "e", itemId: "camara", valor, trecho: fala }] }, fala, c, { equipamentos: [], semEquipamento: [], origem: "regra" }));
    expect(ler(-18)).toEqual({ camara: -18 });
    expect(ler(18)).toEqual({});
  });
  it("no servidor, com a IA respondendo a hora como corrente, o item fica em branco e a frase vai para a observação", async () => {
    const fala = "Hoje das 13h às 13h30 fiz a manutenção corretiva";
    const cliente = { beta: { messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify({ itens: [{ equipamentoId: "e", itemId: "compressor", valor: 13, unidade: "A", trecho: fala }] }) }], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn" }) } } };
    const { resultado } = await contarComIA(fala, contexto(), { cliente: cliente as never, comModelo: true });
    expect(medidos(resultado)).toEqual({});
    expect(resultado.equipamentos[0]).toMatchObject({ observacao: fala, perguntas: [] });
  });
  it("dois valores para a mesma medição viram pergunta, sem valor", () => {
    const e = contarPelaRegra("corrente do compressor 6, 7 amperes", contexto()).equipamentos[0];
    expect(e.itens).toEqual([]);
    expect(e.perguntas).toEqual([expect.objectContaining({ itemId: "compressor", texto: expect.stringContaining("qual foi o valor?") })]);
  });
  it("pergunta numérica do formulário: a contada entra, a medida pede a grandeza ou a unidade, e a hora nunca entra", () => {
    const campo = (id: string, label: string, unidade?: string) => ({ id, label, tipo: "NUMERO", ativo: true, opcoes: unidade ? { unidade } : null });
    const c = contexto([], { id: "f", campos: [campo("filtros", "Filtros trocados"), campo("tensao", "Tensão do quadro", "V")], respostas: {} });
    const lidos = (fala: string) => Object.fromEntries(contarPelaRegra(fala, c).equipamentos.flatMap((e) => e.campos).map((x) => [x.campoId, x.resposta]));
    expect(lidos("filtros trocados 4")).toEqual({ filtros: "4" });
    expect(lidos("filtros trocados às 14h")).toEqual({});
    expect(lidos("tensão do quadro 221 volts")).toEqual({ tensao: "221" });
    expect(lidos("tensão do quadro medida às 9h")).toEqual({});
  });
});
