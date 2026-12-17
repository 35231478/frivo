// @vitest-environment happy-dom
/**
 * Varredura 16/12: salvar um cadastro NOVO abre a ficha dele, venha o "Novo" de onde vier.
 * O router.refresh() logo depois do push/replace cancelava a ida para a ficha (rota interceptada pela camada da lista):
 * sempre que o "Novo orçamento"/"Novo cliente" vinha de fora da lista (link direto, Painel, outra tela) e de vez em
 * quando pela própria lista. O cadastro saía salvo, o formulário ficava na tela e um 2º clique duplicava. Agora a
 * ficha do criado carrega de novo (abrirFichaCriada), venha de onde vier.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: [] as string[], replace: [] as string[], refresh: 0 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: (u: string) => nav.replace.push(u), refresh: () => { nav.refresh++; }, back: () => {} }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let foiPara: { assign: string[]; replace: string[] };

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  nav.push = []; nav.replace = []; nav.refresh = 0;
  foiPara = { assign: [], replace: [] };
  vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { foiPara.assign.push(String(u)); });
  vi.spyOn(window.location, "replace").mockImplementation((u: string | URL) => { foiPara.replace.push(String(u)); });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    if (metodo === "POST" && url === "/api/orcamentos") return new Response(JSON.stringify({ id: "o1" }), { status: 201, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify(metodo === "GET" && !url.includes("tabela-preco") ? [] : null), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];

async function montarOrcamento(pelaLista: boolean) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  // Aberto pela lista, o "Novo orçamento" vem dentro da página fixa no lugar dela (PaginaNoLugarDaLista)
  if (pelaLista) caixa.setAttribute("data-pagina-fixa-orcamentos", "");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OrcamentoForm as any, { mode: "novo", clienteIdInicial: "c1", ...BASE }) }));
  });
  await esperar();
  const busca = $("input[placeholder='Pesquisar serviço por nome ou código...']")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "Limpe");
    busca.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
  await act(async () => { $$("button").find((b) => b.textContent?.includes("Limpeza de split"))!.click(); });
  await esperar();
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
}

describe("Novo orçamento salvo abre o orçamento criado", () => {
  it("aberto por link, pelo Painel ou por outra tela: a página do orçamento carrega de novo (sem o router)", async () => {
    await montarOrcamento(false);
    expect(foiPara.replace).toEqual(["/orcamentos/o1"]);
    expect(nav.replace).toEqual([]);
    expect(nav.refresh).toBe(0);
  });

  it("aberto pela lista: também carrega de novo (pelo router, às vezes a ida era cancelada)", async () => {
    await montarOrcamento(true);
    expect(foiPara.replace).toEqual(["/orcamentos/o1"]);
    expect(nav.replace).toEqual([]);
  });
});

describe("abrirFichaCriada", () => {
  it("assign por padrão; replace com substituir; e o aviso de sair sem salvar não pergunta", async () => {
    const { abrirFichaCriada } = await import("@/components/listagem/painel-sobre-lista");
    const { EVENTO_FORMULARIO_SALVO } = await import("@/lib/ui/sair-sem-salvar");
    let salvos = 0;
    const ouvir = () => { salvos++; };
    window.addEventListener(EVENTO_FORMULARIO_SALVO, ouvir);
    abrirFichaCriada("/clientes/c9?criado=1");
    abrirFichaCriada("/orcamentos/o9", { substituir: true });
    window.removeEventListener(EVENTO_FORMULARIO_SALVO, ouvir);
    expect(foiPara.assign).toEqual(["/clientes/c9?criado=1"]);
    expect(foiPara.replace).toEqual(["/orcamentos/o9"]);
    expect(salvos).toBe(2);
  });
});
