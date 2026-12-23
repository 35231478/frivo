// @vitest-environment happy-dom
/**
 * Estoque E3.1 — as telas num DOM de verdade (happy-dom), API simulada:
 *  - Produtos: coluna "Categoria" (só o nome; sem categoria = "Sem categoria"; desde o "Orçamento E" Material × Peça
 *    é a coluna Uso), filtro por categoria no topo (Todas / Sem categoria / as cadastradas,
 *    na URL e na consulta à API), e o seletor de categoria no formulário (vai como categoriaProdutoId);
 *  - Categorias de produto: lista com o nome e o uso; formulário só com o nome (D3, 05/12: a categoria só agrupa,
 *    o comportamento de faturamento saiu da tela).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { abrirBusca, escolherNaBusca, opcoesDaBusca } from "../util/busca-select";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(nav.qs),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const CATEGORIAS = [
  { id: "cPecas", nome: "Peças de reposição", comportamento: "VENDA_A_PARTE", ativo: true, _count: { produtos: 1 } },
  { id: "cMat", nome: "Materiais de instalação/consumo", comportamento: "INCLUSO_NO_SERVICO", ativo: true, _count: { produtos: 0 } },
  { id: "cVelha", nome: "Antiga", comportamento: "VENDA_A_PARTE", ativo: false, _count: { produtos: 0 } },
];
const PRODUTOS = [
  { id: "p1", codigo: 1, nome: "Compressor 1/4", unidade: "un", valorPadrao: 890, estoqueMinimo: 2, ativo: true, controlaEstoque: true, categoriaProdutoId: "cPecas", categoriaProduto: { id: "cPecas", nome: "Peças de reposição", comportamento: "VENDA_A_PARTE", ativo: true } },
  { id: "p2", codigo: 2, nome: "Fita aluminizada", unidade: "un", valorPadrao: 12.5, estoqueMinimo: null, ativo: true, controlaEstoque: true, categoriaProdutoId: null, categoriaProduto: null },
];
let produtosLista = PRODUTOS;

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo
  // simulado e o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/config/telas/produtos"),
    () => import("@/components/cadastros/telas/categorias-produto"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; nav.qs = ""; nav.replace.mockClear(); produtosLista = PRODUTOS;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const u = new URL(url, "http://localhost");
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (u.pathname.startsWith("/api/preferencias/")) return json({ valor: null });
    if (u.pathname === "/api/cadastros/categorias-produto") {
      if (metodo === "POST") return json({ id: "cNova", ...corpo, ativo: true }, 201);
      const ativos = u.searchParams.get("ativo") === "todos" ? CATEGORIAS : CATEGORIAS.filter((c) => c.ativo);
      return u.searchParams.has("pagina") ? json({ itens: ativos, total: ativos.length, pagina: 1, porPagina: 50, contagens: { ativos: 2, inativos: 1, todos: 3 } }) : json(ativos);
    }
    if (u.pathname === "/api/cadastros/produtos") {
      if (metodo === "POST") return json({ id: "pNovo", ...corpo, ativo: true, categoriaProduto: CATEGORIAS.find((c) => c.id === corpo.categoriaProdutoId) ?? null }, 201);
      const cat = u.searchParams.get("categoria");
      const itens = !cat ? produtosLista : cat === "sem" ? produtosLista.filter((p) => !p.categoriaProdutoId) : produtosLista.filter((p) => p.categoriaProdutoId === cat);
      return json({ itens, total: itens.length, pagina: 1, porPagina: 50, contagens: { ativos: itens.length, inativos: 0, todos: itens.length } });
    }
    if (u.pathname.startsWith("/api/cadastros/produtos/") && metodo === "PATCH") return json({ ...PRODUTOS[0], ...corpo });
    return json({ erro: "não mapeado" }, 404);
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  // O seletor de cadastro virou o campo COM BUSCA da casa: aqui o teste faz o que a pessoa
  // faz (abre a lista e clica). O <select> nativo (enum curto) continua sendo setado direto.
  if (!(el instanceof HTMLSelectElement)) { await escolherNaBusca(el, v); await esperar(); return; }
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar(); await esperar();
}
const ultimaLista = () => chamadas.filter((c) => c.url.startsWith("/api/cadastros/produtos?") && c.metodo === "GET").at(-1)!.url;

describe("Produtos", () => {
  // "Orçamento E": a coluna Categoria mostra só o nome; Material × Peça é a coluna Uso (o Uso do produto manda —
  // a pílula da categoria ao lado dizia "Material" para um produto de Uso "Peça")
  it("coluna Categoria: só o nome; sem categoria = 'Sem categoria'; Material × Peça na coluna Uso", async () => {
    const { TelaProdutos } = await import("@/components/config/telas/produtos");
    await montar(createElement(TelaProdutos));
    // Escondidas por padrão, como no Conta Azul: ligadas no menu Colunas
    await clicar($("[data-cadastro=produtos] [data-colunas-menu]"));
    for (const c of ["categoriaProduto", "uso"]) await clicar($(`[data-coluna-opcao="${c}"]`));
    expect($$("[data-cadastro=produtos] thead th").map(txt)).toEqual(expect.arrayContaining(["Categoria", "Uso"]));
    const linhas = $$("[data-cadastro=produtos] tbody tr");
    expect(linhas).toHaveLength(2);
    const cel = (i: number) => linhas[i].querySelector("[data-categoria-produto]")!;
    expect(cel(0).getAttribute("data-categoria-produto")).toBe("sim");
    expect(txt(cel(0))).toBe("Peças de reposição");
    expect(cel(1).getAttribute("data-categoria-produto")).toBe("nao");
    expect(txt(cel(1))).toBe("Sem categoria");
    expect(linhas.some((l) => l.querySelector("[data-categoria-produto] [data-comportamento]"))).toBe(false);
  });

  it("filtro por categoria: Todas / Sem categoria / as cadastradas (a inativa não entra como escolha nova); escolher vai para a URL e para a consulta", async () => {
    const { TelaProdutos } = await import("@/components/config/telas/produtos");
    await montar(createElement(TelaProdutos));
    // O filtro fica no painel Filtros (o topo da lista é uma linha só, como nas listas do operacional)
    expect($("[data-cadastro=produtos] [data-filtro-vinculo]")).toBeNull();
    await clicar($("[data-abrir-filtros]"));
    const sel = $<HTMLSelectElement>("[data-filtro-vinculo=categoria]")!;
    expect(sel).not.toBeNull();
    expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual([["", "Todas"], ["sem", "Sem categoria"], ["cPecas", "Peças de reposição"], ["cMat", "Materiais de instalação/consumo"]]);
    expect(ultimaLista()).not.toContain("categoria=");
    await escolher(sel, "cPecas");
    await clicar($("[data-aplicar-filtros]"));
    expect(nav.replace).toHaveBeenLastCalledWith("/configuracoes?categoria=cPecas", { scroll: false });
    // A URL manda na lista: com ?categoria=sem só os sem categoria
    nav.qs = "categoria=sem";
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(TelaProdutos));
    expect(ultimaLista()).toContain("categoria=sem");
    expect($$("[data-cadastro=produtos] tbody tr").map((l) => txt(l.querySelector("[data-codigo]")))).toEqual(["2"]);
    await clicar($("[data-abrir-filtros]"));
    expect($<HTMLSelectElement>("[data-filtro-vinculo=categoria]")!.value).toBe("sem");
    await escolher($("[data-filtro-vinculo=categoria]"), "");
    await clicar($("[data-aplicar-filtros]"));
    expect(nav.replace).toHaveBeenLastCalledWith("/configuracoes", { scroll: false });
  });

  it("formulário: o seletor de categoria (Sem categoria / ativas) vai no corpo como categoriaProdutoId; o ⓘ explica o padrão", async () => {
    const { TelaProdutos } = await import("@/components/config/telas/produtos");
    await montar(createElement(TelaProdutos));
    await clicar($("[data-acao=novo-cadastro]"));
    // o seletor de categoria é o campo COM BUSCA da casa: as opções só existem com a lista aberta
    const sel = $('[name="categoriaProdutoId"]')!;
    expect(sel).not.toBeNull();
    // "Sem categoria" é o estado vazio do campo, não uma linha da lista (o × limpa a escolha)
    expect(txt(sel)).toContain("Sem categoria");
    const raiz = await abrirBusca(sel, "categoria do produto");
    const opcoes = opcoesDaBusca(raiz);
    expect(opcoes).toEqual(["Peças de reposição", "Materiais de instalação/consumo"]); // a inativa não é escolha nova
    // cadastro rápido inline (Princípio 1): é o pé da lista, com o ícone de mais
    expect(txt(raiz.querySelector("[data-acao-busca]"))).toBe("Nova categoria de produto…");
    // D3 (05/12): a categoria só agrupa; quem decide a cobrança é o Uso
    expect(document.body.textContent).toContain("Quem decide a cobrança é o campo Uso");
    await digitar($('input[id]:not([type=checkbox])'), "Válvula de expansão");
    await escolher(sel, "cMat");
    await clicar([...document.querySelectorAll("button")].find((b) => txt(b) === "Salvar") ?? null);
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/cadastros/produtos")!;
    expect(post.corpo).toMatchObject({ nome: "Válvula de expansão", categoriaProdutoId: "cMat", controlaEstoque: "true" });
  });
});

describe("Categorias de produto", () => {
  // D3 (05/12): a categoria só agrupa. Sem a coluna "Faturamento", sem a pílula e sem o select do comportamento
  it("lista: nome e uso (sem faturamento); formulário só com o nome", async () => {
    const { CategoriasProdutoTela } = await import("@/components/cadastros/telas/categorias-produto");
    await montar(createElement(CategoriasProdutoTela));
    expect($$("[data-cadastro=categorias-produto] thead th").map(txt).filter((t) => t !== "Selecionar a página").slice(0, 2)).toEqual(["Categoria", "Produtos"]);
    const linhas = $$("[data-cadastro=categorias-produto] tbody tr");
    // VO-23 (cobertura do operacional): o plural é escrito ("1 produto"), não "1 produto(s)"
    expect(txt(linhas[0])).toMatch(/^Peças de reposição\s*1 produto(Editar|Excluir|$)/);
    expect(txt(linhas[1])).toMatch(/^Materiais de instalação\/consumo\s*—/);
    expect(linhas.some((l) => l.querySelector("[data-comportamento]"))).toBe(false);
    await clicar($("[data-acao=novo-cadastro]"));
    expect($('select[id]')).toBeNull();
    await digitar($('input[id]'), "Consumíveis");
    await clicar([...document.querySelectorAll("button")].find((b) => txt(b) === "Salvar") ?? null);
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ nome: "Consumíveis" });
  });
});
