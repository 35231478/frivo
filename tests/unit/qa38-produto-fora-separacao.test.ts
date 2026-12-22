// @vitest-environment happy-dom
/**
 * QA-38: o produto avulso da OS entra na separação pelo próprio material. O item antigo, ainda sem material, fica de
 * fora: a tela de separação e a aba Materiais da OS listam esses produtos, dizem como incluir e levam à aba Produtos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { avisoProdutosFora, produtosForaDaSeparacao, resumoSeparacao } from "@/lib/estoque/separacao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/estoque/separacao/os1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });
async function montar(el: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

const ITENS = [
  { id: "iVal", tipo: "PRODUTO", produtoId: "p1", descricao: "VALVULA DE SERVICO 1/4 FLANGE", quantidade: "4", produto: { controlaEstoque: true, unidade: "un" } },
  { id: "iServ", tipo: "SERVICO", servicoId: "s1", produtoId: null, descricao: "Instalação split", quantidade: 1 },
  { id: "iPeca", tipo: "PRODUTO", produtoId: "p2", materialId: "m1", descricao: "Peça derivada de material", quantidade: 1, produto: { controlaEstoque: true } },
  { id: "iCampo", tipo: "PRODUTO", produtoId: "p3", materialCampoId: "c1", descricao: "Material de campo cobrado", quantidade: 1, produto: { controlaEstoque: true } },
  { id: "iSemEstoque", tipo: "PRODUTO", produtoId: "p4", descricao: "Produto sem controle de estoque", quantidade: 2, produto: { controlaEstoque: false } },
  { id: "iLivre", tipo: "PRODUTO", produtoId: null, descricao: "Linha livre", quantidade: 1 },
  { id: "iComMaterial", tipo: "PRODUTO", produtoId: "p6", descricao: "Já na separação", quantidade: 1, produto: { controlaEstoque: true }, materiais: [{ id: "m9" }] },
  { id: "iZero", tipo: "PRODUTO", produtoId: "p5", descricao: "Quantidade zero", quantidade: 0, produto: { controlaEstoque: true } },
];

describe("QA-38 produto do catálogo fora da separação", () => {
  it("só o produto avulso que controla estoque e ainda não tem material fica de fora", () => {
    expect(produtosForaDaSeparacao(ITENS)).toEqual([{ id: "iVal", descricao: "VALVULA DE SERVICO 1/4 FLANGE", quantidade: 4, unidade: "un" }]);
    expect(produtosForaDaSeparacao([])).toEqual([]);
  });

  it("o aviso diz por que e onde lançar, no singular e no plural", () => {
    expect(avisoProdutosFora(1)).toBe("Este produto está fora da separação e não sai do estoque. Para incluir, excluir o item e adicionar de novo na aba Produtos da OS.");
    expect(avisoProdutosFora(2)).toMatch(/^Estes 2 produtos estão fora da separação e não saem do estoque\. /); // VO-16
  });

  it("a tela de separação lista o produto e explica, além de 'nada a separar'", async () => {
    const { SeparacaoOs } = await import("@/components/estoque/separacao-os");
    const os = { id: "os1", numero: "OS-1275", chamadoNumero: null, status: "ABERTA", descricao: "Troca de válvula", previsaoConclusao: null, cliente: "Hospital", unidade: null };
    await montar(createElement(SeparacaoOs, { inicial: { os, materiais: [], resumo: resumoSeparacao([]), produtosFora: produtosForaDaSeparacao(ITENS) } as any }));
    expect($("[data-produtos-fora-separacao]")!.getAttribute("data-produtos-fora-separacao")).toBe("1");
    expect(txt($("[data-produto-fora]"))).toBe("VALVULA DE SERVICO 1/4 FLANGE · 4 un");
    expect(txt($("[data-produtos-fora-separacao]"))).toContain(avisoProdutosFora(1));
    expect($("[data-lista-vazia]")).toBeTruthy();
    // Montada sem permissão de ver a OS (o almoxarife): sem link para a aba Comercial
    expect($('[data-acao="ir-comercial"]')).toBeNull();
  });

  it("sem produto fora, nada muda na tela de separação", async () => {
    const { SeparacaoOs } = await import("@/components/estoque/separacao-os");
    const os = { id: "os1", numero: "OS-1275", chamadoNumero: null, status: "ABERTA", descricao: "x", previsaoConclusao: null, cliente: "Hospital", unidade: null };
    await montar(createElement(SeparacaoOs, { inicial: { os, materiais: [], resumo: resumoSeparacao([]), produtosFora: [] } as any }));
    expect($("[data-produtos-fora-separacao]")).toBeNull();
  });

  it("a aba Materiais da OS mostra o aviso com o atalho para a aba Comercial; sem Estoque, não mostra", async () => {
    const { OsSeparacao } = await import("@/components/os/os-separacao");
    const irComercial = vi.fn();
    const props = { osId: "os1", materiais: [], resumo: resumoSeparacao([]), podeSeparar: true, produtosFora: produtosForaDaSeparacao(ITENS), onIrComercial: irComercial };
    await montar(createElement(OsSeparacao, props));
    expect(txt($("[data-produto-fora]"))).toBe("VALVULA DE SERVICO 1/4 FLANGE · 4 un");
    await act(async () => { $('[data-acao="ir-comercial"]')!.click(); });
    expect(irComercial).toHaveBeenCalledTimes(1);
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(OsSeparacao, { ...props, temEstoque: false }));
    expect($("[data-produtos-fora-separacao]")).toBeNull();
  });
});
