// @vitest-environment happy-dom
/** A busca das listas no celular: sem o vão do atalho "/" à direita, e o filtro único embaixo dela, na largura toda. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {}, refresh: () => {} }), usePathname: () => "/lista", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); });
const classes = (s: string) => caixa.querySelector(s)!.className.split(/\s+/);
const busca = (valor: string, extra = {}) => { act(() => root.render(createElement(CampoBusca, { valor, onChange: () => {}, placeholder: "Pesquisar perfis de acesso…", ...extra }))); return classes("[data-busca]"); };

describe("busca no celular", () => {
  it("vazia, o texto usa a largura toda; o espaço do atalho é só do computador", () => {
    expect(busca("")).toEqual(expect.arrayContaining(["pr-2", "md:pr-16", "text-ellipsis"]));
  });
  it("com texto ou buscando, abre lugar para o Limpar", () => {
    expect(busca("sul")).toEqual(expect.arrayContaining(["pr-12", "md:pr-16"]));
    expect(caixa.querySelector("[data-limpar-busca]")).toBeTruthy();
    expect(busca("", { carregando: true })).toContain("pr-12");
  });
  it("o filtro único ocupa a linha de baixo no celular e volta para o lado da busca no computador", () => {
    const filtro = { id: "tipo", label: "Tipo", params: ["tipo"], render: () => createElement("select") } as any;
    act(() => root.render(createElement(CabecalhoLista, { titulo: "Perfis", atualizarSozinha: false, busca: createElement("input"), maisFiltros: createElement(MaisFiltros, { filtros: [filtro], navegar: () => {} }) })));
    expect(classes("[data-filtro-unico]")).toEqual(expect.arrayContaining(["w-full", "sm:w-60"]));
    expect([...caixa.querySelector("[data-busca-lista]")!.parentElement!.classList]).toContain("max-sm:flex-wrap");
  });
});
