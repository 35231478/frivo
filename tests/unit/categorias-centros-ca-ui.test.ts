// @vitest-environment happy-dom
/**
 * Categorias, categorias padrão e centros de custo no desenho do Conta Azul (auditoria de 23/12), num DOM de verdade:
 *  - os grupos abrem fechados; o Cadastrar só tem as duas categorias; o grupo nasce de "Aparecer dentro da categoria";
 *  - excluir a categoria em uso pede a nova e manda "Alterar e excluir"; a padrão de operação só avisa;
 *  - categorias padrão: as do Conta Azul primeiro, ⓘ em cada uma, aviso da DRE, raio na sugestão e a seta que volta a ela;
 *  - centros: três blocos com o número, "Ações ▾" com Editar, Excluir e Inativar, e o cadastro em tela cheia com Código.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { textoDoUso } from "@/components/cadastros/telas/centros-custo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/financeiro/categorias", useSearchParams: () => new URLSearchParams() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/avisos", () => ({ toast, confirmar: vi.fn(async () => true) }));

const cat = (id: string, nome: string, x: object = {}) => ({ id, nome, tipo: "RECEITA", grupo: false, grupoId: "g1", codigo: null, cor: null, ativo: true, ...x });
const ITENS = [
  cat("g1", "Receitas de serviços", { grupo: true, grupoId: null, codigo: "3.01" }), cat("c1", "Limpeza"), cat("c2", "Instalação"), cat("c3", "Juros recebidos"), cat("c4", "Livre"),
];
let root: Root; let el: HTMLElement;
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
let operacoes: string[] = [];
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const esperar = (ms = 10) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const clicar = async (s: string) => { const e = $(s); expect(e, s).not.toBeNull(); await act(async () => { e!.click(); }); await esperar(); };

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  pedidos = []; operacoes = []; toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url), metodo = init?.method ?? "GET";
    if (metodo !== "GET") pedidos.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const ok = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
    if (u.endsWith("/excluir")) return metodo === "POST" ? ok({ nova: "Instalação", movidos: {} }) : ok({ operacoes, uso: { contasReceber: 3, contasPagar: 0, recorrenciasPagar: 0, notasCompra: 0, fornecedores: 0, despesasCampo: 0, contratos: 1, recorrenciasReceber: 0, padroes: operacoes.length, automacoes: 0 } });
    if (u === "/api/categorias-financeiras/padrao") return ok({ padroes: {} });
    if (u === "/api/categorias-financeiras/plano" && metodo === "POST") return ok({ ...cat("g9", "Locações", { grupo: true, grupoId: null, codigo: "3.09" }) }, 201);
    if (u.startsWith("/api/categorias-financeiras/plano")) return ok({ itens: ITENS, uso: {}, usadas: ["c1"] });
    if (u.startsWith("/api/cadastros/centros-custo")) return ok({ itens: [
      { id: "k1", codigo: "10", nome: "Operacional", ativo: true, uso: { receitas: 3, despesas: 1, contratos: 2 } }, { id: "k2", codigo: null, nome: "Frota", ativo: true, uso: { receitas: 0, despesas: 0, contratos: 0 } },
    ], total: 2, pagina: 1, porPagina: 25, contagens: { ativos: 2, inativos: 5, todos: 7 } });
    return ok({});
  }));
  el = document.createElement("div"); document.body.appendChild(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

async function montar(C: ComponentType<any>, props: object = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(el);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", children: createElement(C, props) })); });
  await esperar();
}
const categorias = async (props?: object) => montar((await import("@/components/financeiro/plano-categorias")).PlanoCategorias, props);

describe("Categorias financeiras", () => {
  it("266, 267 e 268: Cadastrar com as duas categorias; grupos fechados que abrem no clique; abas em blocos", async () => {
    await categorias();
    expect($$("[data-abas-em-bloco] [role=tab]").map((e) => e.textContent)).toEqual(["Categorias de receita", "Categorias de despesa"]);
    expect($('[data-categoria="c1"]')).toBeNull();
    await clicar('[data-alternar-grupo="g1"]');
    expect($('[data-categoria="c1"]')).not.toBeNull();
    await clicar("[data-cadastrar]");
    expect($$("[data-menu-acoes] [role=menuitem]").map((e) => e.textContent)).toEqual(["Categoria de receita", "Categoria de despesa"]);
    expect($("[data-completar-plano]")).not.toBeNull();
  }, 60_000);

  it("271: a categoria em uso pede a nova; sem escolher não grava; escolhida, manda para onde vão os lançamentos", async () => {
    await categorias();
    await clicar('[data-alternar-grupo="g1"]');
    await clicar('[data-excluir="c1"]');
    expect($("[data-uso-categoria]")!.textContent).toBe("3 contas a receber, 1 contrato");
    await clicar("[data-alterar-e-excluir]");
    expect(pedidos).toHaveLength(0);
    expect($("[data-erro-excluir]")!.textContent).toContain("nova categoria");
    await clicar("[data-excluir-em-uso] [data-busca-select]");
    expect($('[data-opcao="c1"]')).toBeNull();
    await clicar('[data-opcao="c2"]');
    await clicar("[data-alterar-e-excluir]");
    expect(pedidos).toEqual([{ url: "/api/categorias-financeiras/plano/c1/excluir", metodo: "POST", corpo: { novaId: "c2" } }]);
    expect(toast).toHaveBeenCalledWith("Categoria excluída. Os lançamentos passaram para Instalação.");
    expect($("[data-excluir-em-uso]")).toBeNull();
  }, 60_000);

  it("272: a padrão de uma operação só avisa e abre Configurar categorias financeiras padrão", async () => {
    operacoes = ["Juros recebidos"];
    await categorias();
    await clicar('[data-alternar-grupo="g1"]');
    await clicar('[data-excluir="c1"]');
    expect($("[data-aviso-padrao]")!.textContent).toContain("Juros recebidos");
    expect($("[data-alterar-e-excluir]")).toBeNull();
    await clicar("[data-abrir-padrao]");
    expect($("[data-categorias-padrao]")).not.toBeNull();
  }, 60_000);

  it("273, 274 e 275: Descrição, Aparecer dentro da categoria com busca e grupo novo; a cor fica no campo do nome", async () => {
    await categorias();
    await clicar('[data-novo-no-grupo="g1"]');
    const form = $("[data-form-categoria]")!;
    expect([...form.querySelectorAll("label")].map((l) => l.textContent?.replace("*", "").trim()).filter(Boolean)).toEqual(["Descrição", "Aparecer dentro da categoria"]);
    expect(form.querySelector('[data-campo="cor"]')).not.toBeNull();
    await clicar("[data-form-categoria] [data-busca-select]");
    expect($("[data-form-categoria] [data-campo-busca]")).not.toBeNull();
    expect($("[data-form-categoria] [data-acao-busca]")!.textContent).toContain("Novo grupo");
  }, 60_000);
});

describe("Categorias financeiras padrão", () => {
  it("277 a 281: ordem do Conta Azul, ⓘ em cada operação, aviso da DRE, raio na sugestão e a seta de volta", async () => {
    await categorias({ abrirPadrao: true });
    await esperar(30);
    const ops = $$("[data-operacao]").map((e) => e.dataset.operacao);
    expect(ops.slice(0, 3)).toEqual(["DESCONTOS_FINANCEIROS_OBTIDOS", "DESCONTOS_FINANCEIROS_CONCEDIDOS", "MULTAS_RECEBIDAS"]); // as que ninguém lê saíram da tela
    expect(ops.indexOf("CONTRATO")).toBeGreaterThan(ops.indexOf("TARIFAS"));
    expect($$("[data-operacao]").every((e) => e.querySelector("button[aria-label]:not([data-busca-select])"))).toBe(true);
    expect($("[data-aviso-dre] a")!.getAttribute("href")).toBe("/financeiro/relatorios/dre/configurar");
    const linha = '[data-operacao="JUROS_RECEBIDOS"]';
    expect($(`${linha} [data-sugerida]`)).not.toBeNull();
    await clicar(`${linha} [data-limpar-busca]`);
    expect($(`${linha} [data-sugerida]`)).toBeNull();
    expect($(`${linha} [data-valor-escolhido]`)).toBeNull();
    await clicar(`${linha} [data-voltar-sugestao]`);
    expect($(`${linha} [data-valor-escolhido]`)!.textContent).toBe("Juros recebidos");
  }, 60_000);
});

describe("Centros de custo", () => {
  const abrir = async () => montar((await import("@/components/cadastros/telas/centros-custo")).CentrosCustoTela);
  it("282, 284, 285 e 286: Código e Nome, blocos com o número, Ações com três itens e o uso completo", async () => {
    await abrir();
    expect($$("[data-abas-em-bloco] [data-aba]").map((e) => e.textContent)).toEqual(["Ativos2", "Inativos5", "Todos7"]);
    // Os blocos encostam na tabela: o Colunas fica no fim do cabeçalho (⊕), sem uma faixa só para ele no meio
    const colunas = $$("[data-colunas-menu]");
    expect(colunas).toHaveLength(1);
    expect(colunas[0].closest("thead")).not.toBeNull();
    const linha = $('[data-linha="k1"]')!;
    expect(linha.textContent).toContain("10");
    expect(linha.textContent).toContain("3 receitas, 1 despesa e 2 contratos");
    const botao = linha.querySelector('[data-acao="menu"]') as HTMLElement;
    expect(botao.textContent).toBe("Ações");
    await act(async () => { botao.click(); }); await esperar();
    expect($$("[data-menu-acoes] [role=menuitem]").map((e) => e.textContent)).toEqual(["Editar", "Excluir", "Inativar"]);
  }, 60_000);

  it("288 e 289: o cadastro abre em tela cheia, com Código e Nome, Cancelar e Salvar", async () => {
    await abrir();
    await clicar('[data-acao="novo-cadastro"]');
    expect($("[data-tela-cheia]")).not.toBeNull();
    expect($("[data-tela-cheia]")!.textContent).toContain("Informações gerais");
    expect($$("[data-tela-cheia] label").map((l) => l.textContent?.replace("*", "").trim())).toEqual(["Código", "Nome"]);
    expect($$("[data-rodape-janela] button").map((b) => b.textContent?.trim())).toEqual(["Cancelar", "Salvar", ""]);
    // A seta do Salvar tem "Salvar e criar outro"
    expect($("[data-rodape-janela] [data-salvar-mais]")).not.toBeNull();
  }, 60_000);

  it("o texto do uso", () => {
    expect(textoDoUso({ receitas: 0, despesas: 0, contratos: 0 })).toBe("—");
    expect(textoDoUso({ receitas: 1, despesas: 0, contratos: 0 })).toBe("1 receita");
  });
});
