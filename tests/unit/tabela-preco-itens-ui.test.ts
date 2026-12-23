// @vitest-environment happy-dom
/**
 * Itens da tabela de preços (linhas 565 a 567), num DOM de verdade:
 *  - o item fora da tabela mostra o preço da regra (com o arredondamento); o adicionado, o preço próprio;
 *  - a margem é sobre a venda, só para quem vê custo; sem custo cadastrado, traço;
 *  - sem `onMudar` (tela de detalhes), abre nos adicionados e não tem campo nem botão de mudar.
 */
import { afterEach, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { itemDoCatalogo, itensParaEdicao, ItensTabelaPreco, type CatalogoItem, type ItemEdit } from "@/components/cadastros/editores/itens-tabela-preco";
import type { RegraTabela } from "@/lib/precos/tabela-vigente";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root; let caixa: HTMLDivElement;
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

const CATALOGO: CatalogoItem[] = [
  { id: "p1", nome: "Filtro secador", codigo: "FS-1", valorPadrao: 41.3, kind: "PRODUTO", custo: 30 },
  { id: "p2", nome: "Capacitor", codigo: 8, valorPadrao: 50, kind: "PRODUTO", custo: null },
  { id: "s1", nome: "Limpeza", codigo: null, valorPadrao: 100, kind: "SERVICO", custo: 40 },
];
const REGRA: RegraTabela = { percentual: 10, aplicaEm: "PRODUTOS", arredondar: "NOVENTA" };
const montar = (props: Partial<Parameters<typeof ItensTabelaPreco>[0]>, iniciais: ItemEdit[] = []) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  const Tela = () => {
    const [itens, setItens] = useState(iniciais);
    return createElement(ItensTabelaPreco, { catalogo: CATALOGO, itens, onMudar: setItens, regra: REGRA, veCusto: true, ...props });
  };
  act(() => raiz.render(createElement(Tela)));
};
const linha = (id: string) => caixa.querySelector(`[data-item-tabela="${id}"]`)!;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = (sel: string) => act(() => { (caixa.querySelector(sel) as HTMLElement).click(); });

it("fora da tabela vale a regra; adicionado vale o preço próprio; a margem acompanha", () => {
  montar({});
  // 41,30 + 10% = 45,43 → 45,90; margem (45,90 − 30) ÷ 45,90
  expect(txt(linha("p1").querySelector("[data-valor-final]"))).toBe("R$ 45,90");
  expect(txt(linha("p1").querySelector("[data-margem-item]"))).toContain("34,6%");
  expect(txt(linha("p2").querySelector("[data-margem-item]"))).toContain("—");
  expect(txt(linha("s1").querySelector("[data-valor-final]"))).toBe("R$ 100,00"); // a regra é só de produtos
  clicar('[data-adicionar-item="s1"]');
  const campo = linha("s1").querySelector<HTMLInputElement>("[data-preco-item]")!;
  expect(campo.value).toBe("100,00");
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "80,00"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
  expect(txt(linha("s1").querySelector("[data-margem-item]"))).toContain("50,0%");
  clicar("[data-remover-todos]");
  expect(caixa.querySelectorAll("[data-adicionado]")).toHaveLength(0);
});

it("sem permissão de custo não há coluna Margem", () => {
  montar({ veCusto: false });
  expect(caixa.querySelector("[data-margem-item]")).toBeNull();
  expect([...caixa.querySelectorAll("th")].map(txt)).not.toContain("Margem");
});

it("detalhes: só leitura, nos itens adicionados, com o item inativo do catálogo", () => {
  const inativo = itensParaEdicao([{ id: "li9", servicoId: "s9", tipoPreco: "DESCONTO_PERCENTUAL", descontoPercent: "10", servico: { nome: "Serviço antigo", valorPadrao: "200", ativo: false } }]);
  montar({ onMudar: undefined }, [...inativo, itemDoCatalogo(CATALOGO[1])]);
  expect([...caixa.querySelectorAll("[data-item-tabela]")].map((l) => l.getAttribute("data-item-tabela"))).toEqual(["s9", "p2"]);
  expect(txt(linha("s9").querySelector("[data-valor-final]"))).toBe("R$ 180,00");
  expect(txt(linha("s9"))).toContain("inativo");
  expect(caixa.querySelector("[data-preco-item], [data-adicionar-todos], [data-remover-item]")).toBeNull();
});
