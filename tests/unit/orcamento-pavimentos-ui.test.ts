// @vitest-environment happy-dom
/**
 * Pavimento e ambiente na tabela de itens do orçamento (components/orcamento/pavimentos), num DOM de verdade: o primeiro
 * pavimento recebe o que já foi digitado, o item novo entra no grupo escolhido, o subtotal acompanha, a linha troca de
 * grupo e o salvar manda pavimento, ambiente e posição. Sem pavimento, nada disso aparece nem vai. Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: nav.back }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

const avisos = vi.hoisted(() => ({ toast: vi.fn() as any }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [{ id: "p1", nome: "Capacitor 35uF", descricao: null, unidade: "UN", valorPadrao: 50 }],
  tecnicos: [], termoTemplates: [], clienteIdInicial: "c1",
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null }, "POST /api/orcamentos": { status: 201, corpo: { id: "o1" } } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown> = {}) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OrcamentoForm as any, { mode: "novo", ...BASE, ...props }) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (texto: string) => $$<HTMLButtonElement>("button").find((b) => b.textContent?.trim() === texto);
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function escolherOpcao(sel: Element | null | undefined, v: string) {
  expect(sel).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v);
    sel!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
async function adicionar(busca: string, nome: string) {
  await digitar($(`input[placeholder='${busca}']`), nome.slice(0, 5));
  await clicar($$("button").find((b) => b.textContent?.includes(nome)));
}
const linhas = () => $$("[data-item-linha]");
const campo = (linha: Element, c: string) => linha.querySelector<HTMLInputElement>(`[data-campo='${c}']`)!;
const valor = (dado: string) => $(`[data-valor='${dado}']`)?.textContent?.replace(/\s/g, " ");
async function salvar() {
  await digitar($("input[data-nome-orcamento]"), "Corretiva UTI");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
  return chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")?.corpo;
}


const BUSCA = "Pesquisar serviço ou produto por nome ou código...";
const titulos = () => $$("[data-titulo-grupo]").map((t) => [t.getAttribute("data-titulo-grupo"), t.querySelector<HTMLInputElement>("input")?.value ?? "Sem pavimento", t.querySelector("[data-subtotal-do-grupo]")?.textContent?.replace(/\s/g, " ")]);
const nomesNaTela = () => linhas().map((l) => l.querySelector<HTMLInputElement>("[aria-label='Descrição do item']")!.value);
async function renomear(de: string, para: string) {
  const i = $$<HTMLInputElement>("[data-nome-do-grupo]").find((x) => x.value === de);
  await digitar(i, para);
  await act(async () => { i!.focus(); i!.blur(); i!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
  await esperar();
}

describe("pavimentos nos itens do orçamento", () => {
  it("sem pavimento: só o botão; nada de título, de escolha, nem campo a mais no que se grava", async () => {
    await montar();
    await adicionar(BUSCA, "Limpeza de split");
    expect($$("[data-adicionar-pavimento]")).toHaveLength(1);
    expect($$("[data-titulo-grupo], [data-destino-do-item], [data-grupo-da-linha]")).toHaveLength(0);
    const corpo = await salvar();
    expect(Object.keys(corpo.servicos[0])).not.toEqual(expect.arrayContaining(["pavimento"]));
    expect(Object.keys(corpo.servicos[0])).not.toContain("ordem");
  });

  it("o primeiro recebe os itens já digitados; o segundo, os próximos; o salvar leva grupo e posição", async () => {
    await montar();
    await adicionar(BUSCA, "Limpeza de split");
    await clicar($("[data-adicionar-pavimento]"));
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 500,00"]]);
    // Produto no Térreo: entra depois do serviço; o ambiente novo recebe o próximo
    await clicar($("[data-adicionar-ambiente]"));
    await renomear("Ambiente 1", "Recepção");
    await adicionar(BUSCA, "Capacitor 35uF");
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 550,00"], ["ambiente", "Recepção", "R$ 50,00"]]);
    await clicar($("[data-adicionar-pavimento]"));
    expect(titulos().at(-1)).toEqual(["pavimento", "1º pavimento", "R$ 0,00"]);
    await adicionar(BUSCA, "Limpeza de split");
    await digitar(campo(linhas()[2], "quantidade"), "3");
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 550,00"], ["ambiente", "Recepção", "R$ 50,00"], ["pavimento", "1º pavimento", "R$ 1.500,00"]]);
    expect(nomesNaTela()).toEqual(["Limpeza de split", "Capacitor 35uF", "Limpeza de split"]);
    const corpo = await salvar();
    expect(corpo.servicos.map((s: any) => [s.pavimento, s.ambiente, s.ordem])).toEqual([["Térreo", null, 0], ["1º pavimento", null, 2]]);
    expect(corpo.produtos.map((s: any) => [s.pavimento, s.ambiente, s.ordem])).toEqual([["Térreo", "Recepção", 1]]);
  });

  it("troca o grupo de uma linha, renomeia e remove sem perder item", async () => {
    await montar();
    await adicionar(BUSCA, "Limpeza de split");
    await clicar($("[data-adicionar-pavimento]"));
    await clicar($("[data-adicionar-pavimento]"));
    await adicionar(BUSCA, "Capacitor 35uF");
    const escolha = () => linhas()[0].querySelector<HTMLSelectElement>("[data-grupo-da-linha] select")!;
    expect([...escolha().options].map((o) => o.textContent)).toEqual(["Térreo", "1º pavimento", "Sem pavimento"]);
    await escolherOpcao(escolha(), JSON.stringify(["1º pavimento", null]));
    // O Térreo ficou sem item: continua na tela, para receber outro
    expect(titulos()).toEqual([["pavimento", "1º pavimento", "R$ 550,00"], ["pavimento", "Térreo", "R$ 0,00"]]);
    await renomear("1º pavimento", "Cobertura");
    expect(titulos()[0]).toEqual(["pavimento", "Cobertura", "R$ 550,00"]);
    for (const nome of ["Cobertura", "Térreo"]) await clicar($(`[data-nome-grupo="${nome}"] [data-remover-grupo]`));
    expect(titulos()).toEqual([]);
    expect(nomesNaTela()).toEqual(["Limpeza de split", "Capacitor 35uF"]);
    expect(Object.keys((await salvar()).servicos[0])).not.toContain("pavimento");
  });

  it("pavimento antes do primeiro item: o título aparece e o item entra nele", async () => {
    await montar();
    await clicar($("[data-adicionar-pavimento]"));
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 0,00"]]);
    await adicionar(BUSCA, "Capacitor 35uF");
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 50,00"]]);
    expect((await salvar()).produtos[0]).toMatchObject({ pavimento: "Térreo", ambiente: null, ordem: 0 });
  });

  it("abre o gravado na ordem dos pavimentos, com serviço e produto juntos", async () => {
    const l = (id: string, descricao: string, valorUnitario: number, pavimento: string, ordem: number) => ({ id, catalogoId: null, descricao, quantidade: 1, valorUnitario, valorTotal: valorUnitario, observacao: null, pavimento, ambiente: null, ordem });
    await montar({ mode: "editar", inicial: { id: "o1", codigo: "ORC-1", status: "RASCUNHO", nome: "X", clienteId: "c1", validadeEm: "2026-12-31", descontoServicos: 0, tipoDescontoServicos: "VALOR", descontoProdutos: 0, tipoDescontoProdutos: "VALOR", issAliquota: 0, ordensServicoIds: [],
      servicos: [l("s1", "Instalação cobertura", 400, "Cobertura", 2)], produtos: [l("p1", "Split térreo", 1200, "Térreo", 0), l("p2", "Split cobertura", 1800, "Cobertura", 1)] } });
    expect(nomesNaTela()).toEqual(["Split térreo", "Split cobertura", "Instalação cobertura"]);
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 1.200,00"], ["pavimento", "Cobertura", "R$ 2.200,00"]]);
  });

  it("copiar repete os itens em um pavimento novo, com o nome aberto; Desfazer tira só os copiados", async () => {
    await montar();
    await adicionar(BUSCA, "Limpeza de split");
    await clicar($("[data-adicionar-pavimento]"));
    await clicar($("[data-adicionar-ambiente]"));
    await adicionar(BUSCA, "Capacitor 35uF");
    await clicar($("[data-copiar-pavimento]"));
    await clicar($("[data-item='copiar-novo']"));
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 550,00"], ["ambiente", "Ambiente 1", "R$ 50,00"], ["pavimento", "1º pavimento", "R$ 550,00"], ["ambiente", "Ambiente 1", "R$ 50,00"]]);
    expect(document.activeElement).toBe($("[data-nome-grupo='1º pavimento'] [data-nome-do-grupo]"));
    await clicar($("[data-copiar-pavimento='Térreo']"));
    await clicar($("[data-item='copiar-para']"));
    expect(titulos()[2]).toEqual(["pavimento", "1º pavimento", "R$ 1.100,00"]);
    const aviso = avisos.toast.mock.calls.at(-1)!;
    expect(aviso[0]).toBe("2 itens copiados para 1º pavimento.");
    await act(async () => aviso[2].onClick()); await esperar();
    expect(titulos()[2]).toEqual(["pavimento", "1º pavimento", "R$ 550,00"]);
    const corpo = await salvar();
    expect(corpo.servicos.map((x: any) => [x.pavimento, x.ordem])).toEqual([["Térreo", 0], ["1º pavimento", 2]]);
  });

  it("a alça muda a ordem pelas setas e pelo arraste, sem pavimento e entre pavimentos", async () => {
    await montar();
    await adicionar(BUSCA, "Limpeza de split");
    await adicionar(BUSCA, "Limpeza de split");
    const [a, b] = linhas().map((l) => l.dataset.linha!);
    const tecla = async (id: string, key: string) => { await act(async () => { $(`[data-linha='${id}'] [data-alca]`)!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); }); await esperar(); };
    const ordem = () => linhas().map((l) => l.dataset.linha);
    await tecla(b, "ArrowUp");
    expect(ordem()).toEqual([b, a]);
    await clicar($("[data-adicionar-pavimento]"));
    await clicar($("[data-adicionar-pavimento]"));
    // Arrasta a segunda linha para o título do 1º pavimento
    const alca = $(`[data-linha='${a}'] [data-alca]`)!;
    document.elementFromPoint = () => $("[data-nome-grupo='1º pavimento']");
    const ponteiro = (tipo: string, y: number) => act(async () => { (tipo === "pointerdown" ? alca : window).dispatchEvent(Object.assign(new MouseEvent(tipo, { bubbles: true, button: 0, clientX: 5, clientY: y }))); });
    await ponteiro("pointerdown", 10); await ponteiro("pointermove", 200);
    expect($("[data-cai='dentro']")).toBeTruthy();
    await ponteiro("pointerup", 200); await esperar();
    expect($("[data-cai]")).toBeNull();
    const corpo = await salvar();
    expect(corpo.servicos.map((x: any) => x.pavimento)).toEqual(["Térreo", "1º pavimento"]);
  });
});
