// @vitest-environment happy-dom
/**
 * Estoque E3.2 — as telas num DOM de verdade (happy-dom), API simulada:
 *  - Kits de produtos: moram na lista de Produtos; novo e edição com itens, valor por item e a soma no Valor de venda;
 *  - Serviço › seção "Materiais padrão": carrega a composição sem contar como mudança (salvar sem mexer não manda
 *    `materiais`); adicionar material/kit manda o JSON; o kit aparece aberto nos itens (kit vivo) × quantidade;
 *    override por linha; resumo do custo dos inclusos (só informativo); serviço sem composição = aviso neutro.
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

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const CAT_PECA = { id: "cPecas", nome: "Peças", comportamento: "VENDA_A_PARTE" };
const CAT_MAT = { id: "cMat", nome: "Materiais", comportamento: "INCLUSO_NO_SERVICO" };
const PRODUTOS = [
  { id: "p1", codigo: 1, nome: "Gás R410A", unidade: "kg", valorPadrao: "100", ativo: true, categoriaProdutoId: "cMat", categoriaProduto: CAT_MAT },
  { id: "p2", codigo: 2, nome: "Capacitor", unidade: "un", valorPadrao: "40", ativo: true, categoriaProdutoId: "cPecas", categoriaProduto: CAT_PECA },
  { id: "p3", codigo: 3, nome: "Suporte", unidade: "un", ativo: true, categoriaProdutoId: null, categoriaProduto: null },
];
const KITS = [
  { id: "k1", nome: "Kit instalação", descricao: null, ativo: true, _count: { servicoMateriais: 2 }, custoReferencia: { total: 25, semCusto: ["p3"] },
    itens: [{ produtoId: "p1", quantidade: "0.5", produto: PRODUTOS[0] }, { produtoId: "p3", quantidade: "2", produto: PRODUTOS[2] }] },
  { id: "k2", nome: "Kit vazio", descricao: null, ativo: true, _count: { servicoMateriais: 0 }, custoReferencia: { total: 0, semCusto: [] }, itens: [] },
];
const PRODUTO_KIT = { id: "pk1", codigo: 9, nome: "Kit instalação", unidade: "un", ativo: true, controlaEstoque: false, saldo: "0", valorPadrao: "300", categoriaProduto: null, _count: { variacoes: 0 }, kit: { id: "k1", itens: KITS[0].itens } };
const SERVICOS = [
  { id: "s1", codigo: "INST01", nome: "Instalação split", unidade: "un", valorPadrao: 350, ativo: true, _count: { materiais: 2 } },
  { id: "s2", codigo: "LIMP01", nome: "Limpeza", unidade: "un", valorPadrao: 150, ativo: true, _count: { materiais: 0 } },
];
const COMPOSICAO_S1 = [
  { produtoId: "p2", kitId: null, quantidade: "1", comportamento: null, produto: PRODUTOS[1], kit: null },
  { produtoId: null, kitId: "k1", quantidade: "2", comportamento: null, produto: null, kit: { id: "k1", nome: "Kit instalação", ativo: true, itens: KITS[0].itens } },
];
const CUSTOS = { p1: 50, p2: 30 };

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo
  // simulado e o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/config/telas/produtos"),
    () => import("@/components/config/telas/servicos"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; nav.qs = ""; nav.replace.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    // `antes` (o que a tela abriu, #2027) é da conferência de duas pessoas: tests/unit/config-ao-mesmo-tempo.test.ts
    const { antes: _aberto, ...lido } = init.body ? JSON.parse(String(init.body)) : ({} as any);
    const corpo = init.body ? lido : null;
    chamadas.push({ url, metodo, corpo });
    const u = new URL(url, "http://localhost");
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    const pagina = (itens: unknown[]) => json({ itens, total: itens.length, pagina: 1, porPagina: 50, contagens: { ativos: itens.length, inativos: 0, todos: itens.length } });
    if (u.pathname.startsWith("/api/preferencias/") || u.pathname === "/api/fiscal/apoio-servico") return json({ valor: null, cnaeEmpresa: null, issEmpresa: null, servicos: [] });
    if (u.pathname === "/api/estoque/custos") return json({ custos: CUSTOS });
    if (u.pathname === "/api/cadastros/produtos") {
      if (metodo === "POST") return json({ id: "pNovo", ...corpo, ativo: true }, 201);
      return u.searchParams.has("pagina") ? pagina(u.searchParams.get("formato") === "KIT" ? [PRODUTO_KIT] : PRODUTOS) : json([...PRODUTOS, PRODUTO_KIT]);
    }
    if (u.pathname === "/api/cadastros/produtos/pk1") return json({ ...PRODUTO_KIT, ...corpo });
    if (u.pathname === "/api/cadastros/categorias-produto") return json([CAT_PECA, CAT_MAT]);
    if (u.pathname === "/api/cadastros/kits-material") {
      if (metodo === "POST") return json({ id: "kNovo", ...corpo, ativo: true, itens: [] }, 201);
      return u.searchParams.has("pagina") ? pagina(KITS) : json(KITS);
    }
    if (u.pathname === "/api/cadastros/kits-material/k1") return metodo === "PATCH" ? json({ ...KITS[0], ...corpo }) : json(KITS[0]);
    if (u.pathname === "/api/cadastros/servicos") {
      if (metodo === "POST") return json({ id: "sNovo", ...corpo, ativo: true, _count: { materiais: 0 } }, 201);
      return u.searchParams.has("pagina") ? pagina(SERVICOS) : json(SERVICOS);
    }
    if (u.pathname === "/api/cadastros/servicos/s1") return metodo === "PATCH" ? json({ ...SERVICOS[0], ...corpo, materiais: COMPOSICAO_S1 }) : json({ ...SERVICOS[0], materiais: COMPOSICAO_S1 });
    if (u.pathname === "/api/cadastros/servicos/s2") return metodo === "PATCH" ? json({ ...SERVICOS[1], ...corpo, materiais: [] }) : json({ ...SERVICOS[1], materiais: [] });
    return json({ erro: `não mapeado: ${u.pathname}` }, 404);
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (rotulo: string | RegExp) => [...document.querySelectorAll("button")].find((b) => (typeof rotulo === "string" ? txt(b) === rotulo : rotulo.test(txt(b)))) ?? null;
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
const gravacoes = (entidade: string) => chamadas.filter((c) => c.url.startsWith(`/api/cadastros/${entidade}`) && (c.metodo === "POST" || c.metodo === "PATCH"));

describe("Kits de produtos (na lista de Produtos)", () => {
  const abrirKits = async () => {
    const { TelaProdutos } = await import("@/components/config/telas/produtos");
    await montar(createElement(TelaProdutos, { soKits: true }));
  };
  it("a entrada Kits de produtos pede só os kits, sem mostrar o filtro nem o Novo produto", async () => {
    await abrirKits();
    expect(chamadas.find((c) => c.url.includes("pagina="))!.url).toContain("formato=KIT");
    expect($("[data-acao=novo-kit]")).not.toBeNull();
    expect($("[data-acao=novo-cadastro]")).toBeNull();
    // Caçada V30: a tela dos kits não chama nada de produto; o campo de pesquisa é só "Pesquisar" em toda lista (#1791)
    expect($("input[placeholder]")!.getAttribute("placeholder")).toBe("Pesquisar");
  });

  it("novo kit: valor unitário e total por item, soma no Valor de venda até a pessoa digitar outro; kit não é oferecido como item", async () => {
    await abrirKits();
    await clicar($("[data-acao=novo-kit]"));
    expect($("[data-escolher-formato=KIT]")!.getAttribute("aria-checked")).toBe("true");
    expect($("[data-estoque-inicial]")).toBeNull(); // o kit não tem estoque próprio
    await clicar($("[data-acao=add-item-kit]"));
    expect($$("[data-item-kit]")).toHaveLength(2);
    const selects = $$("[data-item-kit] [name=produtoId]");
    const lista = await abrirBusca(selects[0], "produto do kit");
    expect(opcoesDaBusca(lista)).toEqual(["1 · Gás R410A", "2 · Capacitor", "3 · Suporte"]);
    await escolher(selects[0], "p1"); await digitar($$("[data-quantidade-item]")[0], "0,5");
    await escolher(selects[1], "p2"); await digitar($$("[data-quantidade-item]")[1], "2");
    // p1 100 × 0,5 = 50; p2 40 × 2 = 80
    expect($$("[data-total-item]").map(txt)).toEqual([expect.stringMatching(/50,00/), expect.stringMatching(/80,00/)]);
    expect($("[data-soma-kit]")!.getAttribute("data-soma-kit")).toBe("130");
    expect($("[data-custo-kit]")!.getAttribute("data-custo-kit")).toBe("85"); // 50 × 0,5 + 30 × 2
    expect($$("[data-item-kit] [data-comportamento]").map((e) => e.getAttribute("data-comportamento"))).toEqual(["INCLUSO_NO_SERVICO", "VENDA_A_PARTE"]);
    const venda = () => $<HTMLInputElement>('[data-campo-nome="valorPadrao"] input')!;
    expect(venda().value).toBe("130,00");
    await digitar($$("[data-valor-item]")[1], "35");
    expect(venda().value).toBe("120,00");
    await digitar(venda(), "110,00");
    await digitar($$("[data-quantidade-item]")[1], "1");
    expect(venda().value).toBe("110,00");
    await digitar($('input[placeholder^="Ex.: Fluido"]'), "Kit teste");
    await clicar(botao("Salvar"));
    const [g] = gravacoes("produtos");
    expect(g).toMatchObject({ metodo: "POST", corpo: { nome: "Kit teste", formato: "KIT", valorPadrao: "110,00" } });
    expect(JSON.parse(g.corpo.itensKit)).toEqual([{ produtoId: "p1", quantidade: 0.5, valorUnitario: null }, { produtoId: "p2", quantidade: 1, valorUnitario: 35 }]);
    expect(g.corpo).not.toHaveProperty("controlaEstoque");
  });

  it("editar: carrega os itens sem mudar o preço e só manda o que mudou", async () => {
    await abrirKits();
    await clicar($$('button[title="Editar Kit instalação"]')[0]);
    expect($("[data-formato-gravado]")!.getAttribute("data-formato-gravado")).toBe("KIT");
    expect($$("[data-item-kit]")).toHaveLength(2);
    await clicar($$('[data-item-kit] button[aria-label^="Remover"]')[1]);
    await clicar(botao("Salvar"));
    const [g] = gravacoes("produtos");
    expect(g).toMatchObject({ metodo: "PATCH", url: "/api/cadastros/produtos/pk1" });
    expect(Object.keys(g.corpo)).toEqual(["itensKit"]);
    expect(JSON.parse(g.corpo.itensKit)).toEqual([{ produtoId: "p1", quantidade: 0.5, valorUnitario: null }]);
  });
});

describe("Serviço › Materiais padrão", () => {
  const abrirServico = async (i: number) => {
    const { TelaServicos } = await import("@/components/config/telas/servicos");
    await montar(createElement(TelaServicos));
    await clicar($$('[data-linha] button[aria-label^="Editar"]')[i]);
    await esperar();
  };

  it("o cartão do serviço no celular: dois dados por linha, com o rótulo curto do valor; a tabela mantém o nome da coluna", async () => {
    const { TelaServicos } = await import("@/components/config/telas/servicos");
    await montar(createElement(TelaServicos));
    const dl = $('[data-cartao="s1"] dl')!;
    expect(dl.className).toContain("flex-wrap");
    expect([...dl.querySelectorAll("dt")].map((e) => e.textContent)).toEqual(["Código", "Tipo", "Custo (R$)", "Venda (R$)"]);
    const titulos = $$("table th").map((e) => e.textContent ?? "");
    for (const nome of ["Valor de custo (R$)", "Valor de venda (R$)"]) expect(titulos.some((x) => x.includes(nome)), nome).toBe(true);
  });

  it("lista: coluna Materiais (contagem); seção carrega a composição com o kit aberto × quantidade e o resumo do custo dos inclusos; salvar sem mexer NÃO manda `materiais`", async () => {
    await abrirServico(0);
    // Como no Conta Azul, a lista abre com menos colunas: Materiais fica no menu Colunas
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    expect(CADASTROS.servicos.colunas.find((c) => c.key === "materiais")).toMatchObject({ label: "Materiais", oculta: true });
    const secao = $("[data-secao-materiais]")!;
    expect(secao).not.toBeNull();
    expect(secao.getAttribute("data-linhas")).toBe("2");
    const linhas = $$("[data-linha-material]");
    expect(linhas.map((l) => l.getAttribute("data-linha-material"))).toEqual(["produto", "kit"]);
    // Produto solto: pela categoria (peça = venda à parte)
    expect($<HTMLSelectElement>('[data-linha-material=produto] select[name=comportamento]')!.value).toBe("");
    expect(txt($('[data-linha-material=produto] select[name=comportamento] option[value=""]'))).toBe("Pelo cadastro (Peça)") // "Orçamento E": vem do Uso do produto;
    expect(linhas[0].querySelector("[data-comportamento]")!.getAttribute("data-comportamento")).toBe("VENDA_A_PARTE");
    // Kit aberto: itens × 2 kits, com a pílula pela categoria de cada produto e o custo
    const itensKit = $$("[data-itens-do-kit] [data-kit-item]");
    expect(itensKit.map(txt)).toEqual([expect.stringMatching(/^Gás R410A 1 kg Material R\$\s?50,00$/), expect.stringMatching(/^Suporte 4 un Material sem custo de compra$/)]);
    // Resumo: inclusos = gás 1 kg × 50 = 50 (suporte sem custo); à parte = capacitor 1 × 30
    const resumo = $("[data-resumo-custo]")!;
    expect(resumo.getAttribute("data-inclusos")).toBe("50");
    expect(resumo.getAttribute("data-a-parte")).toBe("30");
    expect(txt(resumo)).toMatch(/Custo dos materiais inclusos: R\$\s?50,00/);
    expect(txt(resumo)).toMatch(/Peças cobradas à parte: R\$\s?30,00 \(1 item\)/);
    expect(txt(resumo)).toContain("1 produto sem custo de compra");
    expect(resumo.querySelector("[data-dica]")!.closest("button, a")).toBe(resumo.querySelector("[data-dica]")); // o ⓘ é o próprio botão, não está dentro de outro
    // Salvar sem mexer em nada: o formulário não manda `materiais` (nem fecha por "nada mudou" com a composição)
    await digitar($('input[value="Instalação split"]'), "Instalação split 12k");
    await clicar(botao("Salvar"));
    expect(gravacoes("servicos")).toEqual([{ url: "/api/cadastros/servicos/s1", metodo: "PATCH", corpo: { nome: "Instalação split 12k" } }]);
  });

  it("adicionar material e kit manda o JSON em `materiais`; override por linha; tirar linha; serviço novo sem composição manda materiais vazio", async () => {
    await abrirServico(1);
    expect($("[data-sem-materiais]")).not.toBeNull();
    expect($("[data-resumo-custo]")).toBeNull();
    await clicar($("[data-acao=add-material]"));
    await escolher($('[data-linha-material=produto] [name=produtoId]'), "p1");
    await digitar($('[data-linha-material=produto] [data-quantidade-material]'), "1,5");
    // comportamento é enum curto: continua <select> nativo
    await escolher($('[data-linha-material=produto] select[name=comportamento]'), "VENDA_A_PARTE");
    await clicar($("[data-acao=add-kit]"));
    const selKit = $('[data-linha-material=kit] [name=kitId]')!;
    expect(opcoesDaBusca(await abrirBusca(selKit, "kit"))).toEqual(["Kit instalação", "Kit vazio"]);
    await escolher(selKit, "k1");
    expect($$("[data-itens-do-kit] [data-kit-item]")).toHaveLength(2);
    // Resumo: o gás com override vira "à parte" (1,5 × 50 = 75); o kit × 1: gás 0,5 × 50 = 25 incluso
    const resumo = $("[data-resumo-custo]")!;
    expect(resumo.getAttribute("data-a-parte")).toBe("75");
    expect(resumo.getAttribute("data-inclusos")).toBe("25");
    await clicar(botao("Salvar"));
    const corpo = gravacoes("servicos").at(-1)!.corpo;
    expect(Object.keys(corpo)).toEqual(["materiais"]);
    expect(JSON.parse(corpo.materiais)).toEqual([
      { produtoId: "p1", kitId: null, quantidade: 1.5, comportamento: "VENDA_A_PARTE" },
      { produtoId: null, kitId: "k1", quantidade: 1, comportamento: null },
    ]);
    // Tirar as duas linhas e salvar manda [] (limpa a composição)
    await clicar($$('[data-linha] button[aria-label^="Editar"]')[1]);
    await esperar();
    await clicar($("[data-acao=add-material]"));
    await clicar($('[data-linha-material] button[aria-label^="Tirar"]'));
    expect($("[data-sem-materiais]")).not.toBeNull();
    await clicar(botao("Salvar"));
    expect(JSON.parse(gravacoes("servicos").at(-1)!.corpo.materiais)).toEqual([]);
    // Serviço novo sem mexer na seção: `materiais` vai vazio (o servidor entende como lista vazia)
    await clicar($("[data-acao=novo-cadastro]"));
    await digitar($('input[placeholder="Ex: Manutenção Preventiva"]'), "Higienização");
    await clicar(botao("Salvar"));
    expect(gravacoes("servicos").at(-1)).toMatchObject({ metodo: "POST", corpo: { nome: "Higienização", materiais: "" } });
  });
});
