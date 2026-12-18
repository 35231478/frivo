// @vitest-environment happy-dom
/**
 * A17 (segunda rodada, item 1): as telas do escritório com a API simulada.
 *  - Cadastro do serviço › Material do campo: linha fechada (produto, Por OS / Por equipamento, quantidade), editar e
 *    excluir em cada linha; aberta, a prévia da conta; Por OS esconde a faixa de capacidade e manda `por: "OS"`;
 *  (a fila "Conferir materiais" saiu em 18/12, OP M2: a conferência é feita dentro da OS)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null; let caixa: HTMLDivElement;
beforeEach(async () => {
  (Element.prototype as any).scrollIntoView = function () {};
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string, base: ParentNode = document.body) => base.querySelector(sel) as T | null;
const $$ = (sel: string, base: ParentNode = document.body) => [...base.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
const montar = async (el: ReturnType<typeof createElement>) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
};

describe("Cadastro do serviço › Material do campo", () => {
  const produtos = [
    { id: "pBac", codigo: 1, nome: "Bactericida", unidade: "L", ativo: true },
    { id: "pFita", codigo: 2, nome: "Fita PVC", unidade: "un", ativo: true },
  ];
  async function abrirSecao(linhas: unknown[]) {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(String(url).startsWith("/api/cadastros/servicos/s1") ? { materiaisEquipamento: linhas } : produtos)));
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const campo = CADASTROS.servicos.campos.find((c) => c.key === "materiaisEquipamento")!;
    const mudar = vi.fn();
    const { SecaoMaterialEquipamento } = await import("@/components/servicos/secao-material-equipamento");
    await montar(createElement(SecaoMaterialEquipamento, { campos: [campo], valores: {}, mudar, bloqueado: () => false, item: { id: "s1" } as any }));
    await esperarAte(() => $$("[data-linha-material-equipamento]").length === linhas.length && texto().includes("Bactericida"), "as linhas");
    return mudar;
  }
  const ultimoCorpo = (mudar: ReturnType<typeof vi.fn>) => JSON.parse(mudar.mock.calls.at(-1)![1]);

  it("fechada: produto, Por OS / Por equipamento, quantidade e faixa (só quando há); editar e excluir em cada linha", async () => {
    await abrirSecao([
      { produtoId: "pBac", quantidade: "0.5", por: "EQUIPAMENTO", capacidadeMinBtuh: 18000, capacidadeMaxBtuh: 30000 },
      { produtoId: "pFita", quantidade: "2", por: "OS", capacidadeMinBtuh: null, capacidadeMaxBtuh: null },
    ]);
    const [bac, fita] = $$("[data-linha-material-equipamento]");
    expect(texto($("[data-rotulo-por]", bac))).toBe("Por equipamento");
    expect(texto($("[data-rotulo-por]", fita))).toBe("Por OS");
    expect(texto(bac)).toMatch(/0,5 L/);
    expect(texto(bac)).toMatch(/18\.000/);
    expect(texto(fita)).toMatch(/2 un/);
    expect(texto(fita)).not.toMatch(/BTU/);
    for (const l of [bac, fita]) {
      expect($("[data-acao=editar-material-equipamento]", l)).toBeTruthy();
      expect($("[data-acao=excluir-material-equipamento]", l)).toBeTruthy();
    }
  });

  it("editar mostra a prévia da conta; Por OS esconde a faixa e grava por OS; excluir tira a linha", async () => {
    const mudar = await abrirSecao([{ produtoId: "pBac", quantidade: "0.5", por: "EQUIPAMENTO", capacidadeMinBtuh: 18000, capacidadeMaxBtuh: 30000 }]);
    await clicar($("[data-acao=editar-material-equipamento]"));
    expect(texto($("[data-previa-material]"))).toBe("Para 10 equipamentos de 30.000 BTU/h: 5 L");
    expect($("[data-capacidade-min]")).toBeTruthy();
    await clicar($("[data-por-opcao=OS]"));
    expect($("[data-capacidade-min]")).toBeNull();
    expect($("[data-capacidade-max]")).toBeNull();
    expect(texto($("[data-previa-material]"))).toBe("Por OS: 0,5 L, com qualquer número de equipamentos");
    expect(ultimoCorpo(mudar)).toEqual([{ produtoId: "pBac", quantidade: expect.stringMatching(/^0[.,]5$/), por: "OS", capacidadeMin: null, capacidadeMax: null }]);
    await digitar($<HTMLInputElement>("[data-quantidade-material-equipamento]"), "0");
    expect($("[data-previa-material]")).toBeNull();
    expect($("[data-erro-material]")).toBeTruthy();
    await clicar($("[data-acao=excluir-material-equipamento]"));
    expect($$("[data-linha-material-equipamento]")).toHaveLength(0);
    expect(ultimoCorpo(mudar)).toEqual([]);
  });
});
