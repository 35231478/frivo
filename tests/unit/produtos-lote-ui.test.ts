// @vitest-environment happy-dom
/**
 * Frente F (item 4): a lista de produtos num DOM de verdade.
 *  - Clonar (linha): abre "Clonar <nome>" com os campos do produto, nome com "(cópia)", sem o GTIN e o código de
 *    origem; Salvar faz o POST de criação; sem "criar", não há Clonar;
 *  - "Salvar e criar outro": grava, avisa e deixa o formulário aberto e limpo;
 *  - Etiqueta (linha e lote): abre a impressão com os ids;
 *  - Atualizar preço de venda (lote): prévia ao vivo (diminuir vai negativo), aplicar e Desfazer pelas rotas;
 *  - sem Configurações › Gerenciar: sem "Atualizar preço de venda" nem "Reajustes de preço".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

const PRODUTOS = [
  { id: "p1", codigo: 1, nome: "Gás R410A", unidade: "kg", valorPadrao: 100, estoqueMinimo: 2, ativo: true, gtin: "7891234567895", codigoOrigem: "004512", fabricante: "Chemours", controlaEstoque: true, uso: "MATERIAL" },
  { id: "p2", codigo: 15, nome: "Capacitor 35uF", unidade: "un", valorPadrao: 38.9, estoqueMinimo: null, ativo: true, controlaEstoque: true, uso: "PECA" },
];
let root: Root | null = null;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(async () => {
  chamadas.length = 0;
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const u = new URL(url, "http://localhost");
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" && init.body ? JSON.parse(init.body) : null;
    chamadas.push({ url: u.pathname, metodo, corpo });
    let r: unknown = {}; let status = 200;
    if (u.searchParams.get("sugestoes") === "1") r = { sugestoes: [] };
    else if (metodo === "GET" && u.pathname === "/api/cadastros/produtos" && u.searchParams.get("pagina")) r = { itens: PRODUTOS, total: 2, pagina: 1, porPagina: 50, contagens: { ativos: 2, inativos: 0, todos: 2 } };
    else if (metodo === "GET" && u.pathname.startsWith("/api/cadastros/")) r = [];
    else if (metodo === "POST" && u.pathname === "/api/cadastros/produtos") r = { id: "novo", ...corpo, ativo: true };
    else if (metodo === "POST" && u.pathname === "/api/produtos/reajustes-preco") {
      const mudam = (corpo.ids as string[]).map((id) => { const p = PRODUTOS.find((x) => x.id === id)!; return { produtoId: id, nome: p.nome, codigo: p.codigo, antes: p.valorPadrao, depois: 90 }; });
      r = corpo.previa ? { mudam, ficam: [], naoEncontrados: 0 } : { mudam, ficam: [], naoEncontrados: 0, reajusteId: "r1" };
      status = corpo.previa ? 200 : 201;
    } else if (metodo === "POST" && u.pathname === "/api/produtos/reajustes-preco/r1/desfazer") r = { voltaram: 1, mantidos: 0 };
    else if (metodo === "GET" && u.pathname === "/api/produtos/reajustes-preco") r = [];
    return new Response(JSON.stringify(r), { status, headers: { "Content-Type": "application/json" } });
  }));
  vi.stubGlobal("open", vi.fn());
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = (n = 10) => act(async () => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); });
const pausa = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, valor: string) {
  const e = el as HTMLInputElement | HTMLSelectElement;
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!;
  await act(async () => { set.call(e, valor); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
  await esperar();
}
const campo = (nome: string) => document.querySelector(`[data-form-cadastro] [data-campo-nome="${nome}"]`)?.querySelector("input, select, textarea") as HTMLInputElement | null;
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));

async function tela(permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { TelaProdutos } = await import("@/components/config/telas/produtos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(TelaProdutos) })); });
  await esperar(20);
}

describe("Clonar e Salvar e criar outro", () => {
  it("Clonar abre o novo com os campos do produto, nome com (cópia), sem GTIN e código de origem; Salvar cria", async () => {
    await tela();
    // Decisão do Edione (#1347 com #1344): na linha só o Editar; o Clonar fica no Mais ações do registro aberto
    expect(document.querySelector('table [data-clonar-cadastro="p1"]')).toBeNull();
    await clicar(document.querySelector('button[aria-label="Editar Gás R410A"]'));
    await clicar($('[data-mais-acoes-registro="p1"]'));
    await clicar($('[role="menu"] [data-clonar-cadastro="p1"]'));
    expect(txt(document.querySelector('[role="dialog"] h2, [role="dialog"] [data-titulo-gaveta]') ?? document.body)).toContain("Clonar Gás R410A");
    expect(campo("nome")!.value).toBe("Gás R410A (cópia)");
    expect(campo("unidade")!.value).toBe("kg");
    expect(campo("fabricante")!.value).toBe("Chemours");
    expect(campo("gtin")!.value).toBe("");
    expect(campo("codigoOrigem")!.value).toBe("");
    await clicar(botao("Salvar"));
    const post = gravacoes().find((c) => c.url === "/api/cadastros/produtos" && c.metodo === "POST");
    expect(post?.corpo).toMatchObject({ nome: "Gás R410A (cópia)", unidade: "kg", fabricante: "Chemours", gtin: "", codigoOrigem: "" });
  });

  it("sem permissão de criar: sem Clonar", async () => {
    await tela(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($('[data-clonar-cadastro="p1"]')).toBeNull();
    expect($('[data-mais-acoes-registro="p1"]')).toBeNull();
  });

  it("Salvar e criar outro: grava, avisa e o formulário fica aberto e limpo", async () => {
    await tela();
    await clicar($('[data-acao="novo-cadastro"]'));
    await digitar(campo("nome"), "Filtro de ar");
    // "Salvar e criar outro" é a seta do Salvar
    expect($("[data-salvar-criar-outro]")).toBeNull();
    await clicar($("[data-salvar-dividido] [data-salvar-mais]"));
    await clicar($("[data-salvar-criar-outro]"));
    expect(gravacoes().filter((c) => c.url === "/api/cadastros/produtos")).toHaveLength(1);
    expect(gravacoes()[0].corpo.nome).toBe("Filtro de ar");
    expect($("[data-salvar-dividido] [data-salvar-mais]")).toBeTruthy();
    expect(campo("nome")!.value).toBe("");
    const { toast } = await import("@/components/ui/avisos");
    expect(vi.mocked(toast).mock.calls.map((c) => c[0])).toContain("Produto criado.");
  });

  it("editar um produto: sem o Salvar e criar outro", async () => {
    await tela();
    const editar = document.querySelector('button[aria-label="Editar Gás R410A"]');
    await clicar(editar);
    expect($("[data-salvar-dividido]")).toBeNull();
    expect($("[data-salvar-criar-outro]")).toBeNull();
  });
});

describe("Etiqueta e preço em lote", () => {
  it("Etiqueta da linha e do lote abrem a impressão com os ids", async () => {
    await tela();
    await clicar($('[data-etiqueta-linha="p2"]'));
    expect(vi.mocked(window.open).mock.calls[0][0]).toBe("/configuracoes/produtos/etiquetas?ids=p2");
    await clicar($('[data-selecao-linha="p1"]'));
    await clicar($('[data-selecao-linha="p2"]'));
    await clicar($('[data-acao-massa="etiqueta"]'));
    expect(vi.mocked(window.open).mock.calls[1][0]).toBe("/configuracoes/produtos/etiquetas?ids=p1,p2");
  });

  it("Atualizar preço de venda: prévia (diminuir vai negativo), aplicar e Desfazer", async () => {
    await tela();
    await clicar($('[data-selecao-linha="p1"]'));
    await clicar($('[data-acao-massa="atualizar-preco"]'));
    expect($("[data-form-reajuste]")).toBeTruthy();
    expect(($("[data-aplicar-reajuste]") as HTMLButtonElement).disabled).toBe(true);
    await digitar($("[data-reajuste-como]"), "MENOS_PCT");
    await digitar($("[data-reajuste-valor]"), "10");
    await pausa(450); await esperar();
    const previa = gravacoes().filter((c) => c.url === "/api/produtos/reajustes-preco" && c.corpo.previa);
    expect(previa.at(-1)?.corpo).toEqual({ ids: ["p1"], tipo: "PERCENTUAL", valor: -10, previa: true });
    expect(txt($('[data-previa-linha="p1"]'))).toMatch(/Gás R410A.*100,00.*90,00/);
    await clicar($("[data-aplicar-reajuste]"));
    const aplicar = gravacoes().filter((c) => c.url === "/api/produtos/reajustes-preco" && !c.corpo.previa);
    expect(aplicar).toHaveLength(1);
    expect(aplicar[0].corpo).toMatchObject({ ids: ["p1"], tipo: "PERCENTUAL", valor: -10, motivo: "" });
    expect(txt($("[data-reajuste-feito]"))).toContain("Preço de venda atualizado em 1 produto");
    await clicar($("[data-desfazer-reajuste]"));
    expect(gravacoes().some((c) => c.url === "/api/produtos/reajustes-preco/r1/desfazer")).toBe(true);
    const { toast } = await import("@/components/ui/avisos");
    expect(vi.mocked(toast).mock.calls.map((c) => c[0])).toContain("Reajuste desfeito: 1 preço voltou.");
  });

  it("sem Configurações › Gerenciar: sem Atualizar preço nem Reajustes de preço; a Etiqueta continua", async () => {
    await tela(montarPermissoes({ configuracoes: ["visualizar"], relatorios: ["exportar"] }));
    expect($("[data-abrir-reajustes]")).toBeNull();
    await clicar($('[data-selecao-linha="p1"]'));
    expect($('[data-acao-massa="etiqueta"]')).toBeTruthy();
    expect($('[data-acao-massa="atualizar-preco"]')).toBeNull();
  });
});
