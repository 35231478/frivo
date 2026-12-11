// @vitest-environment happy-dom
/**
 * A lista de OS igual ao Field (fl-01 a fl-04): no alto, Colunas, Filtrar, Atualizar, Exportar e Nova OS; a gaveta
 * Filtros (Todos/Favoritos, aviso, "Pesquisar filtros…", um cartão por filtro com estrela e seta); as colunas
 * Localização, Endereço, Descrição e Marcadores; o lápis Editar em cada linha. Cada botão com ação de verdade.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { periodoOrdens, whereOrdens } from "@/lib/listas/filtros";
import { CHAVE_FILTROS, lerFiltrosFavoritos } from "@/lib/preferencias";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
const AGORA = new Date("2026-11-04T01:30:00.000Z");
const chamadas: { url: string; init?: RequestInit }[] = [];
beforeEach(() => {
  nav.replace.mockClear(); nav.refresh.mockClear(); nav.qs = ""; chamadas.length = 0; localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, init });
    return new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const OS1 = {
  id: "os1", numero: "OS-1", chamadoNumero: null, origem: "INTERNA", cliente: "Hospital Santa Clara", clienteLogo: null, unidade: "Bloco B",
  endereco: "Rua A, 10 — Centro, Goiânia/GO", descricao: "Trocar o compressor", marcadores: [{ nome: "Garantia", cor: "#16a34a" }, { nome: "Urgente", cor: "#dc2626" }, { nome: "VIP", cor: "#2563eb" }],
  responsavel: "Ana", atividades: 1, tecnicos: [], status: "ABERTA", estagio: "ABERTA", prioridade: "NORMAL", criadoEm: "2026-11-02T12:00:00.000Z",
  previsaoConclusao: null, prazo: null, prazoProprio: false, prazoSituacao: "SEM_PRAZO", prazoTexto: "Sem prazo", atrasoJustificado: null,
};
const OPCOES = { clientes: [], usuarios: [], tiposOs: [], contratos: [], ufs: ["GO", "SP"], marcadores: [{ value: "m1", label: "Garantia", cor: "#16a34a" }] };

async function montar(qs = "", ordens: unknown[] = [OS1]) {
  nav.qs = qs;
  if (root) { act(() => root.unmount()); caixa.remove(); }
  const [{ OrdensListaClient }, { PermissoesProvider }, { periodoTela }, { SelecaoMassaProvider }] = await Promise.all([
    import("@/components/ordens/ordens-lista-client"), import("@/components/providers/permissoes-provider"), import("@/lib/periodo"), import("@/components/acoes-massa/selecao"),
  ]);
  const periodo = periodoTela(periodoOrdens(Object.fromEntries(new URLSearchParams(qs).entries()), AGORA));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children:
      createElement(SelecaoMassaProvider as any, { entidade: "ordens", idsPagina: (ordens as { id: string }[]).map((o) => o.id), total: ordens.length, children:
        createElement(OrdensListaClient as any, { ordens, total: ordens.length, pagina: 1, porPagina: 50, periodo, opcoes: OPCOES }),
      }),
    }));
  });
  await esperar();
}

describe("lista de OS igual ao Field", () => {
  it("o alto da lista: Colunas, Filtrar, Atualizar, Exportar e Nova OS, cada um com ação", async () => {
    await montar("status=ABERTA");
    const topo = $("[data-topo-lista-os]")!;
    expect(topo.querySelector("[data-slot-colunas] [data-colunas-menu]")).not.toBeNull(); // o "Colunas" da tabela mora aqui
    expect(txt(topo.querySelector("[data-abrir-filtros]"))).toContain("Filtrar");
    expect(topo.querySelector("[data-exportar-lista]")!.getAttribute("href")).toBe("/api/ordens/export?status=ABERTA");
    expect(topo.querySelector("a[href='/ordens/nova']")).not.toBeNull();
    await clicar(topo.querySelector("[data-atualizar-lista]"));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // sem "Mais filtros" nem "Exportar" na barra do período: foram para o alto
    expect($("[data-mais-filtros]")).toBeNull();
  });

  it("colunas novas: Localização à vista; Endereço, Descrição e Marcadores ligam em Colunas; o lápis Editar abre a OS", async () => {
    await montar();
    expect(txt($("[data-localizacao-os]"))).toBe("Bloco B");
    expect($("[data-endereco-os]")).toBeNull();
    await clicar($("[data-colunas-menu]"));
    // Pesquisar coluna e Todas as colunas (como no Field)
    await digitar($<HTMLInputElement>("[data-pesquisar-coluna]"), "ender");
    expect($$("[data-coluna-opcao]").map((b) => b.getAttribute("data-coluna-opcao"))).toEqual(["endereco"]);
    await digitar($<HTMLInputElement>("[data-pesquisar-coluna]"), "xyz");
    expect($("[data-sem-coluna]")).not.toBeNull();
    await digitar($<HTMLInputElement>("[data-pesquisar-coluna]"), "");
    expect($("[data-todas-colunas]")!.getAttribute("aria-checked")).toBe("false");
    await clicar($("[data-todas-colunas]"));
    expect(txt($("[data-endereco-os]"))).toBe("Rua A, 10 — Centro, Goiânia/GO");
    expect(txt($("[data-descricao-os]"))).toBe("Trocar o compressor");
    expect($("[data-marcadores-lista]")!.getAttribute("title")).toBe("Garantia, Urgente, VIP");
    expect(txt($("[data-marcadores-lista]"))).toContain("+1");
    expect($("[data-todas-colunas]")!.getAttribute("aria-checked")).toBe("true");
    // de novo: só as obrigatórias
    await clicar($("[data-todas-colunas]"));
    expect($("[data-localizacao-os]")).toBeNull();
    const editar = $<HTMLAnchorElement>("[data-editar-os-lista]")!;
    expect(editar.getAttribute("href")).toBe("/ordens/os1");
    expect(editar.getAttribute("aria-label")).toBe("Editar a OS-1");
  });

  it("gaveta Filtros: aviso, Pesquisar filtros, os filtros do Field primeiro, cada um vale na hora e sai pelo X", async () => {
    await montar();
    await clicar($("[data-abrir-filtros]"));
    expect(txt($("[data-aviso-filtros]"))).toContain("As canceladas ficam fora");
    const ordem = $$("[data-cartao-filtro]").map((c) => c.getAttribute("data-cartao-filtro"));
    expect(ordem.slice(0, 9)).toEqual(["numero", "descricao", "tipoOsId", "marcadorId", "abertura", "uf", "clienteId", "localizacao", "cep"]);
    await digitar($<HTMLInputElement>("[data-pesquisar-filtros]"), "estado");
    expect($$("[data-cartao-filtro]").map((c) => c.getAttribute("data-cartao-filtro"))).toEqual(["uf"]);
    await digitar($<HTMLInputElement>("[data-pesquisar-filtros]"), "nada disso");
    expect(txt($("[data-sem-filtro]"))).toContain("Nenhum filtro");
    await digitar($<HTMLInputElement>("[data-pesquisar-filtros]"), "");
    await clicar($("[data-filtro-uf=GO]"));
    expect(ultimaUrl()).toBe("/ordens?uf=GO");
    await clicar($("[data-filtro-marcador=Garantia]"));
    expect(ultimaUrl()).toBe("/ordens?marcadorId=m1");
    // recolher e abrir o cartão
    await clicar($("[data-recolher-filtro=cep]"));
    expect($("[data-corpo-filtro=cep]")).toBeNull();
    await clicar($("[data-recolher-filtro=cep]"));
    expect($("[data-corpo-filtro=cep]")).not.toBeNull();
    // com filtro ligado: o X tira só ele; "Limpar filtros" do rodapé tira todos e a busca
    await montar("uf=GO&cep=74000&busca=x");
    expect(txt($("[data-filtros-ativos]"))).toBe("2");
    await clicar($("[data-abrir-filtros]"));
    await clicar($("[data-tirar-filtro=uf]"));
    expect(ultimaUrl()).toBe("/ordens?cep=74000&busca=x");
    await clicar($("[data-limpar-gaveta]"));
    expect(ultimaUrl()).toBe("/ordens?");
    // sem nada ligado, "Limpar filtros" fica apagado e diz por quê
    await montar();
    await clicar($("[data-abrir-filtros]"));
    const limpar = $<HTMLButtonElement>("[data-limpar-gaveta]")!;
    expect(limpar.disabled).toBe(true);
    expect(limpar.title).toBe("Nenhum filtro aplicado");
  });

  it("a estrela guarda o favorito da pessoa (navegador e servidor) e abre a aba Favoritos", async () => {
    await montar();
    await clicar($("[data-abrir-filtros]"));
    expect($$("button").some((b) => txt(b) === "Favoritos")).toBe(false);
    await clicar($("[data-favoritar-filtro=cep]"));
    expect($("[data-favoritar-filtro=cep]")!.getAttribute("aria-pressed")).toBe("true");
    const put = chamadas.find((c) => c.init?.method === "PUT")!;
    expect(put.url).toBe("/api/preferencias/filtros:ordens");
    expect(JSON.parse(String(put.init!.body))).toEqual({ favoritos: ["cep"] });
    await clicar($$("button").find((b) => txt(b) === "Favoritos")!);
    expect($$("[data-cartao-filtro]").map((c) => c.getAttribute("data-cartao-filtro"))).toEqual(["cep"]);
    // tirar a última estrela volta para Todos
    await clicar($("[data-favoritar-filtro=cep]"));
    expect($$("[data-cartao-filtro]").length).toBeGreaterThan(9);
  });
});

describe("filtros novos no servidor e a chave dos favoritos", () => {
  it("descrição, marcador, abertura, estado, localização e CEP viram condições da consulta", () => {
    const w = whereOrdens("e1", { descricao: "compressor", marcadorId: "m1,m2", criadoDe: "2026-11-01", criadoAte: "2026-11-30", uf: "GO,SP", localizacao: "bloco", cep: "74000-100", periodo: "todos" }, AGORA);
    expect(w.descricao).toEqual({ contains: "compressor", mode: "insensitive" });
    expect(w.marcadores).toEqual({ some: { marcadorId: { in: ["m1", "m2"] } } });
    expect(w.criadoEm.gte.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(w.criadoEm.lt.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(w.unidade.estado).toEqual({ in: ["GO", "SP"] });
    expect(w.unidade.nome).toEqual({ contains: "bloco", mode: "insensitive" });
    expect(w.unidade.OR).toEqual([{ cep: { contains: "74000100" } }, { cep: { contains: "74000-100" } }]);
    expect(whereOrdens("e1", {}, AGORA).unidade).toBeUndefined();
  });
  it("a chave filtros:<tela> só aceita ids de texto, sem repetir", () => {
    expect(CHAVE_FILTROS.test("filtros:ordens")).toBe(true);
    expect(CHAVE_FILTROS.test("filtros:../x")).toBe(false);
    expect(lerFiltrosFavoritos({ favoritos: ["cep", "cep", "uf"] })).toEqual({ favoritos: ["cep", "uf"] });
    expect(lerFiltrosFavoritos({ favoritos: [1] })).toEqual({ favoritos: [] });
    expect(lerFiltrosFavoritos(null)).toEqual({ favoritos: [] });
  });
});
