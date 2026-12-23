// @vitest-environment happy-dom
/** O toque no menu mostra o esqueleto da tela que vem, sem o `loading.tsx` que atrasava a abertura (23/12, docs/varredura/velocidade.md) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LarguraConteudo } from "@/components/layout/largura-conteudo";
import { chegou, navegarPara } from "@/lib/ui/navegando";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ usePathname: () => "/clientes", useSelectedLayoutSegments: () => ["clientes"], useRouter: () => ({}) }));
vi.mock("@/components/ui/memoria-da-origem", () => ({ MemoriaDaOrigem: () => null }));

let root: Root; let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); act(() => { root.render(createElement(LarguraConteudo, null, createElement("p", { id: "tela" }, "Clientes"))); }); });
afterEach(() => { act(() => { navegarPara(null); root.unmount(); }); caixa.remove(); });
const esqueleto = () => caixa.querySelector("[data-esqueleto-menu]");
const escondida = () => (caixa.querySelector("[data-largura-conteudo]")!.getAttribute("class") ?? "").includes("!hidden");

describe("esqueleto do menu", () => {
  it.each(["/financeiro/contas-pagar", "/ordens", "/contratos?status=ATIVO"])("indo para %s, aparece na hora e some ao chegar", (href) => {
    act(() => navegarPara(href)); expect(esqueleto()).not.toBeNull(); expect(escondida()).toBe(true);
    expect(caixa.querySelector("#tela")).not.toBeNull(); // a tela de baixo continua montada
    act(() => chegou(href)); expect(esqueleto()).toBeNull(); expect(escondida()).toBe(false);
  });
  it.each(["/orcamentos", "/clientes?perfil=fornecedores"])("indo para %s, a tela atual fica como sempre ficou", (href) => {
    act(() => navegarPara(href)); expect(esqueleto()).toBeNull(); expect(escondida()).toBe(false);
  });
  it("tocando em outro item no meio do caminho, vale o último", () => {
    act(() => { navegarPara("/ordens"); navegarPara("/contratos"); chegou("/ordens"); });
    expect(esqueleto()).not.toBeNull();
  });
});
