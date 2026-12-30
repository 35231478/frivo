// @vitest-environment happy-dom
/**
 * Contrato com um item por local: o local que sai deixa o item cobrando e o que entra fica sem cobrança. As regras que
 * acham os dois casos e o aviso embaixo dos locais, com um clique para acertar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ItensDosLocais } from "@/components/contratos/itens-do-local";
import { itemNomeiaOLocal, itensDeLocalFora, locaisSemItem } from "@/lib/contratos/itens-do-local";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const LOCAIS = [{ id: "c", nome: "Loja Centro" }, { id: "s", nome: "Loja Sul" }, { id: "s2", nome: "Loja Sul 2" }, { id: "m", nome: "Matriz" }];
const item = (id: string, descricao: string, valorUnitario = 900, quantidade = 1) => ({ id, descricao, valorUnitario, quantidade });
const PADRAO = [item("1", "Manutenção preventiva · Loja Centro"), item("2", "Manutenção preventiva · Loja Sul")];

describe("o item que nomeia o local", () => {
  it("entre separadores ou, com nome composto, em qualquer ponto; sem acento nem caixa", () => {
    expect(itemNomeiaOLocal("Manutenção · Matriz", "matriz")).toBe(true);
    expect(itemNomeiaOLocal("Manutenção (Matriz)", "Matriz")).toBe(true);
    expect(itemNomeiaOLocal("Manutenção - Loja Universitário", "LOJA UNIVERSITARIO")).toBe(true);
    expect(itemNomeiaOLocal("Manutenção da Loja Centro e da casa de máquinas", "Loja Centro")).toBe(true);
    // uma palavra só, no meio da frase, pode ser outra coisa
    expect(itemNomeiaOLocal("Manutenção da matriz de comando", "Matriz")).toBe(false);
    expect(itemNomeiaOLocal("Matriz · Loja Centro", "Matriz")).toBe(false);
    expect(itemNomeiaOLocal("Manutenção Loja Centroeste", "Loja Centro")).toBe(false);
  });

  it("local que saiu: o item dele continua cobrando; o de nome mais longo ganha; contrato sem local cobre todos", () => {
    expect(itensDeLocalFora(PADRAO, LOCAIS, ["c"]).map((x) => [x.item.id, x.local.id])).toEqual([["2", "s"]]);
    expect(itensDeLocalFora([item("9", "Manutenção · Loja Sul 2")], LOCAIS, ["s"]).map((x) => x.local.id)).toEqual(["s2"]);
    expect(itensDeLocalFora(PADRAO, LOCAIS, ["c", "s"])).toEqual([]);
    expect(itensDeLocalFora(PADRAO, LOCAIS, [])).toEqual([]);
    expect(itensDeLocalFora([item("1", "Manutenção mensal")], LOCAIS, ["c"])).toEqual([]);
  });

  it("local que entrou: copia o item dos vizinhos; com valores diferentes, sem valor; sem o padrão, nada", () => {
    expect(locaisSemItem(PADRAO, LOCAIS, ["c", "s", "s2"])).toEqual([{ local: LOCAIS[2], descricao: "Manutenção preventiva · Loja Sul 2", quantidade: 1, valor: 900, modeloId: "1" }]);
    expect(locaisSemItem([PADRAO[0], { ...PADRAO[1], valorUnitario: 700 }], LOCAIS, ["c", "s", "m"])[0].valor).toBeNull();
    expect(locaisSemItem([PADRAO[0]], LOCAIS, ["c", "s"])).toEqual([]); // um item só não é padrão
    expect(locaisSemItem([PADRAO[0], item("2", "Limpeza · Loja Sul")], LOCAIS, ["c", "s", "m"])).toEqual([]);
    expect(locaisSemItem([item("1", "Manutenção mensal", 3000)], LOCAIS, ["c", "s", "m"])).toEqual([]);
  });
});

describe("o aviso embaixo dos locais", () => {
  let root: Root | undefined;
  afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
  const montar = (itens: any[], noContrato: string[]) => {
    const onChange = vi.fn(); const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    act(() => root!.render(createElement(ItensDosLocais, { itens, locais: LOCAIS, noContrato, onChange })));
    return onChange;
  };
  const texto = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

  it("saiu: diz o item e o valor; o clique tira só ele", () => {
    const onChange = montar(PADRAO, ["c"]);
    expect(texto()).toContain("O item Manutenção preventiva · Loja Sul (R$ 900,00) continua na cobrança.");
    act(() => document.querySelector<HTMLElement>("[data-excluir-itens-do-local]")!.click());
    expect(onChange.mock.calls[0][0].map((i: any) => i.id)).toEqual(["1"]);
  });

  it("entrou: o clique acrescenta o item com o serviço, a descrição e o valor dos outros", () => {
    const onChange = montar(PADRAO.map((i) => ({ ...i, catalogoId: "sv1" })), ["c", "s", "m"]);
    expect(texto()).toContain("Matriz não tem item: entra sem cobrança.");
    act(() => document.querySelector<HTMLElement>("[data-adicionar-itens-do-local]")!.click());
    expect(onChange.mock.calls[0][0][2]).toMatchObject({ catalogoId: "sv1", descricao: "Manutenção preventiva · Matriz", quantidade: 1, valorUnitario: 900 });
  });

  it("tudo certo: nada aparece", () => {
    montar(PADRAO, ["c", "s"]);
    expect(document.querySelector("[data-itens-dos-locais]")).toBeNull();
  });
});
