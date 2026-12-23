// @vitest-environment happy-dom
/** App do gestor no celular (5): Ordenar e Selecionar a página nos cartões, Tela cheia nos relatórios que faltavam */
import { readFileSync } from "node:fs";
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams("") }));

const ler = (c: string) => readFileSync(c, "utf8");
const FIN = "components/financeiro/";
let root: Root | null = null;
let caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); document.body.innerHTML = ""; });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
async function montar(el: ReactNode) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el as any); });
}
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); };

const COLUNAS = [
  { id: "vencimento", titulo: "Vencimento", ordenar: "vencimento" },
  { id: "total", titulo: "Total (R$)", ordenar: "total", obrigatoria: true },
  { id: "categoria", titulo: "Categoria" },
  { id: "numero", titulo: "Nº", ordenar: "numero", oculta: true },
];

async function lista({ fora = false, onOrdenar = vi.fn(), ids = ["a", "b"] } = {}) {
  const { SelecaoLinhasProvider, CheckboxSelecao, CheckboxSelecaoPagina } = await import("@/components/listagem/selecao-linhas");
  const { TabelaPro } = await import("@/components/listagem/tabela-pro");
  const { LugarBarraCartoes } = await import("@/components/listagem/barra-cartoes");
  const colunas = [{ id: "sel", titulo: "Selecionar a página", fixa: true, cabecalho: h(CheckboxSelecaoPagina) }, ...COLUNAS];
  const cartoes = h("ul", { "data-cartoes": "" }, ids.map((id) => h("li", { key: id }, h(CheckboxSelecao, { id }))));
  const tabela = h(TabelaPro, { tela: "teste", colunas, linhas: ids.map((id) => ({ id, celulas: {} })), ordenacao: { ativa: "vencimento", dir: "desc", onOrdenar }, ...(!fora && { cartoes }) } as any);
  await montar(h(SelecaoLinhasProvider, { idsPagina: ids, children: fora ? h("div", null, h(LugarBarraCartoes, { tela: "teste" }), cartoes, tabela) : tabela }));
  return onOrdenar;
}

describe("barra dos cartões: o que o cabeçalho da tabela faz, no celular", () => {
  it.each([false, true])("Ordenar lista as colunas à vista que ordenam e chama a mesma regra da tabela (cartões fora da tabela: %s)", async (fora) => {
    const onOrdenar = await lista({ fora });
    expect($$("[data-barra-cartoes]")).toHaveLength(1);
    // Acima dos cartões
    expect($("[data-barra-cartoes]")!.compareDocumentPosition($("[data-cartoes]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await clicar($("[data-ordenar-cartoes]"));
    expect($$('[role="menuitem"]').map((i) => i.textContent)).toEqual(["Vencimento, ordem decrescente", "Total (R$)"]);
    await clicar($('[data-item="ordem-total"]'));
    expect(onOrdenar).toHaveBeenCalledWith("total");
  });

  it("Selecionar a página marca e desmarca todos, pela caixa ou pelo texto", async () => {
    await lista();
    const marcados = () => $$("[data-cartoes] [data-selecao-linha]").filter((i) => (i as HTMLInputElement).checked).length;
    await clicar($("[data-selecionar-pagina] > span"));
    expect(marcados()).toBe(2);
    await clicar($("[data-selecionar-pagina] input"));
    expect(marcados()).toBe(0);
  });

  it("sem linhas, sem barra", async () => {
    await lista({ ids: [] });
    expect($("[data-barra-cartoes]")).toBeNull();
  });

  it.each([
    [`${FIN}contas-receber-view.tsx`, "TELA_TABELA_RECEBER"], [`${FIN}contas-pagar-view.tsx`, "TELA_TABELA_PAGAR"], ["components/fiscal/notas-central.tsx", "notas-fiscais"],
    ["components/ordens/ordens-lista-client.tsx", "ordens"], ["components/contratos/contratos-lista-client.tsx", "contratos"], ["app/(dashboard)/clientes/page.tsx", "clientes"],
    ["app/(dashboard)/orcamentos/page.tsx", "orcamentos"], ["components/cadastros/cadastro-padrao.tsx", "cadastro-"],
  ])("%s: o lugar da barra tem o mesmo nome da tabela", (arquivo, tela) => {
    const s = ler(arquivo);
    const lugar = /<LugarBarraCartoes tela=(\{`[^`]*`\}|\{\w+\}|"[^"]*")/.exec(s)?.[1];
    expect(lugar).toContain(tela);
    expect(s.replace(/<LugarBarraCartoes[^>]*>/g, "")).toContain(`tela=${lugar}`);
  });

  it.each(["equipamentos", "veiculos", "colaboradores"])("%s: a barra usa as colunas da tabela", (n) => {
    expect(ler(`app/(dashboard)/${n}/${n}-lista-client.tsx`)).toMatch(/<BarraCartoes colunas=[^\n]*\.\.\.COLUNAS\]\}/);
  });
});

describe("relatórios: Tela cheia e textos inteiros no celular", () => {
  it.each([["centros-analise", 2], ["margem", 2], ["vendas-vendedores", 1], ["situacao-contratos", 1], ["situacao-orcamentos", 2], ["baixas", 2]] as const)("%s: cada tabela no quadro comum", (tela, n) => {
    const s = ler(`${FIN}${tela}-view.tsx`);
    expect(s.match(/useQuadroRelatorio\(\{/g)).toHaveLength(n);
    for (const parte of ["cartao", "barra", "rolagem"]) expect(s.match(new RegExp(`\\{(\\.\\.\\.)?\\w+\\.${parte}\\}`, "g"))).toHaveLength(n);
    expect(s).not.toContain('className="overflow-x-auto"');
  });

  it("Situação dos orçamentos: a primeira coluna do resumo fica presa", () => {
    expect(ler(`${FIN}situacao-orcamentos-view.tsx`)).toMatch(/max-lg:sticky max-lg:left-0[^"]*"[^>]*>Etapa</);
  });

  it("Margem: o aviso do mês a mês aparece no celular", () => {
    const aviso = /<p[^>]*data-aviso-linha>/.exec(ler(`${FIN}margem-view.tsx`))![0];
    expect(aviso).not.toContain("hidden");
  });

  it.each([
    [`${FIN}analise-categorias-view.tsx`, /"([^"]*)" title=\{i\.nome\}/], [`${FIN}despesas-duplicadas.tsx`, /"([^"]*)" title=\{c\.descricao\}/],
    [`${FIN}despesas-duplicadas.tsx`, /"([^"]*)" data-grupo-fornecedor/], [`${FIN}situacao-contratos-view.tsx`, /"([^"]*)">\{l\.cliente\}/],
    ["components/listagem/periodo-cards.tsx", /<p className="([^"]*)">\{rotulo\}/], ["app/(dashboard)/financeiro/custo-pessoal/page.tsx", /"([^"]*)">\{l\.funcao\} · \{REGIME/],
  ])("%s: o texto não corta no celular", (arquivo, re) => {
    const classe = re.exec(ler(arquivo))![1];
    expect(classe.split(" ")).not.toContain("truncate");
  });

  it("a situação da atividade, o status da despesa e o % do cliente aparecem no celular", () => {
    expect(/<span className="([^"]*)"\s+data-situacao/.exec(ler("components/dashboard/operacao-dia.tsx"))![1]).not.toContain("hidden");
    for (const d of ["data-conta-status", "data-conta-conferida"]) expect(new RegExp(`"([^"]*)" ${d}`).exec(ler(`${FIN}despesas-duplicadas.tsx`))![1]).not.toContain("hidden");
    expect(ler(`${FIN}inadimplentes-view.tsx`)).toMatch(/data-percentual-cartao>\{c\.percentual/);
  });
});

describe("Salvar filtros no título do relatório (Retenções, DRE, Margem e outros)", () => {
  it("no celular tem a própria linha e não quebra; o título e a estrela ficam juntos", async () => {
    const { TituloComEstrela } = await import("@/components/financeiro/estrela-relatorio");
    await montar(h(TituloComEstrela, { id: "retencoes", nome: "Retenções na fonte", children: h("h1", null, "Retenções na fonte") }));
    const caixaTitulo = $("[data-titulo-relatorio=retencoes]")!;
    const botao = $("[data-abrir-salvar-personalizado]")!;
    expect(caixaTitulo.className).toContain("max-sm:flex-wrap");
    expect(caixaTitulo.firstElementChild!.className).toContain("max-sm:basis-full");
    expect(caixaTitulo.firstElementChild!.querySelector("h1, [data-favoritar-relatorio]")).not.toBeNull();
    expect(caixaTitulo.firstElementChild!.contains(botao)).toBe(false);
    expect(botao.className).toContain("whitespace-nowrap");
    expect(botao.className).toContain("max-sm:min-h-11");
  });
});
