// @vitest-environment happy-dom
/**
 * Frente F (item 4): a lista de produtos num DOM de verdade.
 *  - como no Conta Azul: "0 registros selecionados" e Ações em lote sempre à vista; botão Ações na linha; clique edita;
 *    tela cheia com Formato, código, quantidade e custo; Novo kit de produtos na setinha do Novo produto;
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
    // `antes` (o que a tela abriu, #2027) é da conferência de duas pessoas: tests/unit/config-ao-mesmo-tempo.test.ts
    const { antes: _aberto, ...lido } = typeof init.body === "string" && init.body ? JSON.parse(init.body) : ({} as any);
    const corpo = init.body ? lido : null;
    chamadas.push({ url: u.pathname, metodo, corpo });
    let r: unknown = {}; let status = 200;
    if (u.searchParams.get("sugestoes") === "1") r = { sugestoes: [] };
    else if (metodo === "GET" && u.pathname === "/api/cadastros/produtos" && u.searchParams.get("pagina")) r = { itens: PRODUTOS, total: 2, pagina: 1, porPagina: 50, contagens: { ativos: 2, inativos: 0, todos: 2 } };
    else if (metodo === "GET" && u.pathname.startsWith("/api/cadastros/")) r = [];
    else if (metodo === "PATCH") { if (corpo.sku === "REPETIDO") { r = { erro: "Código já usado." }; status = 409; } else r = { id: "p1", ...corpo }; }
    else if (metodo === "POST" && u.pathname === "/api/cadastros/produtos") r = { id: "novo", ...corpo, ativo: true };
    else if (metodo === "POST" && u.pathname === "/api/produtos/reajustes-preco") {
      const mudam = (corpo.ids as string[]).map((id) => { const p = PRODUTOS.find((x) => x.id === id)!; return { produtoId: id, nome: p.nome, codigo: p.codigo, antes: p.valorPadrao, depois: corpo.tipo === "INDIVIDUAL" ? p.valorPadrao : 90, custo: 60 }; });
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
    // Como no Conta Azul: o Clonar está no botão Ações da linha (e continua no registro aberto)
    expect(txt($('table [data-mais-acoes-registro="p1"]'))).toBe("Ações");
    await clicar($('table [data-mais-acoes-registro="p1"]'));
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
    // Só leitura: o menu fica com o que não grava, sem Editar, Inativar nem Excluir
    await clicar($('table [data-mais-acoes-registro="p1"]'));
    expect([...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map(txt)).toEqual(["Gerar etiqueta"]);
    expect(document.querySelector('button[aria-label="Editar Gás R410A"]')).toBeNull();
  });

  it("Salvar e criar outro: grava, avisa e o formulário fica aberto e limpo", async () => {
    await tela();
    await clicar($('[data-acao="novo-cadastro"]'));
    await digitar(campo("nome"), "Filtro de ar");
    // Cancelar à esquerda; Salvar e criar outro e Salvar à direita, os dois à vista
    expect([...$("[data-salvar-criar-outro]")!.parentElement!.querySelectorAll("button")].map(txt)).toEqual(["Cancelar", "Salvar e criar outro", "Salvar"]);
    await clicar($("[data-salvar-criar-outro]"));
    expect(gravacoes().filter((c) => c.url === "/api/cadastros/produtos")).toHaveLength(1);
    expect(gravacoes()[0].corpo.nome).toBe("Filtro de ar");
    expect($("[data-salvar-criar-outro]")).toBeTruthy();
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
  });  it("o índice do cadastro leva à seção e abre a que está recolhida", async () => {
    await tela();
    const editar = document.querySelector('button[aria-label="Editar Gás R410A"]');
    await clicar(editar);
    const secao = document.querySelector<HTMLDetailsElement>('[data-secao-formulario="Estoque"]')!;
    secao.open = false;
    await act(async () => { document.querySelector<HTMLButtonElement>('[data-ir-para="Estoque"]')!.click(); });
    expect(secao.open).toBe(true);
  });

});

describe("Conversão na compra e dados fiscais no cadastro", () => {
  const secao = (t: string) => document.querySelector<HTMLDetailsElement>(`[data-secao-formulario="${t}"]`);
  const abrir = async () => { await tela(); await clicar(document.querySelector('button[aria-label="Editar Capacitor 35uF"]')); };

  it("a conversão adicionada vai na gravação, com a quantidade em número", async () => {
    await abrir();
    await clicar($("[data-nova-conversao]"));
    await digitar($("[data-unidade-compra]"), "cx"); await digitar($("[data-fator-compra]"), "12,5");
    await clicar(botao("Salvar"));
    const p = gravacoes().find((c) => c.metodo === "PATCH");
    expect(JSON.parse(p!.corpo.conversoesCompra)).toEqual([{ fornecedorId: null, unidade: "cx", fator: 12.5 }]);
  });

  it("sem regra fiscal que alcance o produto, o aviso aparece; Regra do produto já abre preenchida", async () => {
    await abrir();
    expect(txt($("[data-regras-do-produto]"))).toContain("Nenhuma regra fiscal alcança este produto");
    await clicar($('[data-nova-regra="produto"]'));
    expect([...document.querySelectorAll<HTMLInputElement>('[data-campo-nome="nome"] input')].map((e) => e.value)).toContain("Capacitor 35uF");
  });

  it("fotos: a seção mostra quantas cabem", async () => {
    await abrir();
    expect(secao("Fotos")).toBeTruthy();
    expect(txt($("[data-secao-fotos]"))).toContain("0 de 5");
  });
});

describe("Etiqueta e preço em lote", () => {
  it("Etiqueta da linha e do lote abrem a impressão com os ids", async () => {
    await tela();
    await clicar($('table [data-mais-acoes-registro="p2"]'));
    await clicar($('[role="menu"] [data-etiqueta-linha="p2"]'));
    expect(vi.mocked(window.open).mock.calls[0][0]).toBe("/configuracoes/produtos/etiquetas?ids=p2");
    await clicar($('[data-selecao-linha="p1"]'));
    await clicar($('[data-selecao-linha="p2"]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-massa="etiqueta"]'));
    expect(vi.mocked(window.open).mock.calls[1][0]).toBe("/configuracoes/produtos/etiquetas?ids=p1,p2");
  });

  it("Atualizar preço de venda: prévia (diminuir vai negativo), aplicar e Desfazer", async () => {
    await tela();
    await clicar($('[data-selecao-linha="p1"]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-massa="atualizar-preco"]'));
    expect($("[data-form-reajuste]")).toBeTruthy();
    expect(($("[data-aplicar-reajuste]") as HTMLButtonElement).disabled).toBe(true);
    await digitar($("[data-reajuste-como]"), "MENOS_PCT");
    await digitar($("[data-reajuste-valor]"), "10");
    await pausa(450); await esperar();
    const previa = gravacoes().filter((c) => c.url === "/api/produtos/reajustes-preco" && c.corpo.previa);
    expect(previa.at(-1)?.corpo).toEqual({ ids: ["p1"], tipo: "PERCENTUAL", valor: -10, previa: true });
    expect(txt($('[data-previa-linha="p1"]'))).toMatch(/Gás R410A.*100,00/);
    expect(($('[data-novo-preco="p1"]') as HTMLInputElement).value).toBe("90,00");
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
    await clicar($("[data-acoes-lote]"));
    expect($('[data-acao-massa="etiqueta"]')).toBeTruthy();
    expect($('[data-acao-massa="atualizar-preco"]')).toBeNull();
  });
});

describe("Lista e cadastro como no Conta Azul", () => {
  it("a barra de seleção está sempre à vista, com Ações em lote desligado sem seleção", async () => {
    await tela();
    expect(txt($("[data-barra-fixa] [data-contagem]"))).toBe("0 registros selecionados");
    expect(($("[data-acoes-lote]") as HTMLButtonElement).disabled).toBe(true);
    // No celular ela só aparece com algo marcado
    expect($("[data-barra-fixa]")!.hasAttribute("data-sem-marcados")).toBe(true);
    await clicar($('[data-selecao-linha="p1"]'));
    expect($("[data-barra-fixa]")!.hasAttribute("data-sem-marcados")).toBe(false);
    expect(txt($("[data-barra-fixa] [data-contagem]"))).toBe("1 registro selecionado");
    expect(($("[data-acoes-lote]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("o cartão do celular tem dois dados por linha, todos à vista, e os três quadros cabem na largura", async () => {
    await tela();
    const cartao = $('[data-cartao="p1"] dl')!;
    expect(cartao.className).toContain("flex-wrap");
    expect([...cartao.querySelectorAll("dt")].map(txt)).toEqual(["SKU", "Formato", "Valor (R$)", "Estoque disponível"]);
    expect($("[data-faixa-quantidade] [data-cards]")!.className).not.toContain("min-w-max");
  });

  it("Ações da linha: na ordem do Conta Azul; o clique na linha abre para editar", async () => {
    await tela();
    await clicar($('table [data-mais-acoes-registro="p1"]'));
    expect([...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map(txt)).toEqual(["Ver saldo", "Adicionar entrada", "Clonar", "Gerar etiqueta", "Inativar", "Excluir"]);
    expect($('[data-item="ver-saldo"]')!.getAttribute("href")).toBe("/estoque/p1");
    expect($('[data-item="lancar-entrada"]')!.getAttribute("href")).toBe("/estoque/movimentacoes/nova?tipo=ENTRADA&produto=p1");
    await clicar($('[data-ver-cadastro="p2"]') ?? document.querySelector("table tbody tr:nth-child(2) td:nth-child(3)"));
    expect(campo("nome")!.value).toBe("Capacitor 35uF");
  });

  it("novo produto em tela cheia: Formato Simples, código, quantidade e custo vão na criação; trocar o formato tira o que não vale", async () => {
    await tela();
    await clicar($('[data-acao="novo-cadastro"]'));
    expect($('[data-tamanho-janela="cheia"]')).toBeTruthy();
    expect($('[data-escolher-formato="SIMPLES"]')!.getAttribute("aria-checked")).toBe("true");
    await digitar(campo("nome"), "Filtro");
    await digitar(campo("sku"), "FLT-1");
    await digitar($("[data-quantidade-inicial]"), "8");
    await digitar($("[data-custo-inicial]"), "12,50");
    await clicar($('[data-escolher-formato="KIT"]'));
    expect($("[data-quantidade-inicial]")).toBeNull();
    expect($("[data-secao-itens-kit]")).toBeTruthy();
    await clicar($('[data-escolher-formato="SIMPLES"]'));
    expect(($("[data-quantidade-inicial]") as HTMLInputElement).value).toBe("");
    await digitar($("[data-quantidade-inicial]"), "5");
    await clicar(botao("Salvar"));
    const post = gravacoes().find((c) => c.metodo === "POST" && c.url === "/api/cadastros/produtos")!;
    expect(post.corpo).toMatchObject({ nome: "Filtro", sku: "FLT-1", formato: "SIMPLES", quantidadeInicial: "5" });
    expect(post.corpo).not.toHaveProperty("custoInicial");
    expect(post.corpo).not.toHaveProperty("itensKit");
  });

  it("um botão cheio só no alto: Novo kit de produtos fica na setinha do Novo produto e já abre no formato Kit", async () => {
    await tela();
    expect($('[data-acao="novo-cadastro"]')).not.toBeNull();
    expect($('[data-acao="novo-kit"]')).toBeNull();
    await clicar($("[data-novo-opcoes]"));
    await clicar($('[data-acao="novo-kit"]'));
    expect($('[data-escolher-formato="KIT"]')!.getAttribute("aria-checked")).toBe("true");
    expect($("[data-estoque-inicial]")).toBeNull();
  });

  it("Kits de produtos: selecionar todos do filtro leva também o que a tela já filtra (só os kits)", async () => {
    const { SelecaoMassaProvider, useSelecaoMassa } = await import("@/components/acoes-massa/selecao");
    const Botao = () => createElement("button", { id: "todos", onClick: () => void selecao.current!.selecionarFiltro() });
    const selecao: { current: ReturnType<typeof useSelecaoMassa> | null } = { current: null };
    const Le = () => { selecao.current = useSelecaoMassa(); return createElement(Botao); };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(SelecaoMassaProvider, { entidade: "produtos", idsPagina: [], total: 9, filtroFixo: { formato: "KIT" }, children: createElement(Le) })); });
    await clicar($("#todos"));
    expect(chamadas.find((c) => c.url === "/api/acoes-massa")!.corpo).toMatchObject({ acao: "ids-do-filtro", filtro: "formato=KIT" });
  });

  it("Editar em planilha: abre as células, grava só o que mudou e a linha recusada continua com o motivo", async () => {
    await tela();
    await clicar($("[data-mais-acoes]"));
    await clicar($("[role=menu] [data-editar-na-lista]"));
    expect(($("[data-salvar-edicao]") as HTMLButtonElement).disabled).toBe(true);
    expect(($('[data-editar-celula="p2:valorPadrao"]') as HTMLInputElement).value).toBe("38,90");
    await digitar($('[data-editar-celula="p1:valorPadrao"]'), "120,00");
    await digitar($('[data-editar-celula="p2:sku"]'), "REPETIDO");
    expect(txt($("[data-barra-edicao]"))).toContain("2 registros alterados");
    await clicar($("[data-salvar-edicao]"));
    expect(gravacoes().filter((c) => c.metodo === "PATCH").map((c) => [c.url, c.corpo])).toEqual([
      ["/api/cadastros/produtos/p1", { valorPadrao: "120,00" }], ["/api/cadastros/produtos/p2", { sku: "REPETIDO" }],
    ]);
    expect(txt($('[data-erro-linha="p2"]'))).toBe("Código já usado.");
    expect($('[data-erro-linha="p1"]')).toBeNull();
    await clicar($("[data-cancelar-edicao]"));
    expect($("[data-editar-celula]")).toBeNull();
  });

  it("Atualizar preço: a margem e o preço de cada linha se acompanham, e o digitado vai na gravação", async () => {
    await tela();
    await clicar($('[data-selecao-linha="p1"]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-massa="atualizar-preco"]'));
    await pausa(20);
    await digitar($('[data-nova-margem="p1"]'), "50");
    expect(($('[data-novo-preco="p1"]') as HTMLInputElement).value).toBe("120,00");
    await digitar($('[data-novo-preco="p1"]'), "80,00");
    expect(($('[data-nova-margem="p1"]') as HTMLInputElement).value).toBe("25,0");
    await clicar($("[data-aplicar-reajuste]"));
    expect(gravacoes().filter((c) => c.url === "/api/produtos/reajustes-preco").at(-1)!.corpo).toMatchObject({ ids: ["p1"], tipo: "INDIVIDUAL", precos: { p1: 80 } });
  });
});

describe("Topo da lista e o campo Uso", () => {
  it("um botão cheio só, o de criar; Importar, Exportar, Editar em planilha e Imprimir em Mais opções", async () => {
    await tela();
    const topo = $("[data-topo-conta-azul]")!;
    const cheios = [...topo.querySelectorAll("a, button")].filter((b) => b.className.split(" ").includes("btn-primary"));
    // A setinha é parte do mesmo botão (Novo kit de produtos)
    expect(cheios.filter((b) => !b.hasAttribute("data-novo-opcoes")).map((b) => b.getAttribute("data-acao"))).toEqual(["novo-cadastro"]);
    for (const a of ["importar-planilha", "baixar-planilha", "imprimir-lista"]) expect(topo.querySelector(`[data-acao="${a}"]`)).toBeNull();
    const gatilho = topo.querySelector("[data-mais-acoes]")!;
    expect(gatilho.getAttribute("aria-label")).toBe("Mais opções");
    await clicar(gatilho);
    expect([...document.querySelectorAll("[role=menu] [role=menuitem]")].map(txt)).toEqual(["Importar", "Exportar", "Editar em planilha", "Etiquetas guardadas", "Reajustes de preço", "Imprimir"]);
  });

  it("no celular, sem Editar em planilha: a lista é de cartões", async () => {
    await tela();
    await clicar(document.querySelectorAll("[data-topo-conta-azul] [data-mais-acoes]")[1]);
    expect([...document.querySelectorAll("[role=menu] [role=menuitem]")].map(txt)).toEqual(["Importar", "Exportar", "Etiquetas guardadas", "Reajustes de preço", "Imprimir"]);
  });

  it("Uso: a lista mostra só o nome; a explicação fica na dica do campo", async () => {
    await tela();
    await clicar($('[data-acao="novo-cadastro"]'));
    const uso = campo("uso") as unknown as HTMLSelectElement;
    expect([...uso.options].map((o) => o.text)).toEqual(["Material", "Peça"]);
    expect(txt(document.querySelector('[data-form-cadastro] [data-campo-nome="uso"]'))).not.toContain("compressor");
    expect(txt(document.body)).toContain("Peça: vendida à parte, em linha própria (compressor");
  });
});
