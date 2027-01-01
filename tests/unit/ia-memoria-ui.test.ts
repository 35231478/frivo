// @vitest-environment happy-dom
/** Configurações › Memória da empresa: a lista mostra quem confirmou, quando e onde é usada; Editar, Usar e Excluir chamam a API */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }), usePathname: () => "/configuracoes/memoria-da-empresa", useSearchParams: () => new URLSearchParams() }));
import { MemoriaLista, type MemoriaListaProps } from "@/components/ia/memoria-lista";
import { Avisos } from "@/components/ui/avisos";
import type { LinhaMemoria } from "@/lib/ia/memoria-server";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const linha = (x: Partial<LinhaMemoria>): LinhaMemoria => ({
  id: "m1", tipo: "vencimento", rotulo: "Vencimento", quando: "Santa Clara", dito: null, usa: "Todo dia 10", valor: "dia:10", onde: "Fechar a OS, fatura", situacao: "ATIVA", parada: false,
  por: "Ana", em: "2026-12-22T16:00:00.000Z", usos: 4, ultimoUso: { em: "2026-12-28T16:00:00.000Z", rotulo: "OS-204", href: "/ordens/os4" }, ...x,
});
const base: MemoriaListaProps = { linhas: [], contagem: { ativas: 0, recusadas: 0, todas: 0 }, aba: "ativas", q: "", total: 0, pagina: 1, porPagina: 25, nenhuma: false, semTabela: false, pessoas: ["Ana"], equipes: [] };
let caixa: HTMLDivElement, root: Root, pedidos: [string, string, unknown][], resposta: { status: number; corpo: unknown };
beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); pedidos = []; resposta = { status: 200, corpo: { id: "m1" } }; refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    if (!url.startsWith("/api/ia/memoria")) return new Response("[]", { status: 200 });
    pedidos.push([init.method!, url, init.body ? JSON.parse(String(init.body)) : null]);
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
  }));
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (e: HTMLElement | null) => { expect(e).not.toBeNull(); await act(async () => { e!.click(); }); await esperar(); };
const mostrar = async (p: Partial<MemoriaListaProps>) => { await act(async () => { root.render(createElement("div", null, createElement(MemoriaLista, { ...base, ...p }), createElement(Avisos))); }); await esperar(); };
const menu = async (item: string) => { await clicar($("[data-tabela-memoria] [data-acoes-memoria]")); await clicar($(`[data-item=${item}]`)); };

describe("Memória da empresa, a tela", () => {
  it("cada regra diz para quem vale, o que usa, onde, quem confirmou, quando e o último uso com link", async () => {
    await mostrar({ linhas: [linha({})], contagem: { ativas: 1, recusadas: 2, todas: 3 }, total: 1 });
    const l = txt($("[data-regra=m1]"));
    for (const x of ["Santa Clara", "Todo dia 10", "Vencimento", "Fechar a OS, fatura", "Ana", "22/12/2026", "OS-204", "Ativa"]) expect(l).toContain(x);
    expect($("[data-regra=m1] a")!.getAttribute("href")).toBe("/ordens/os4");
    expect([...document.querySelectorAll("[data-aba]")].map(txt)).toEqual(["Ativas1", "Recusadas2", "Todas3"]);
    expect($("[data-item=usar]")).toBeNull();
  });
  it("Editar valida o dia antes de salvar, e o erro do servidor fica na gaveta", async () => {
    await mostrar({ linhas: [linha({})], total: 1 });
    await menu("editar");
    const n = $<HTMLInputElement>("[data-n-vencimento]")!;
    const escrever = async (v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n), "value")!.set!.call(n, v); n.dispatchEvent(new Event("input", { bubbles: true })); }); await esperar(); };
    await escrever("31"); await clicar($("[data-salvar-memoria]"));
    expect(txt($("[role=alert]"))).toBe("Informe um dia de 2 a 28.");
    expect(pedidos).toEqual([]);
    resposta = { status: 409, corpo: { erro: "Já existe regra ativa." } };
    await escrever("15"); await clicar($("[data-salvar-memoria]"));
    expect(txt($("[role=alert]"))).toBe("Já existe regra ativa.");
    resposta = { status: 200, corpo: { id: "m1" } };
    await clicar($("[data-salvar-memoria]"));
    expect(pedidos.at(-1)).toEqual(["PUT", "/api/ia/memoria/m1", { valor: "dia:15" }]);
    expect($("[data-editar-memoria]")).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });
  it("Excluir pergunta antes; cancelar não exclui", async () => {
    await mostrar({ linhas: [linha({})], total: 1 });
    await menu("excluir");
    expect(txt(document.body)).toContain("Excluir regra?");
    const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
    await clicar(botao("Cancelar"));
    expect(pedidos).toEqual([]);
    await menu("excluir"); await clicar(botao("Excluir"));
    expect(pedidos).toEqual([["DELETE", "/api/ia/memoria/m1", null]]);
  });
  it("a recusada tem Usar; a parada avisa", async () => {
    await mostrar({ aba: "recusadas", linhas: [linha({ situacao: "RECUSADA" })], total: 1 });
    await menu("usar");
    expect(pedidos).toEqual([["PUT", "/api/ia/memoria/m1", { usar: true }]]);
    await mostrar({ linhas: [linha({ parada: true })], total: 1 });
    expect(txt($("[data-situacao-memoria]"))).toBe("Não usada");
  });
  it("sem regra nenhuma, a tela diz como nasce a primeira; sem o SQL, avisa", async () => {
    await mostrar({ nenhuma: true });
    expect(txt(caixa)).toContain("Nenhuma regra aprendida.");
    await mostrar({ nenhuma: true, semTabela: true });
    expect($("[data-memoria-sem-tabela]")).not.toBeNull();
  });
});
