// @vitest-environment happy-dom
/**
 * O Formatar da edição e o Editar na própria tela (diferenças do Conta Azul, linhas 180 e 181), num DOM de verdade: o
 * formato vai para o endereço; todo relatório do catálogo tem o Editar, com Salvar, Excluir e Fechar edição.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { catalogoRelatorios } from "@/lib/financeiro/relatorios";
import { modeloPorId } from "@/lib/relatorios/modelos";
import { camposDaFonte } from "@/lib/relatorios/fontes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const busca = vi.hoisted(() => ({ atual: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/dre", useSearchParams: () => new URLSearchParams(busca.atual) }));

let caixa: HTMLDivElement; let root: Root; let pedidos: [string, any][];
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const render = (el: any) => act(async () => { root.render(el); });
const clicar = (el: Element | null) => act(async () => { (el as HTMLElement).click(); });
const escolher = (sel: string, v: string) => act(async () => { const s = $<HTMLSelectElement>(sel)!; s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); });
const ultimo = () => Object.fromEntries(new URLSearchParams(String(nav.replace.mock.calls.at(-1)![0]).split("?")[1]));
const responder = (podeAlterar: boolean) => vi.stubGlobal("fetch", vi.fn(async (u: any, o: any) => {
  pedidos.push([String(u), o]);
  return new Response(JSON.stringify(String(u).endsWith("/p1") && !o ? { personalizado: { id: "p1", nome: "DRE da obra", periodoAtual: false, podeAlterar } } : {}), { status: 200 });
}));

beforeEach(() => {
  pedidos = []; busca.atual = ""; nav.replace.mockClear(); nav.push.mockClear(); responder(true);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("o Formatar", () => {
  it("escolhe as casas, o R$ e o destaque da coluna; o endereço leva a escolha", async () => {
    const m = modeloPorId("livre-vendas")!, campos = camposDaFonte("vendas", true);
    const { EditorRelatorio } = await import("@/components/relatorios/editor-relatorio");
    const abrir = (formato?: any) => render(createElement(EditorRelatorio, { campos, receita: { ...m.receita, linhas: ["vendedor"], colunas: ["liquido", "percentual"], formato }, padrao: m.receita, personalizado: null, nome: m.nome }));
    busca.atual = "modelo=livre-vendas&editar=1";
    await abrir();
    expect($("[data-formatar-colunas]")).toBeNull();
    await clicar($("[data-formatar]"));
    expect($$("[data-formatar-coluna]").map((l) => l.getAttribute("data-formatar-coluna"))).toEqual(["liquido", "percentual"]);
    await escolher('[data-formatar-coluna="liquido"] [data-casas]', "0");
    expect(ultimo().fmt).toBe("liquido~c0");
    await clicar($('[data-formatar-coluna="liquido"] [data-com-moeda]'));
    expect(ultimo().fmt).toBe("liquido~m");
    await escolher('[data-formatar-coluna="liquido"] [data-destaque-op]', "menor");
    expect(ultimo().fmt).toBe("liquido~menor0-vermelho");
    await abrir({ liquido: { destaque: { op: "maior", valor: 1500.5, cor: "verde" } } });
    expect($<HTMLInputElement>("[data-destaque-valor]")!.value).toBe("1.500,5");
    await escolher("[data-destaque-cor]", "amarelo");
    expect(ultimo().fmt).toBe("liquido~maior1500.5-amarelo");
    await escolher('[data-formatar-coluna="liquido"] [data-destaque-op]', "");
    expect(ultimo().fmt).toBeUndefined();
  });
});

describe("o Editar na própria tela", () => {
  const abrir = async (id: string) => {
    const { TituloComEstrela } = await import("@/components/financeiro/estrela-relatorio");
    await render(createElement(TituloComEstrela, { key: id, id, nome: "Relatório", children: createElement("h1", {}, "Relatório") }));
  };

  it("todo relatório do catálogo tem o Editar: abre os campos ou a barra na própria tela", async () => {
    const ids = catalogoRelatorios(2026).flatMap((g) => g.relatorios.map((r) => r.id));
    expect(ids).toEqual(expect.arrayContaining(["dre", "visao-de-caixa", "fluxo-diario", "fluxo-mensal", "inadimplentes"]));
    const naTela: string[] = [];
    for (const id of ids) {
      await abrir(id);
      expect($$("[data-editar-relatorio]").length, id).toBe(1);
      if ($("[data-editar-relatorio]")!.tagName === "A") continue;
      naTela.push(id);
      await clicar($("[data-editar-relatorio]"));
      expect($$("[data-barra-edicao] button").map((b) => b.textContent!.trim()), id).toEqual(["Fechar edição", "Salvar"]);
    }
    expect(naTela).toContain("dre");
  });

  it("a barra continua aberta quando o filtro muda o endereço; Fechar edição volta ao título", async () => {
    busca.atual = "editar=1";
    await abrir("dre");
    expect($("[data-barra-edicao]")).toBeTruthy();
    busca.atual = "centro=c1";
    await abrir("dre");
    expect($("[data-barra-edicao]")).toBeTruthy();
    await clicar($("[data-fechar-edicao]"));
    expect([$("[data-barra-edicao]"), !!$("[data-editar-relatorio]")]).toEqual([null, true]);
  });

  it("no personalizado, a tela mostra o nome; Salvar grava nele com os filtros de agora, e Excluir aparece", async () => {
    window.history.replaceState(null, "", "/financeiro/relatorios/dre?centro=c2&mes=2026-03&personalizado=p1");
    busca.atual = "centro=c1&personalizado=p1";
    await abrir("dre");
    expect($("[data-personalizado-aberto]")!.textContent).toBe("Personalizado: DRE da obra");
    await clicar($("[data-editar-relatorio]"));
    expect($("[data-excluir-aberto]")).toBeTruthy();
    await clicar($("[data-salvar-aberto]"));
    const [u, o] = pedidos.at(-1)!;
    expect([u, o.method, JSON.parse(o.body)]).toEqual(["/api/financeiro/relatorios/personalizados/p1", "PATCH", { url: "/financeiro/relatorios/dre?centro=c2&mes=2026-03", periodoAtual: false }]);
    expect($("[data-barra-edicao]")).toBeNull();
  });

  it("o personalizado de outra pessoa: sem Excluir, e Salvar cria um", async () => {
    responder(false);
    busca.atual = "editar=1&personalizado=p1";
    await abrir("dre");
    expect([$("[data-excluir-aberto]"), $("[data-salvar-aberto]")]).toEqual([null, null]);
    expect($("[data-barra-edicao] [data-abrir-salvar-personalizado]")!.textContent!.trim()).toBe("Salvar");
  });
});
