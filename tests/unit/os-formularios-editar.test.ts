/**
 * Editar as respostas na aba Formulários da OS (23/12) — regra pura: o rascunho, o que mudou de verdade, a condicional
 * que acompanha a resposta, o número da pergunta, os envios do Salvar e por que um formulário não se edita.
 */
import { describe, expect, it } from "vitest";
import {
  enviosDoSalvar, escolherOpcao, lerNumero, mudancasDoFormulario, opcoesNaTela, perguntasNaTela, travaDaEdicao, type EditorDoCampo, type EditorDoItem,
} from "@/lib/os/ficha/formularios-editar";
import { situacaoDoFormulario, tituloRespostas, type PerguntaDoFormulario } from "@/lib/os/ficha/formularios-field";

const base = { resposta: null, opcoes: null, observacao: null, fotos: [], alerta: false, arquivo: null };
const op = (...t: string[]) => t.map((texto) => ({ texto, pontos: 0, marcada: false }));
const item = (id: string, e: Partial<EditorDoItem>, p: Partial<PerguntaDoFormulario> = {}): PerguntaDoFormulario => ({
  ...base, id, texto: id, opcoes: e.tipo && e.tipo !== "OK_ATENCAO_NA" ? null : op("OK", "Atenção", "Não se aplica"), ...p,
  editor: { de: "item", tipo: "OK_ATENCAO_NA", status: null, valor: null, unidade: null, observacao: null, calculada: false, pedirObservacao: false, pedirFoto: false, esperado: null, ...e },
});
const campo = (id: string, e: Partial<EditorDoCampo>, p: Partial<PerguntaDoFormulario> = {}): PerguntaDoFormulario => ({
  ...base, id, texto: id, ...p,
  editor: { de: "campo", tipo: "TEXTO_CURTO", opcoes: null, descricao: null, obrigatorio: false, condicao: null, resposta: null, arquivoUrl: null, ...e },
});

describe("o número digitado", () => {
  it("vírgula, milhar, ponto e vazio; o que não é número é recusado", () => {
    expect(lerNumero("22,4")).toBe(22.4);
    expect(lerNumero("1.250,5")).toBe(1250.5);
    expect(lerNumero("22.4")).toBe(22.4);
    expect(lerNumero(" -3 ")).toBe(-3);
    expect(lerNumero("")).toBeNull();
    for (const r of ["doze", "1,2,3", "4a", "-"]) expect(lerNumero(r)).toBeUndefined();
  });
});

describe("o que o Salvar manda", () => {
  it("só o que mudou; o que voltou ao que estava não vai", () => {
    const ps = [item("i1", { status: "OK" }), item("i2", { tipo: "MEDICAO", valor: 22.4, unidade: "A" }), campo("c1", { resposta: "Sala 2" })];
    expect(mudancasDoFormulario(ps, {}).respostas).toEqual([]);
    expect(mudancasDoFormulario(ps, { i1: { status: "OK" }, i2: { valor: "22,4" }, c1: { resposta: "Sala 2" } }).respostas).toEqual([]);
    expect(mudancasDoFormulario(ps, { i1: { status: "ATENCAO", observacao: " Sujo " }, i2: { valor: "23" }, c1: { resposta: "" } }).respostas)
      .toEqual([{ id: "i1", status: "ATENCAO", observacao: "Sujo" }, { id: "i2", valor: 23 }, { id: "c1", resposta: "" }]);
  });
  it("medição: número inválido vira erro na pergunta; Não se aplica dispensa o número; medir tira o Não se aplica", () => {
    const m = item("m", { tipo: "MEDICAO", valor: 5 });
    expect(mudancasDoFormulario([m], { m: { valor: "cinco" } })).toEqual({ respostas: [], erros: { m: "Informe um número. Use vírgula para os decimais." } });
    expect(mudancasDoFormulario([m], { m: { valor: "cinco", status: "NAO_SE_APLICA" } })).toEqual({ respostas: [{ id: "m", status: "NAO_SE_APLICA" }], erros: {} });
    const na = item("m", { tipo: "MEDICAO", status: "NAO_SE_APLICA" });
    expect(mudancasDoFormulario([na], { m: { status: null, valor: "7" } }).respostas).toEqual([{ id: "m", valor: 7 }]);
    expect(mudancasDoFormulario([na], { m: { status: null } }).respostas).toEqual([{ id: "m", status: null }]);
  });
  it("cada arquivo num envio só dele; os textos juntos", () => {
    const r = [{ id: "a", resposta: "x" }, { id: "b", arquivoUrl: "data:1" }, { id: "c", arquivoUrl: null }, { id: "d", arquivoUrl: "data:2" }];
    expect(enviosDoSalvar(r).map((e) => e.map((x) => x.id))).toEqual([["a", "c"], ["b"], ["d"]]);
    expect(enviosDoSalvar([])).toEqual([]);
  });
});

describe("as opções", () => {
  it("a escolha troca a marcada; a múltipla seleção marca e desmarca na ordem das opções", () => {
    const i = item("i", { status: "OK" });
    expect(escolherOpcao(i, undefined, "Atenção")).toEqual({ status: "ATENCAO" });
    expect(opcoesNaTela(i, { status: "ATENCAO" })!.filter((o) => o.marcada).map((o) => o.texto)).toEqual(["Atenção"]);
    const m = campo("m", { tipo: "MULTIPLA_ESCOLHA", resposta: '["C"]' }, { opcoes: op("A", "B", "C") });
    const r = escolherOpcao(m, undefined, "A");
    expect(r).toEqual({ resposta: '["A","C"]' });
    expect(escolherOpcao(m, escolherOpcao(m, r, "A"), "C")).toEqual({ resposta: "" });
  });
});

describe("a condicional", () => {
  const ps = [
    campo("c1", { tipo: "SIM_NAO", resposta: "Não" }, { opcoes: op("Sim", "Não"), numero: 1, resposta: "Não" }),
    campo("c2", { condicao: { origem: "c1", operador: "IGUAL", valor: "Sim" } }, { numero: 2, oculta: true }),
    campo("c3", { resposta: "ok" }, { numero: 3, resposta: "ok" }),
  ];
  it("escondida não aparece, não conta e não muda o número das outras; aparece quando a resposta muda", () => {
    expect(perguntasNaTela(ps, {}).map((p) => p.numero)).toEqual([1, 3]);
    expect(situacaoDoFormulario(ps)).toBe("RESPONDIDO");
    expect(tituloRespostas({ perguntas: ps } as never)).toBe("Respostas (2)");
    expect(perguntasNaTela(ps, { c1: { resposta: "Sim" } }).map((p) => p.numero)).toEqual([1, 2, 3]);
  });
  it("o que foi escrito numa pergunta que deixou de aparecer não vai no Salvar", () => {
    const r = { c1: { resposta: "Sim" }, c2: { resposta: "Vazamento" } };
    expect(mudancasDoFormulario(ps, r).respostas.map((x) => x.id)).toEqual(["c1", "c2"]);
    expect(mudancasDoFormulario(ps, { ...r, c1: { resposta: "Não" } }).respostas).toEqual([]);
  });
});

it("quando não se edita: OS cancelada, atividade concluída e o formulário da versão anterior", () => {
  expect(travaDaEdicao({ origem: "checklist" }, "EM_ANDAMENTO", "EM_ANDAMENTO")).toBeNull();
  expect(travaDaEdicao({ origem: "checklist" }, "CONCLUIDA", "EM_ANDAMENTO")).toBe("Atividade concluída. Reabra a atividade para corrigir as respostas.");
  expect(travaDaEdicao({ origem: "checklist" }, "EM_ANDAMENTO", "CANCELADA")).toContain("OS cancelada");
  expect(travaDaEdicao({ origem: "formulario_atividade" }, "EM_ANDAMENTO", "EM_ANDAMENTO")).toContain("só leitura");
});
