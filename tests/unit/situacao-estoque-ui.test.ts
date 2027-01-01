// @vitest-environment happy-dom
/**
 * Situação de estoque num DOM de verdade, com a API simulada: os botões do Conta Azul, a barra da seleção sempre à vista,
 * a edição na lista (só o que mudou vai; a recusa mantém o digitado) e o Ir para página.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ListaEstoque, type ListaEstoqueProps } from "@/components/estoque/lista-estoque";
import type { LinhaEstoque } from "@/lib/estoque/servidor";
import { PADRAO_MATERIAIS_CAMPO } from "@/lib/config/padroes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const rota = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ ...rota, back: () => {}, prefetch: () => {} }), usePathname: () => "/estoque", useSearchParams: () => new URLSearchParams(rota.busca) }));
const avisos = vi.hoisted(() => [] as string[]);
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: (m: string) => { avisos.push(m); } }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: () => true, somenteLeitura: false }) }));

const p = (id: string, nome: string, saldo: number, extra: Partial<LinhaEstoque> = {}): LinhaEstoque => ({
  id, nome, descricao: null, unidade: "un", ativo: true, controlaEstoque: true, saldo, estoqueMinimo: null, situacao: "ok", uso: "MATERIAL", codigo: 1, sku: null,
  codigoOrigem: null, localEstoque: null, categoria: null, reservado: 0, custoMedio: 10, custoTotal: saldo * 10, preco: null, ...extra,
});
const base: ListaEstoqueProps = {
  itens: [p("a", "Gás", 10), p("b", "Fita", 4)], total: 120, pagina: 1, porPagina: 25, busca: "", contagemAbas: { disponivel: 120, reservado: 0, esgotado: 3, todos: 123 }, abaPadrao: "disponivel",
  totais: { disponivel: 14, custo: 140 }, alertas: { negativo: 0, semEstoque: 0, abaixo: 0 }, local: null,
  locais: [{ id: "alm", nome: "Almoxarifado", tipo: "LOCAL", padrao: true, principal: true, ativo: true }],
  hrefCadastro: "/estoque/produtos", podeLancar: true, veCusto: true, podeInventario: true, podeCadastrar: true, podeExportar: true, situacoes: [], usos: [], categorias: [],
};
let root: Root, caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const enviados: any[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const tabela = (s: string) => $(`[data-tabela-estoque] ${s}`);
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    el!.dispatchEvent(new Event("focusin", { bubbles: true }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function abrir(extra: Partial<ListaEstoqueProps> = {}) {
  await act(async () => { root.render(createElement(ListaEstoque, { ...base, ...extra })); });
  await esperar();
}
beforeEach(() => {
  avisos.length = 0; enviados.length = 0; rota.busca = ""; [rota.push, rota.refresh, rota.replace].forEach((f) => f.mockClear()); resposta = { status: 200, corpo: { produtos: 1 } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    if (init.method === "POST") { enviados.push({ url, corpo: JSON.parse(String(init.body)) }); return new Response(JSON.stringify(resposta.corpo), { status: resposta.status }); }
    if (url.endsWith("/personalizados/p1") && !init.method) return new Response(JSON.stringify({ personalizado: { id: "p1", nome: "Estoque do depósito", periodoAtual: false, podeAlterar: true } }));
    if (init.method) enviados.push({ url, metodo: init.method, corpo: init.body ? JSON.parse(String(init.body)) : null });
    return new Response("{}", { status: 200 });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Situação de estoque", () => {
  it("os botões à vista, a barra da seleção sem nada marcado, as abas com a contagem e os totais", async () => {
    await abrir();
    expect($("h1")!.textContent).toBe("Situação de estoque");
    expect([...document.querySelectorAll("[data-botao-topo]")].map((b) => b.textContent!.trim())).toEqual(["Novo inventário", "Cadastro de produto", "Exportar"]);
    expect($("[data-nova-movimentacao]")).toBeTruthy();
    expect(tabela("[data-barra-contagem]")!.textContent).toBe("0 registros selecionados");
    expect($('[data-card="disponivel"]')!.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-total-disponivel]")!.textContent).toBe("14");
    expect($("[data-total-custo]")!.textContent).toMatch(/140,00/);
  });

  it("sem marcar nada, Editar na lista abre a página toda e só vai o que mudou", async () => {
    await abrir();
    await clicar(tabela("[data-editar-na-lista]"));
    expect(document.querySelectorAll("[data-tabela-estoque] [data-editar-saldo]").length).toBe(2);
    await digitar(tabela('[data-editar-saldo="a"]'), "12,5");
    await digitar(tabela('[data-editar-custo="b"]'), "11");
    await clicar(tabela("[data-salvar-edicao]"));
    expect(enviados).toEqual([{ url: "/api/estoque/edicao-lote", corpo: { localId: null, itens: [{ produtoId: "a", visto: 10, saldo: 12.5 }, { produtoId: "b", visto: 4, custo: 11 }] } }]);
    expect(avisos).toEqual(["2 produtos atualizados."]);
    expect(tabela("[data-editar-saldo]")).toBeNull();
    expect(rota.refresh).toHaveBeenCalled();
  });

  it("no celular: sem marcar, Editar na lista fica ao lado do aviso; com marcação, a contagem e o Comprar", async () => {
    await abrir({ podeComprar: true, alertas: { negativo: 0, semEstoque: 0, abaixo: 2 }, itens: [p("a", "Gás", 10, { preco: 25 }), p("b", "Fita", 4)] });
    const faixa = $("[data-barra-lista]")!;
    expect(faixa.querySelector("[data-contador='abaixo']")).toBeTruthy();
    expect(faixa.querySelector("[data-editar-na-lista]")).toBeTruthy();
    expect($("[data-barra-selecao-celular]")).toBeNull();
    // O preço fica na linha do local
    expect($("[data-cartao='a'] [data-preco-cartao]")!.parentElement!.textContent).toBe("preço R$ 25,00 · Almoxarifado");
    await clicar($("[data-cartao='a'] input[type=checkbox]"));
    expect($("[data-barra-lista] [data-editar-na-lista]")).toBeNull();
    expect($("[data-barra-selecao-celular] [data-barra-contagem]")!.textContent).toBe("1 registro selecionado");
    expect(($("[data-barra-selecao-celular] [data-comprar-selecionados]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("com uma linha marcada, só ela vira campo; a recusa aparece na barra e o digitado fica", async () => {
    resposta = { status: 400, corpo: { erro: "Gás: o saldo mudou para 9 un. Confira a lista e edite de novo." } };
    await abrir();
    await clicar(tabela('[data-selecao-linha="a"]'));
    expect(tabela("[data-barra-contagem]")!.textContent).toBe("1 registro selecionado");
    await clicar(tabela("[data-editar-na-lista]"));
    expect(tabela('[data-editar-saldo="b"]')).toBeNull();
    await digitar(tabela('[data-editar-saldo="a"]'), "8");
    await clicar(tabela("[data-salvar-edicao]"));
    expect(tabela("[data-erro-edicao]")!.textContent).toBe("Gás: o saldo mudou para 9 un. Confira a lista e edite de novo.");
    expect((tabela('[data-editar-saldo="a"]') as HTMLInputElement).value).toBe("8");
    expect(avisos).toEqual([]);
    await clicar(tabela("[data-cancelar-edicao]"));
    expect(tabela("[data-editar-saldo]")).toBeNull();
  });

  it("campo vazio não vai; nada mudado não grava", async () => {
    await abrir();
    await clicar(tabela("[data-editar-na-lista]"));
    await digitar(tabela('[data-editar-saldo="a"]'), "");
    await clicar(tabela("[data-salvar-edicao]"));
    expect(tabela("[data-erro-edicao]")!.textContent).toBe("Gás: informe o disponível.");
    await digitar(tabela('[data-editar-saldo="a"]'), "10");
    await clicar(tabela("[data-salvar-edicao]"));
    expect(enviados).toEqual([]);
    expect(avisos).toEqual(["Nenhum valor mudou."]);
  });

  it("quem só vê não tem caixa, edição nem Nova movimentação; quem não vê custo não tem o total em R$", async () => {
    await abrir({ podeLancar: false, veCusto: false, totais: { disponivel: 14, custo: null } });
    for (const s of ["[data-selecao-linha]", "[data-editar-na-lista]", "[data-nova-movimentacao]", "[data-total-custo]", '[data-coluna="custoMedio"]']) expect($(s), s).toBeNull();
  });

  it("aba vazia com produtos nas outras: o caminho para Todos", async () => {
    await abrir({ itens: [], total: 0 });
    expect($("[data-ver-todos]")!.textContent).toBe("Ver em Todos (123)");
  });

  it("Ir para página leva à página digitada, sem passar da última", async () => {
    await abrir();
    await digitar($("[data-ir-para] input"), "99");
    await act(async () => { ($("[data-ir-para]") as HTMLFormElement).requestSubmit(); });
    await esperar();
    const destino = [...rota.replace.mock.calls, ...rota.push.mock.calls].map((c) => String(c[0])).join(" ");
    expect(destino).toContain("pagina=5");
  });
});

it("Bloquear saída sem estoque é gravada com as outras opções da tela", () => {
  expect(PADRAO_MATERIAIS_CAMPO).toHaveProperty("bloquearEstoqueNegativo", false);
});

describe("Posição de estoque, o relatório", () => {
  it("Posição de estoque: Editar ao lado do título, com Salvar, Excluir e Fechar edição; a Situação de estoque não tem", async () => {
    await abrir();
    expect($("[data-editar-relatorio]")).toBeNull();
    rota.busca = "voltar=relatorios&aba=todos";
    await abrir({ deRelatorios: true });
    expect($("h1")!.textContent).toContain("Posição de estoque");
    await clicar($("[data-editar-relatorio]"));
    expect([...document.querySelectorAll("[data-barra-edicao] button")].map((b) => b.textContent!.trim())).toEqual(["Fechar edição", "Salvar"]);
    // Os filtros continuam à mão durante a edição
    expect($("[data-abas-estoque]")!.closest("[inert]")).toBeNull();
    await clicar($("[data-fechar-edicao]"));
    expect([$("[data-barra-edicao]"), !!$("[data-editar-relatorio]")]).toEqual([null, true]);
  });

  it("Posição de estoque aberta por um personalizado: mostra o nome, e Salvar grava os filtros de agora nele", async () => {
    rota.busca = "voltar=relatorios&personalizado=p1&editar=1";
    window.history.replaceState(null, "", "/estoque?voltar=relatorios&personalizado=p1&editar=1&situacao=abaixo");
    await abrir({ deRelatorios: true });
    expect($("[data-personalizado-aberto]")!.textContent).toBe("Personalizado: Estoque do depósito");
    await clicar($("[data-salvar-aberto]"));
    expect(enviados).toEqual([{ url: "/api/financeiro/relatorios/personalizados/p1", metodo: "PATCH", corpo: { url: "/estoque?voltar=relatorios&situacao=abaixo", periodoAtual: false } }]);
    expect($("[data-barra-edicao]")).toBeNull();
  });

  it("empresa sem produto: cadastrar o primeiro ou importar a planilha, só para quem cadastra", async () => {
    const vazia = { itens: [], total: 0, contagemAbas: { disponivel: 0, reservado: 0, esgotado: 0, todos: 0 } };
    await abrir(vazia);
    expect($("[data-cadastrar-produto]")?.textContent).toContain("Novo produto");
    expect($("[data-importar-vazio=produtos]")?.textContent).toContain("Importar produtos");
    await abrir({ ...vazia, podeCadastrar: false });
    expect($("[data-importar-vazio]")).toBeNull();
  });
});
