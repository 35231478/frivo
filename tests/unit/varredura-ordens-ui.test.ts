// @vitest-environment happy-dom
/**
 * Varredura do operacional, grupo Ordens (anotações do Edione 07/12), componentes reais num DOM de verdade:
 *  - lista de OS: a coluna Tipo de OS, a coluna Responsável (era "Técnico" e mostrava o responsável do escritório), a
 *    equipe cadastrada (cor e nome, as demais no título) e a foto de cada pessoa pelo endereço;
 *  - o filtro rápido "Materiais a conferir": só para quem confere, com algo a conferir;
 *  - o aviso "Materiais a conferir" na aba Materiais da OS: destaques, previsto e "Aprovar conferência"; conferida:
 *    quem e quando; fora da conferência: nada.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { periodoOrdens } from "@/lib/listas/filtros";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { nav.replace.mockClear(); nav.qs = ""; });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

const OS1 = {
  id: "os1", numero: "OS-2026-0001", chamadoNumero: null, origem: "INTERNA", cliente: "Hospital Santa Clara", clienteLogo: null, unidade: "Matriz",
  responsavel: "Ana", atividades: 2, status: "CONCLUIDA", estagio: "CONCLUIDA", prioridade: "NORMAL", criadoEm: "2026-11-02T12:00:00.000Z",
  previsaoConclusao: null, prazo: null, prazoProprio: false, prazoSituacao: "SEM_PRAZO", prazoTexto: "Sem prazo", atrasoJustificado: null,
  tecnicos: [{ id: "t1", nome: "Carla Teste", avatar: "/api/tecnicos/t1/avatar?v=1" }, { id: "t2", nome: "Fábio Teste", avatar: null }],
  tipos: ["Higienização", "Corretiva"],
  equipes: [{ id: "eqA", nome: "Equipe Azul da Manutenção", cor: "#2563EB" }, { id: "eqB", nome: "Equipe Verde", cor: "#16A34A" }],
};

async function montarLista(ordens: unknown[], extra: Record<string, unknown> = {}) {
  const [{ OrdensListaClient }, { PermissoesProvider }, { periodoTela }, { SelecaoMassaProvider }] = await Promise.all([
    import("@/components/ordens/ordens-lista-client"), import("@/components/providers/permissoes-provider"), import("@/lib/periodo"), import("@/components/acoes-massa/selecao"),
  ]);
  const periodo = periodoTela(periodoOrdens({ periodo: "todos" }, new Date()));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children:
      createElement(SelecaoMassaProvider as any, { entidade: "ordens", idsPagina: (ordens as { id: string }[]).map((o) => o.id), total: ordens.length, children:
        createElement(OrdensListaClient as any, { ordens, total: ordens.length, pagina: 1, porPagina: 50, periodo, opcoes: { clientes: [], usuarios: [], tiposOs: [], contratos: [] }, ...extra }),
      }),
    }));
  });
  await esperar();
}

describe("lista de OS: Tipo de OS, Responsável, equipe e foto", () => {
  it("as colunas novas e a foto pelo endereço", async () => {
    await montarLista([OS1]);
    const titulos = $$("th").map((th) => txt(th));
    expect(titulos).toContain("Tipo de OS");
    expect(titulos).toContain("Responsável");
    expect(titulos).not.toContain("Técnico");
    const tipo = $('tr[data-linha="os1"] td[data-celula="tipo"]')!;
    expect(txt(tipo)).toBe("Higienização, Corretiva");
    expect(tipo.getAttribute("title")).toBe("Higienização, Corretiva");
    const equipe = $('tr[data-linha="os1"] td[data-celula="equipe"] [data-equipes-os]')!;
    expect(txt(equipe)).toBe("Equipe Azul da Manutenção+1");
    expect(equipe.getAttribute("title")).toBe("Equipe Azul da Manutenção, Equipe Verde");
    const fotos = $$('tr[data-linha="os1"] td[data-celula="equipe"] img');
    expect(fotos.map((i) => i.getAttribute("src"))).toEqual(["/api/tecnicos/t1/avatar?v=1"]);
  });

  it("cartão do celular: a prioridade só quando foge do normal, a equipe sem rótulo à vista e Sem técnico no lugar do traço", async () => {
    await montarLista([OS1, { ...OS1, id: "os2", prioridade: "URGENTE", tecnicos: [], equipes: [] }]);
    const [normal, urgente] = $$("[data-cartoes] > div");
    expect(normal.querySelector("[data-prioridade-cartao]")).toBeNull();
    expect(txt(urgente.querySelector("[data-prioridade-cartao]"))).toBe("Urgente");
    expect(txt(normal.querySelector("[data-equipe-cartao]"))).toContain("Equipe Azul da Manutenção+1");
    expect(normal.querySelector("[data-equipe-cartao] .sr-only")?.textContent).toBe("Equipe:");
    expect(txt(urgente.querySelector("[data-equipe-cartao]"))).toBe("Equipe:Sem técnico");
  });

  it("sem tipo nem equipe: traço no tipo e nada no lugar da equipe", async () => {
    await montarLista([{ ...OS1, tipos: [], equipes: [] }]);
    expect(txt($('tr[data-linha="os1"] td[data-celula="tipo"]'))).toBe("—");
    expect($('tr[data-linha="os1"] [data-equipes-os]')).toBeNull();
  });

  it("filtro rápido OS a conferir: aparece com algo a conferir; some para quem não confere (null) ou com zero", async () => {
    await montarLista([OS1], { materiaisAConferir: 3 });
    expect(document.body.textContent).toContain("OS a conferir");
    act(() => root.unmount()); caixa.remove();
    await montarLista([OS1], { materiaisAConferir: null });
    expect(document.body.textContent).not.toContain("OS a conferir");
    act(() => root.unmount()); caixa.remove();
    await montarLista([OS1], { materiaisAConferir: 0 });
    expect(document.body.textContent).not.toContain("OS a conferir");
  });
});

describe("aviso Materiais a conferir na aba Materiais da OS", () => {
  const ITEM = {
    id: "os1", numero: "OS-1", cliente: "Cliente", concluidaEm: null, tipos: ["Corretiva"], tecnicos: ["Fábio"],
    lancados: [{ id: "l1", produtoId: "p1", descricao: "Fita PVC", unidade: "un", quantidade: 5, tecnico: "Fábio", corrigido: false }],
    previstos: [{ produtoId: "p1", nome: "Fita PVC", unidade: "un", quantidade: 2 }],
    destaques: [{ tipo: "FORA_DO_PREVISTO", texto: "Fita PVC: lançado 5 un, previsto 2 un" }],
    conferidoEm: null, conferidoPor: null,
  };
  async function montarAviso(respostas: unknown[]) {
    const chamadas: { url: string; metodo: string; corpo?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, metodo: init?.method ?? "GET", corpo: init?.body as string | undefined });
      if (init?.method === "POST") return new Response(JSON.stringify({ conferidas: 1 }), { status: 200 });
      return new Response(JSON.stringify(respostas.shift()), { status: 200 });
    }));
    const { ConferenciaMateriaisOs } = await import("@/components/os/conferencia-materiais-os");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(ConferenciaMateriaisOs, { osId: "os1" })); });
    await esperar();
    return chamadas;
  }

  it("pendente: destaques, previsto e Aprovar conferência; aprovar usa a mesma rota da fila e mostra quem conferiu", async () => {
    const chamadas = await montarAviso([
      { conferencia: { situacao: "pendente", item: ITEM }, podeAprovar: true },
      { conferencia: { situacao: "conferida", item: { ...ITEM, conferidoEm: "2026-12-07T15:00:00.000Z", conferidoPor: "Ana" } }, podeAprovar: true },
    ]);
    const aviso = $('[data-conferencia-os="pendente"]')!;
    expect(txt(aviso)).toContain("A conferir");
    expect(txt($('[data-destaque="FORA_DO_PREVISTO"]'))).toBe("Fora do previsto: Fita PVC: lançado 5 un, previsto 2 un");
    expect(txt($("[data-previsto-os]"))).toBe("Previsto: Fita PVC 2 un");
    await act(async () => { $('[data-acao="aprovar-conferencia-os"]')!.click(); });
    await esperar();
    expect(chamadas.find((c) => c.metodo === "POST")).toEqual({ url: "/api/materiais/conferencia", metodo: "POST", corpo: JSON.stringify({ osIds: ["os1"] }) });
    expect(txt($('[data-conferencia-os="conferida"]'))).toMatch(/^Materiais conferidos por Ana em 07\/12\/2026/);
  });

  it("quem não confere vê o aviso sem o botão; fora da conferência não aparece nada", async () => {
    await montarAviso([{ conferencia: { situacao: "pendente", item: ITEM }, podeAprovar: false }]);
    expect($('[data-conferencia-os="pendente"]')).not.toBeNull();
    expect($('[data-acao="aprovar-conferencia-os"]')).toBeNull();
    act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals();
    await montarAviso([{ conferencia: null, podeAprovar: true }]);
    expect($("[data-conferencia-os]")).toBeNull();
  });
});
