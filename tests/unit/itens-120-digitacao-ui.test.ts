// @vitest-environment happy-dom
/**
 * O orçamento de 120 itens: digitar numa linha redesenha só essa linha, e as outras (que ficaram com as funções de
 * antes) continuam gravando na lista de agora, sem desfazer o que já foi digitado.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ItensUnicos } from "@/components/orcamento/itens-unicos";
import type { ItemTabela } from "@/components/orcamento/itens-tabela";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

const linha = (id: string, i: number): ItemTabela => ({ id: `${id}${i}`, catalogoId: null, descricao: `${id} ${i}`, quantidade: 1, valorUnitario: 10, valorTotal: 10 });
let desenhadas: string[] = [], agora: { servicos: ItemTabela[]; produtos: ItemTabela[]; mudarContexto: () => void };

function Tela() {
  const [servicos, setServicos] = useState(() => Array.from({ length: 48 }, (_, i) => linha("s", i)));
  const [produtos, setProdutos] = useState(() => Array.from({ length: 72 }, (_, i) => linha("p", i)));
  const [contexto, setContexto] = useState(1);
  agora = { servicos, produtos, mudarContexto: () => setContexto((n) => n + 1) };
  return createElement(ItensUnicos, {
    titulo: "Itens", servicos, produtos, pecasDerivadas: [], onServicos: setServicos, onProdutos: setProdutos,
    catalogoServicos: CATALOGO, catalogoProdutos: CATALOGO, cadastros: [], dependenciasDaLinha: [contexto],
    extraServico: (it) => { desenhadas.push(it.id); return `contexto ${contexto}`; }, infoProduto: (it) => { desenhadas.push(it.id); return null; },
  });
}
const CATALOGO: never[] = [];
const linhas = () => [...caixa.querySelectorAll("[data-item-linha]")];
const campo = (i: number, sel: string) => linhas()[i].querySelector(sel) as HTMLInputElement;
async function digitar(el: HTMLInputElement, v: string) {
  desenhadas = [];
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function abrir() {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(Tela)); });
}

describe("orçamento de 120 itens", () => {
  it("a tecla redesenha só a linha digitada", async () => {
    await abrir();
    expect(linhas()).toHaveLength(120);
    await digitar(campo(60, "[data-campo=quantidade]"), "2"); // a primeira mudança marca o tipo de cada linha
    await digitar(campo(60, "[data-campo=quantidade]"), "3");
    expect(desenhadas).toEqual(["p12"]);
    await digitar(campo(5, "[aria-label='Descrição do item']"), "Instalação");
    expect(desenhadas).toEqual(["s5"]);
  });

  it("linhas diferentes em sequência: nada do que foi digitado se perde, nem ao excluir por uma linha não redesenhada", async () => {
    await abrir();
    await digitar(campo(60, "[data-campo=quantidade]"), "2");
    await digitar(campo(70, "[data-campo=unitario]"), "25");
    await digitar(campo(3, "[aria-label='Descrição do item']"), "Dreno");
    await act(async () => { (linhas()[100].querySelector("button[aria-label^='Excluir']") as HTMLButtonElement).click(); });
    expect(agora.produtos[12]).toMatchObject({ quantidade: 2, valorTotal: 20 });
    expect(agora.produtos[22]).toMatchObject({ valorUnitario: 25, valorTotal: 25 });
    expect(agora.servicos[3].descricao).toBe("Dreno");
    expect([agora.servicos.length, agora.produtos.length, agora.produtos.some((p) => p.id === "p52")]).toEqual([48, 71, false]);
    expect(caixa.querySelector("[data-subtotal-grupo]")!.textContent).toContain("1.215,00");
  });

  it("o que a linha usa de fora (custo, cliente, estoque) muda: todas redesenham", async () => {
    await abrir();
    desenhadas = [];
    await act(async () => agora.mudarContexto());
    expect(new Set(desenhadas).size).toBe(120);
    expect(caixa.textContent).toContain("contexto 2");
  });
});
