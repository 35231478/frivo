// @vitest-environment happy-dom
/**
 * Frivo IA no app, "Contar o que foi feito" (tela):
 *  - sem `contar` no retrato (módulo desligado ou sem permissão) ou OS só leitura: o botão não aparece;
 *  - a proposta aparece destacada, com o trecho da fala; só grava o que ficou confirmado;
 *  - item de segurança/PMOC espera o toque um a um; resposta de outra pessoa mostra as duas e só troca com o toque;
 *  - material citado vira material avulso; observação vai depois da que já existe; Parado só se confirmado;
 *  - sem sinal: a regra do aparelho confere (sem IA) e o relato pode ficar guardado no aparelho;
 *  - textos sem cara de IA (sem exclamação, sem "você").
 */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ConferirEquipamento, ContarOQueFoiFeito } from "@/components/tecnico/contar";
import { operacoesDaConferencia, textoGravados, type Conferencia } from "@/lib/tecnico/contar-gravar";
import { relatosDaAtividade, apagarRelato, estadoDoRelato } from "@/lib/tecnico/contar-guardados";
import type { EquipamentoContado } from "@/lib/ia/contar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn() }));

let raiz: Root; let el: HTMLDivElement;
beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); raiz = createRoot(el); });
afterEach(() => { act(() => raiz.unmount()); el.remove(); vi.unstubAllGlobals(); });
const render = (n: React.ReactElement) => act(() => raiz.render(n));
const q = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const qs = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const tocar = async (s: string | HTMLElement) => { const b = typeof s === "string" ? q(s)! : s; await act(async () => { b.click(); }); };
async function digitar(s: string, v: string) {
  const t = q<HTMLTextAreaElement>(s)!;
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => { set.call(t, v); t.dispatchEvent(new Event("input", { bubbles: true })); });
}

const ITENS = [
  { id: "filtros", texto: "Limpeza dos filtros", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null },
  { id: "dreno", texto: "Dreno e bandeja", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 2, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null },
  { id: "succao", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 3, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: "SUCCAO", valorMin: 100, valorMax: 140 },
];
const eqTela = (id: string, local: string) => ({
  equipamento: { id, titulo: `Split ${local}`, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null },
  itens: ITENS, respostas: {}, formulario: null, fotos: [], feito: false, observacao: null, situacao: null, necessidade: null,
});
const X = (extra: Record<string, unknown> = {}) => ({
  atividade: { id: "at1", status: "EM_ANDAMENTO" }, bloqueada: false, equipamentos: [eqTela("e2", "Sala 2"), eqTela("e3", "Sala 3")], ...extra,
}) as any;

describe("o botão", () => {
  it("sem `contar` no retrato (módulo desligado ou sem permissão): não aparece; com ele, aparece grande", async () => {
    await render(createElement(ContarOQueFoiFeito, { x: X(), r: { contar: null } as any, equipamentoId: "e2", registrar: vi.fn() }));
    expect(q("[data-abrir-contar]")).toBeNull();
    await render(createElement(ContarOQueFoiFeito, { x: X(), r: undefined, equipamentoId: "e2", registrar: vi.fn() }));
    expect(q("[data-abrir-contar]")).toBeNull();
    await render(createElement(ContarOQueFoiFeito, { x: X(), r: { contar: { pmoc: false } }, equipamentoId: "e2", registrar: vi.fn() }));
    const b = q("[data-abrir-contar]")!;
    expect(b.textContent!.trim()).toBe("Contar o que foi feito");
    expect(b.className).toMatch(/min-h-\[56px\]/);
    expect(b.className).toMatch(/w-full/);
  });

  it("OS só leitura (encerrada): não aparece", async () => {
    await render(createElement(ContarOQueFoiFeito, { x: X({ bloqueada: true }), r: { contar: { pmoc: false } }, equipamentoId: "e2", registrar: vi.fn() }));
    expect(q("[data-abrir-contar]")).toBeNull();
  });
});

describe("contar e conferir", () => {
  it("com sinal: pede ao servidor; a proposta aparece destacada com o trecho; grava só o confirmado, pela fila", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
    const pedidos: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      pedidos.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ resultado: {
        origem: "regra+ia", semEquipamento: [], equipamentos: [{
          equipamentoId: "e2", nome: "Sala 2", campos: [], pecas: [], observacao: null, parado: null, tudoNormal: null, perguntas: [], faltam: [],
          itens: [
            { itemId: "filtros", texto: "Limpeza dos filtros", trecho: "limpei os filtros", status: "OK", umAUm: null, atual: null, origem: "regra" },
            { itemId: "succao", texto: "Pressão de sucção", trecho: "sucção cento e dezoito", valor: 118, unidade: "psi", umAUm: null, atual: null, origem: "ia" },
          ],
        }],
      } }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const registrar = vi.fn(async () => {});
    await render(createElement(ContarOQueFoiFeito, { x: X(), r: { contar: { pmoc: false } }, equipamentoId: "e2", registrar }));
    await tocar("[data-abrir-contar]");
    expect(q("[data-folha-contar]")).not.toBeNull();
    await digitar("[data-texto-contar]", "limpei os filtros, sucção cento e dezoito");
    await tocar("[data-conferir-relato]");
    expect(pedidos).toEqual([{ fala: "limpei os filtros, sucção cento e dezoito", equipamentoId: "e2" }]);
    const props = qs("[data-proposta-contar]");
    expect(props).toHaveLength(2);
    expect(props[0].className).toMatch(/bg-acento-claro/);
    expect(props[0].querySelector("[data-trecho]")!.textContent).toBe("“limpei os filtros”");
    expect(props[1].querySelector("[data-valor-proposto]")!.textContent).toBe("118 psi");
    // tira a medição: só o filtro vai
    await tocar(props[1].querySelector("[data-tirar-proposta]") as HTMLElement);
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Confirmar e salvar (1)");
    expect(registrar).not.toHaveBeenCalled(); // nada grava antes da confirmação
    await tocar("[data-confirmar-contar]");
    expect(registrar).toHaveBeenCalledWith([{ tipo: "resposta", atividadeId: "at1", equipamentoId: "e2", itemId: "filtros", dados: { status: "OK" } }]);
  });

  it("sem sinal: a regra do aparelho confere (sem a IA) e não pede ao servidor", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    await render(createElement(ContarOQueFoiFeito, { x: X(), r: { contar: { pmoc: false } }, equipamentoId: "e2", registrar: vi.fn() }));
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    await tocar("[data-abrir-contar]");
    await digitar("[data-texto-contar]", "limpei os filtros, o dreno tava entupidu");
    await tocar("[data-conferir-relato]");
    expect(f).not.toHaveBeenCalled();
    expect(q("[data-sem-ia]")!.textContent).toBe("Conferido pela regra do aparelho, sem a IA.");
    expect(qs("[data-proposta-contar]").map((p) => p.getAttribute("data-proposta-contar"))).toEqual(["item:filtros", "item:dreno"]);
  });

  it("sem sinal: o relato fica guardado no aparelho e a linha diz o que falta; descartar apaga", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    vi.stubGlobal("fetch", vi.fn());
    await render(createElement(ContarOQueFoiFeito, { x: X(), r: { contar: { pmoc: false } }, equipamentoId: "e3", registrar: vi.fn() }));
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    await tocar("[data-abrir-contar]");
    await digitar("[data-texto-contar]", "a da sala 3 ficou parada");
    await tocar("[data-guardar-relato]");
    const [g] = await relatosDaAtividade("at1");
    expect(g).toMatchObject({ atividadeId: "at1", equipamentoId: "e3", texto: "a da sala 3 ficou parada", resultado: null });
    expect(estadoDoRelato(g)).toBe("aguardando");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(q("[data-relato-guardado]")!.textContent).toMatch(/Guardado no aparelho. Processa quando o sinal voltar./);
    await apagarRelato(g.id);
    expect(await relatosDaAtividade("at1")).toEqual([]);
  });
});

const contado = (extra: Partial<EquipamentoContado> = {}): EquipamentoContado => ({
  equipamentoId: "e2", nome: "Sala 2", itens: [], campos: [], pecas: [], observacao: null, parado: null, tudoNormal: null, perguntas: [], faltam: [], ...extra,
});

describe("a conferência de um equipamento", () => {
  it("item de segurança / PMOC: não entra sem o toque um a um", async () => {
    const onGravar = vi.fn();
    await render(createElement(ConferirEquipamento, { s: contado({ itens: [
      { itemId: "aterramento", texto: "Aterramento elétrico", trecho: "aterramento ok", status: "OK", umAUm: "seguranca", atual: null, origem: "regra" },
      { itemId: "filtros", texto: "Limpeza dos filtros", trecho: "filtros ok", status: "OK", umAUm: "pmoc", atual: null, origem: "regra" },
    ] }), passo: 0, total: 1, onGravar, onPular: vi.fn() }));
    expect(qs("[data-motivo-um-a-um]").map((m) => m.textContent)).toEqual(["Segurança: confirme este item", "PMOC: confirme este item"]);
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Nada confirmado");
    expect(q<HTMLButtonElement>("[data-confirmar-contar]")!.disabled).toBe(true);
    await tocar(qs("[data-confirmar-item]")[0]);
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Confirmar e salvar (1)");
    await tocar("[data-confirmar-contar]");
    expect(onGravar.mock.calls[0][0].itens.map((i: { itemId: string }) => i.itemId)).toEqual(["aterramento"]);
  });

  it("resposta de outra pessoa: mostra as duas; sem escolher ou mantendo, nada troca", async () => {
    const onGravar = vi.fn();
    await render(createElement(ConferirEquipamento, { s: contado({ itens: [
      { itemId: "dreno", texto: "Dreno e bandeja", trecho: "o dreno estava entupido", status: "ATENCAO", observacao: "o dreno estava entupido", umAUm: null, atual: { texto: "OK", quem: "Thiago Barros" }, origem: "regra" },
    ] }), passo: 0, total: 1, onGravar, onPular: vi.fn() }));
    const duas = q("[data-duas-respostas]")!;
    expect(duas.textContent).toBe("Agora, por Thiago BarrosOKNa falaAtenção");
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Nada confirmado");
    await tocar("[data-manter-resposta]");
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Nada confirmado");
    await tocar("[data-trocar-resposta]");
    await tocar("[data-confirmar-contar]");
    expect(onGravar.mock.calls[0][0].itens).toEqual([expect.objectContaining({ itemId: "dreno", status: "ATENCAO" })]);
  });

  it("pergunta: medição fora da faixa pede o valor (não adivinha) e o que foi respondido entra", async () => {
    const onGravar = vi.fn();
    await render(createElement(ConferirEquipamento, { s: contado({ perguntas: [
      { chave: "p1", tipo: "fora_da_faixa", texto: "Pressão de sucção: 18 psi está fora do normal (100 a 140). Confirme o valor.", trecho: "sucção dezoito", itemId: "succao", sugestao: { valor: 18, unidade: "psi" } },
    ] }), passo: 0, total: 1, onGravar, onPular: vi.fn() }));
    expect(q<HTMLInputElement>("[data-valor-pergunta]")!.value).toBe("18");
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Nada confirmado");
    const inp = q<HTMLInputElement>("[data-valor-pergunta]")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { set.call(inp, "118"); inp.dispatchEvent(new Event("input", { bubbles: true })); });
    await tocar("[data-usar-valor]");
    expect(q("[data-perguntas-contar]")).toBeNull();
    await tocar("[data-confirmar-contar]");
    expect(onGravar.mock.calls[0][0].itens).toEqual([expect.objectContaining({ itemId: "succao", valor: 118, unidade: "psi" })]);
  });

  it("vários equipamentos: mostra o passo e deixa pular", async () => {
    const onPular = vi.fn();
    await render(createElement(ConferirEquipamento, { s: contado({ nome: "Sala 3", parado: "a máquina da sala 3 ficou parada" }), passo: 1, total: 2, onGravar: vi.fn(), onPular }));
    expect(q("[data-passo-contar]")!.textContent).toBe("2 de 2");
    expect(q("[data-extra-contar='parado']")!.textContent).toMatch(/Situação: Parado/);
    await tocar("[data-pular-contar]");
    expect(onPular).toHaveBeenCalled();
  });

  it("textos sem cara de IA", async () => {
    await render(createElement(ConferirEquipamento, { s: contado({ faltam: [{ itemId: "dreno", texto: "Dreno e bandeja", tipoResposta: "OK_ATENCAO_NA" }], tudoNormal: "tudo certo" }), passo: 0, total: 1, onGravar: vi.fn(), onPular: vi.fn() }));
    const t = document.body.textContent!;
    expect(t).not.toMatch(/!|você|Olá|Vamos|Clique/);
    expect(q("[data-tudo-normal-contar]")!.getAttribute("aria-pressed")).toBe("false"); // desligado por padrão
  });
});

describe("o que grava", () => {
  const e = { equipamento: { id: "e2" }, observacao: "Filtro trocado em novembro", situacao: null, necessidade: null } as any;
  const c = (extra: Partial<Conferencia> = {}): Conferencia => ({ itens: [], campos: [], pecas: [], observacao: null, parado: false, tudoNormal: [], ...extra });

  it("as mesmas gravações do toque: resposta, formulário, material avulso, observação depois da que existe, Parado", () => {
    const ops = operacoesDaConferencia("at1", e, c({
      itens: [
        { itemId: "succao", texto: "", trecho: "", valor: 118, unidade: "psi", umAUm: null, atual: null, origem: "regra" },
        { itemId: "dreno", texto: "", trecho: "", status: "ATENCAO", observacao: "dreno entupido", umAUm: null, atual: null, origem: "regra" },
      ],
      campos: [{ campoId: "c1", formularioId: "f1", label: "Gás", resposta: "Sim", trecho: "", umAUm: null, atual: null, origem: "regra" }],
      pecas: [{ descricao: "Filtro de ar", quantidade: 2, unidade: "un", trecho: "" }],
      observacao: "Cliente pediu orçamento da sala 3",
      parado: true, tudoNormal: ["filtros"],
    })) as any[];
    expect(ops.map((o) => o.tipo)).toEqual(["resposta", "resposta", "resposta", "formulario", "material", "equipamento", "situacaoEquipamento"]);
    expect(ops[0].dados).toEqual({ valor: 118, unidade: "psi" });
    expect(ops[1].dados).toEqual({ status: "ATENCAO", observacao: "dreno entupido" });
    expect(ops[2]).toMatchObject({ itemId: "filtros", dados: { status: "OK" } });
    expect(ops[4].dados).toMatchObject({ produtoId: null, descricao: "Filtro de ar", quantidade: 2, unidade: "un", equipamentoId: "e2" });
    expect(ops[5].dados.observacao).toBe("Filtro trocado em novembro\nCliente pediu orçamento da sala 3");
    expect(ops[6].dados.situacao).toBe("PARADO");
    expect(ops.every((o) => o.atividadeId === "at1")).toBe(true);
  });

  it("nada confirmado: nada a gravar; o aviso curto", () => {
    expect(operacoesDaConferencia("at1", e, c())).toEqual([]);
    expect(textoGravados(c())).toBe("Nada gravado.");
    expect(textoGravados(c({ tudoNormal: ["a", "b"], pecas: [{ descricao: "x", quantidade: 1, unidade: "un", trecho: "" }], observacao: "y" }))).toBe("Gravado: 2 respostas, 1 material e a observação.");
  });
});

describe("ajustes do #1343", () => {
  it("medição que faltou: o número ali mesmo, com a unidade do item; entra na gravação", async () => {
    const onGravar = vi.fn();
    await render(createElement(ConferirEquipamento, { s: contado({ faltam: [{ itemId: "descarga", texto: "Pressão de descarga", tipoResposta: "MEDICAO", unidade: "psi" }] }), passo: 0, total: 1, onGravar, onPular: vi.fn() }));
    expect(document.body.textContent).not.toMatch(/Responda no checklist/);
    expect(q("[data-unidade-medicao]")!.textContent).toBe("psi");
    const inp = q<HTMLInputElement>("[data-valor-medicao]")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { set.call(inp, "310,5"); inp.dispatchEvent(new Event("input", { bubbles: true })); });
    await tocar("[data-usar-valor]");
    expect(q("[data-usar-valor]")!.textContent).toMatch(/Usado/);
    await tocar("[data-confirmar-contar]");
    expect(onGravar.mock.calls[0][0].itens).toEqual([expect.objectContaining({ itemId: "descarga", valor: 310.5, unidade: "psi" })]);
  });

  it("problema e solução: pergunta a situação final (OK ou Atenção) e leva o que houve na observação", async () => {
    const onGravar = vi.fn();
    await render(createElement(ConferirEquipamento, { s: contado({ perguntas: [
      { chave: "final:dreno", tipo: "situacao_final", itemId: "dreno", trecho: "o dreno tava entupidu, desentupi", texto: "Dreno e bandeja: a fala tem o problema e o que foi feito. Como ficou?" },
    ] }), passo: 0, total: 1, onGravar, onPular: vi.fn() }));
    const chips = qs("[data-pergunta-contar='situacao_final'] [data-chip-contar]");
    expect(chips.map((c) => c.getAttribute("data-chip-contar"))).toEqual(["OK", "ATENCAO"]);
    expect(q("[data-confirmar-contar]")!.textContent).toBe("Nada confirmado");
    await tocar(chips[0]);
    await tocar("[data-confirmar-contar]");
    const c = onGravar.mock.calls[0][0];
    expect(c.itens).toEqual([expect.objectContaining({ itemId: "dreno", status: "OK", observacao: "o dreno tava entupidu, desentupi" })]);
    const ops = operacoesDaConferencia("at1", { equipamento: { id: "e2" }, observacao: null, situacao: null, necessidade: null } as any, c) as any[];
    expect(ops[0].dados).toEqual({ status: "OK", observacao: "o dreno tava entupidu, desentupi" });
  });
});
