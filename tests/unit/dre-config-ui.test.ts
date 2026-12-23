// @vitest-environment happy-dom
/**
 * A tela Configurar DRE (linhas 138 e 139) num DOM de verdade: as linhas de um lado e as categorias do outro; criar,
 * renomear, mover e excluir linha, total e grupo; mover as categorias marcadas; restaurar o padrão; o Salvar manda a
 * configuração e o erro da rota aparece sem sair da tela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configPadrao } from "@/lib/financeiro/dre-config";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/dre/configurar", useSearchParams: () => new URLSearchParams() }));

const PLANO: CategoriaFinanceiraOpcao[] = [
  { id: "g301", nome: "Receitas de serviços", cor: "#000", ativo: true, tipo: "RECEITA", grupo: true, codigo: "3.01" },
  { id: "g402", nome: "Custos dos serviços", cor: "#000", ativo: true, tipo: "DESPESA", grupo: true, codigo: "4.02" },
  { id: "serv", nome: "Manutenção", cor: "#000", ativo: true, tipo: "RECEITA", grupoId: "g301" },
  { id: "mat", nome: "Materiais aplicados", cor: "#000", ativo: true, tipo: "DESPESA", grupoId: "g402" },
  { id: "frete", nome: "Frete", cor: "#000", ativo: false, tipo: "DESPESA", grupoId: "g402" },
  { id: "juros", nome: "Juros do cartão", cor: "#000", ativo: true, tipo: "DESPESA" },
];

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => { nav.push.mockClear(); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const mudar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};
const itens = () => $$("[data-item-dre]").map((e) => txt(e.querySelector("div > span.flex-1")));
const lugar = (nome: string) => txt($(`[data-categoria-config="${nome}"] [data-lugar-categoria]`));
const menu = async (item: string, id: string) => {
  await clicar($(`${item} button[aria-haspopup="menu"]`));
  await clicar($('[role="menuitem"][data-item="' + id + '"]'));
};
const nomear = async (nome: string) => {
  await mudar($("[data-nome-linha]"), nome);
  await act(async () => { $("[data-form-nome]")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
};

async function montar() {
  const { ConfigurarDre } = await import("@/components/financeiro/configurar-dre");
  const { TelaCheia } = await import("@/components/ui/tela-cheia");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(TelaCheia, { titulo: "Configurar DRE", lista: "/financeiro/relatorios/dre", children: createElement(ConfigurarDre, { base: "competencia", config: configPadrao(), plano: PLANO }) }));
  });
}

describe("Configurar DRE: a tela", () => {
  it("as linhas com o número e a quantidade; as categorias com o lugar de cada uma, automático ou não", async () => {
    await montar();
    expect(itens().slice(0, 5)).toEqual(["01 Receitas operacionais", "01T Receita bruta", "02 Deduções da receita bruta", "02T Receita líquida", "03 Custos dos serviços e das vendas"]);
    expect(txt($('[data-item-dre="CUSTOS"] [data-ver-categorias]'))).toBe("2 categorias");
    expect(lugar("Materiais aplicados")).toBe("03 Custos dos serviços e das vendas · automático");
    expect(lugar("Juros do cartão")).toBe("08 Outras despesas não operacionais · automático");
    // Ver as categorias da linha filtra o outro lado
    await clicar($('[data-item-dre="CUSTOS"] [data-ver-categorias]'));
    expect($$("[data-categoria-config]").map((e) => e.getAttribute("data-categoria-config"))).toEqual(["Frete", "Materiais aplicados"]);
    await mudar($("[data-filtro-linha]"), "");
    await mudar($("[data-pesquisar-categoria]"), "juros");
    expect($$("[data-categoria-config]")).toHaveLength(1);
  });

  it("cria linha, total e grupo, renomeia, move e exclui", async () => {
    await montar();
    await clicar($("[data-nova-linha]"));
    await nomear("Despesas da sede");
    await clicar($("[data-novo-total]"));
    await nomear("Resultado final");
    expect(itens().slice(-2)).toEqual(["09 Despesas da sede", "09T Resultado final"]);
    await menu('[data-item-dre="CUSTOS"]', "renomear");
    expect($<HTMLInputElement>("[data-nome-linha]")!.value).toBe("Custos dos serviços e das vendas");
    await nomear("Custos da obra");
    await menu('[data-item-dre="CUSTOS"]', "subir");
    expect(itens().slice(2, 5)).toEqual(["02 Deduções da receita bruta", "03 Custos da obra", "03T Receita líquida"]);
    await menu('[data-item-dre="CUSTOS"]', "novo-grupo");
    await nomear("Peças");
    expect($('[data-item-dre="CUSTOS"] [data-grupo-proprio="Peças"]')).toBeTruthy();
    await menu('[data-item-dre="RECEITA_BRUTA_TOTAL"]', "excluir");
    expect($('[data-item-dre="RECEITA_BRUTA_TOTAL"]')).toBeNull();
  });

  it("as marcadas vão juntas para a linha ou o grupo; Salvar manda a configuração e volta ao relatório", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await montar();
    for (const n of ["Materiais aplicados", "Juros do cartão"]) await clicar($(`[data-categoria-config="${n}"] input[type="checkbox"]`));
    expect(txt($("[data-selecao-categorias] span"))).toBe("2 marcadas");
    await mudar($("[data-mover-para]"), "item:DESPESAS_FINANCEIRAS");
    expect([lugar("Materiais aplicados"), lugar("Juros do cartão")]).toEqual(["06 Despesas financeiras", "06 Despesas financeiras"]);
    expect($("[data-selecao-categorias]")).toBeNull();
    await act(async () => { $("#configurar-dre")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/financeiro/relatorios/dre/configuracao");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toMatchObject({ base: "competencia", config: { linhaDe: { mat: "DESPESAS_FINANCEIRAS", juros: "DESPESAS_FINANCEIRAS" }, grupoDe: {} } });
    expect(nav.push).toHaveBeenCalledWith("/financeiro/relatorios/dre", { scroll: false });
  });

  it("nome repetido e erro da rota aparecem no rodapé e a tela continua aberta; Restaurar padrão desfaz", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ erro: "Sem permissão para esta ação. Fale com o administrador." }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    await montar();
    const enviar = () => act(async () => { $("#configurar-dre")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await clicar($("[data-nova-linha]"));
    await nomear("Receita líquida");
    await enviar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(txt($("[data-erro-configurar]"))).toBe("Há linhas ou totais com o mesmo nome.");
    await clicar($("[data-restaurar-padrao]"));
    expect(itens()).toHaveLength(14);
    await enviar();
    expect(txt($("[data-erro-configurar]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(nav.push).not.toHaveBeenCalled();
  });
});
