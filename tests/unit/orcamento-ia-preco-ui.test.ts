// @vitest-environment happy-dom
/**
 * FRIVO IA, Fase 3 (Entrega C) — o preço pelo custo na tela, num DOM de verdade:
 *  - com a permissão de custo: cada linha com o custo, a fonte e o preço; sem custo, "preço em branco" e o que falta;
 *    as horas do serviço e o km e as visitas do deslocamento salvam pelo PATCH; "Adicionar deslocamento" cria a linha;
 *  - sem a permissão (a resposta não traz o preço): a tela é a da Entrega B, sem horas nem deslocamento;
 *  - a configuração: o exemplo do preço, a soma alta trava o salvar, o PUT leva só os quatro números;
 *  - os textos não falam de IA, não passam de 110 caracteres, sem "você" nem "!".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let corpoGet: unknown;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const item = (id: string, x: Record<string, unknown> = {}) => ({
  id, tipo: "MATERIAL", descricao: `Linha ${id}`, unidade: "un", quantidade: 4, situacao: "SUGERIDO", documentoId: "d1", documentoNome: "Projeto.pdf",
  pagina: 3, trecho: null, origem: "Projeto.pdf, p. 3", cadastro: { id: `c${id}`, nome: `Cad ${id}`, unidade: "un", valorPadrao: 10 },
  candidatos: [], horas: null, km: null, ...x,
});
const COM_PRECO = {
  itens: [
    item("i1", { preco: { custoUnit: 100, fonte: "ESTOQUE", preco: 166.67, falta: null } }),
    item("i2", { preco: { custoUnit: null, fonte: null, preco: null, falta: "SEM_COMPRA" } }),
    item("i3", { tipo: "SERVICO", descricao: "Instalação de split", preco: { custoUnit: null, fonte: null, preco: null, falta: "SEM_HORAS" } }),
  ],
  preco: { config: { margemPct: 30, impostosPct: 10, custoKm: 1.5, custoVisita: 40, custoHora: null, kmVisita: null }, custoHora: 55.2, pessoas: 2 },
};
const DESLOC = item("d9", { tipo: "DESLOCAMENTO", descricao: "Deslocamento: 1 visita", quantidade: 1, cadastro: null, documentoId: null, documentoNome: null, pagina: null, origem: "Documento excluído",
  preco: { custoUnit: 40, fonte: "DESLOCAMENTO", preco: 66.67, falta: null } });

beforeEach(() => {
  chamadas.length = 0;
  corpoGet = COM_PRECO;
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    if (metodo === "PATCH") {
      const id = url.split("/").pop()!;
      const base = [...COM_PRECO.itens, DESLOC].find((i) => i.id === id)!;
      return new Response(JSON.stringify({ item: { ...base, ...corpo } }), { status: 200 });
    }
    if (url.endsWith("/deslocamento")) return new Response(JSON.stringify({ item: DESLOC }), { status: 200 });
    if (url.startsWith("/api/configuracoes/preco-custo")) return new Response(JSON.stringify({ config: corpo }), { status: 200 });
    return new Response(JSON.stringify(corpoGet), { status: 200 });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { el!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); el!.blur(); });
  await esperar();
}

async function montar(comp: "lista" | "config", props: Record<string, unknown> = {}) {
  const [{ ListaDosDocumentos }, { PrecoCustoConfig }, { PermissoesProvider }] = await Promise.all([
    import("@/components/orcamento/lista-dos-documentos"), import("@/components/config/preco-custo-config"), import("@/components/providers/permissoes-provider"),
  ]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const filho = comp === "lista"
    ? createElement(ListaDosDocumentos as any, { orcamentoId: "o1", podeEditar: true, podeLevar: true, disponivel: true, temDocumento: true, ...props })
    : createElement(PrecoCustoConfig as any, { inicial: { margemPct: 30, impostosPct: 10, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }, podeEditar: true, ...props });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: filho })); });
  await esperar();
}

function conferirTextos() {
  // A Dica (role="tooltip") pode ser longa; o texto solto na tela, não
  const solto = (el: Element) => !el.closest("[role=tooltip]") && !el.querySelector("[role=tooltip]");
  expect(document.body.textContent ?? "").not.toMatch(/\bIA\b|Anthropic|chave|você|!/i);
  for (const el of $$("p, span, button, label, a").filter(solto)) expect((el.textContent ?? "").length).toBeLessThan(110);
}

describe("lista com o preço pelo custo", () => {
  it("cada linha com custo, fonte e preço; sem custo, em branco e o que falta; o resumo com margem e hora", async () => {
    await montar("lista");
    const l1 = $("[data-linha-lista=i1] [data-preco-linha]")!;
    expect(l1.dataset.precoLinha).toBe("com-custo");
    expect(l1.textContent).toMatch(/Custo R\$\s*100,00\/un · custo médio do estoque · Preço R\$\s*166,67\/un/);
    const l2 = $("[data-linha-lista=i2] [data-preco-linha]")!;
    expect(l2.dataset.precoLinha).toBe("sem-custo");
    expect(l2.textContent).toMatch(/Sem custo, preço em branco.*Sem compra e sem custo informado no produto/);
    expect($("[data-resumo-preco]")!.textContent).toMatch(/margem 30%, impostos 10%, hora da equipe R\$\s*55,20/);
    expect($("[data-ajustar-preco]")!.getAttribute("href")).toContain("secao=orcamento");
    conferirTextos();
  });

  it("horas do serviço salvam pelo PATCH (vírgula vale); valor inválido não sai", async () => {
    await montar("lista");
    expect($("[data-linha-lista=i1] [data-campo-linha=horas]")).toBeNull();
    const horas = $<HTMLInputElement>("[data-linha-lista=i3] [data-campo-linha=horas]");
    await digitar(horas, "1,5");
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ url: "/api/orcamentos/o1/ia/itens/i3", corpo: { horas: 1.5 } });
    chamadas.length = 0;
    await digitar($<HTMLInputElement>("[data-linha-lista=i3] [data-campo-linha=horas]"), "-2");
    expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(false);
  });

  it("Adicionar deslocamento cria a linha; km e visitas salvam; o botão some com a linha na lista", async () => {
    await montar("lista");
    await clicar($("[data-adicionar-deslocamento]"));
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/orcamentos/o1/ia/itens/deslocamento")).toBe(true);
    expect($("[data-grupo-lista=DESLOCAMENTO] [data-linha-lista=d9]")).toBeTruthy();
    expect($("[data-adicionar-deslocamento]")).toBeNull();
    expect($("[data-linha-lista=d9] [data-cadastro-linha]")).toBeNull();
    expect($("[data-linha-lista=d9]")!.textContent).not.toContain("Documento excluído");
    await digitar($<HTMLInputElement>("[data-linha-lista=d9] [data-campo-linha=km]"), "120");
    expect(chamadas.filter((c) => c.metodo === "PATCH").pop()!.corpo).toEqual({ km: 120 });
    await digitar($<HTMLInputElement>("[data-linha-lista=d9] [data-campo-linha=visitas]"), "3");
    expect(chamadas.filter((c) => c.metodo === "PATCH").pop()!.corpo).toEqual({ quantidade: 3 });
    conferirTextos();
  });

  it("sem a permissão de custo (a resposta sem preço): a tela da Entrega B", async () => {
    corpoGet = { itens: COM_PRECO.itens.map((i) => { const { preco: _p, ...resto } = i as typeof i & { preco?: unknown }; return resto; }) };
    await montar("lista");
    expect($$("[data-preco-linha]")).toHaveLength(0);
    expect($("[data-resumo-preco]")).toBeNull();
    expect($("[data-campo-linha=horas]")).toBeNull();
    expect($("[data-adicionar-deslocamento]")).toBeNull();
  });

  it("quem só vê não preenche horas nem cria deslocamento", async () => {
    await montar("lista", { podeEditar: false });
    expect($<HTMLInputElement>("[data-campo-linha=horas]")!.disabled).toBe(true);
    expect($("[data-adicionar-deslocamento]")).toBeNull();
  });
});

describe("configuração do preço pelo custo", () => {
  it("mostra o exemplo, trava a soma alta e salva só os quatro números", async () => {
    await montar("config");
    expect($("[data-exemplo-preco]")!.textContent).toMatch(/custo de R\$\s*100,00 vira preço de R\$\s*166,67/);
    await digitar($<HTMLInputElement>("[data-margem-padrao]"), "90");
    expect($<HTMLButtonElement>("[data-salvar-preco-custo]")!.disabled).toBe(true);
    await digitar($<HTMLInputElement>("[data-margem-padrao]"), "25,5");
    await digitar($<HTMLInputElement>("[data-custo-km]"), "1,80");
    await clicar($("[data-salvar-preco-custo]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/configuracoes/preco-custo");
    expect(put.corpo).toEqual({ margemPct: 25.5, impostosPct: 10, custoKm: 1.8, custoVisita: null, custoHora: null, kmVisita: null, antes: { margemPct: 30, impostosPct: 10, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null } });
    conferirTextos();
  });

  it("sem gerenciar: só leitura, sem o botão", async () => {
    await montar("config", { podeEditar: false });
    expect($("[data-salvar-preco-custo]")).toBeNull();
  });
});
