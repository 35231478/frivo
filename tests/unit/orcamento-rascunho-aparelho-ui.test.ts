// @vitest-environment happy-dom
/**
 * O ORÇAMENTO NÃO SALVO fica no aparelho (lib/orcamentos/rascunho-aparelho): o celular recarrega a página quando a pessoa
 * troca de aplicativo, e o que estava digitado se perdia.
 *  - a página recarregada volta com o cliente, os itens, o preço trocado, o desconto e os textos, com a faixa que diz isso;
 *  - salvar, descartar e sair da tela esquecem; o que a tela preenche sozinha não vira rascunho;
 *  - é de uma pessoa só, vale 7 dias e, na edição, só na mesma versão do orçamento.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { apagarRascunho, chaveDoRascunho, guardarRascunho, lerRascunho } from "@/lib/orcamentos/rascunho-aparelho";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: () => {}, back: vi.fn() }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));
const confirmar = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), confirmar }));

const BASE = {
  clientes: [{ id: "c1", nome: "Jussara Lima", nomeFantasia: null }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};
let root: Root | null = null;
let tabela: unknown = null;
const posts: any[] = [];

beforeAll(async () => { await import("@/components/forms/orcamento-form"); }, 120_000);
beforeEach(() => {
  localStorage.clear(); posts.length = 0; tabela = null; confirmar.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    if (metodo === "POST" && url === "/api/orcamentos") posts.push(JSON.parse(String(init.body)));
    const corpo = url.includes("/tabela-preco") ? tabela : metodo === "GET" ? [] : { id: "o1" };
    return new Response(JSON.stringify(corpo), { status: metodo === "POST" ? 201 : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await sair(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = (ms = 240) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const guardou = () => esperar(520);
async function montar(props: Record<string, unknown> = {}, usuarioId = "u1") {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  const caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), empresaId: "e1", usuarioId, children: createElement(OrcamentoForm as any, { mode: "novo", ...BASE, ...props }) })); });
  await esperar();
}
const sair = async () => { await act(async () => { root?.unmount(); }); root = null; };
/** A aba morre sem desmontar nada: o que estava guardado fica, e a página nova lê */
async function recarregar(props?: Record<string, unknown>, usuarioId?: string) {
  const antes = { ...localStorage } as Record<string, string>;
  await sair(); document.body.innerHTML = "";
  for (const [k, v] of Object.entries(antes)) localStorage.setItem(k, v);
  await montar(props, usuarioId);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | HTMLTextAreaElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
    el!.dispatchEvent(new Event("focusout", { bubbles: true }));
  });
  await esperar();
}
const prazo = () => $<HTMLInputElement>("input[placeholder^='Ex.: 5 dias']");
const unitario = () => $<HTMLInputElement>("[data-item-linha] input[aria-label='Valor unitário']");
const faixa = () => $("[data-rascunho-recuperado]");
async function preencher() {
  await digitar($("input[placeholder^='Pesquisar serviço']"), "Limpe");
  await clicar($("[data-opcao-catalogo]"));
  await digitar(unitario(), "450");
  await digitar(prazo(), "3 dias úteis");
}

describe("orçamento novo: o que não foi salvo volta", () => {
  it("a página recarregada volta com o cliente, o item, o preço trocado e o texto, e o salvar leva tudo", async () => {
    await montar({ clienteIdInicial: "c1" });
    await preencher();
    await guardou();
    await recarregar();
    expect(faixa()?.textContent).toContain("Edição não salva recuperada");
    expect(unitario()?.value).toBe("450,00");
    expect(prazo()?.value).toBe("3 dias úteis");
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await esperar();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ clienteId: "c1", prazoExecucao: "3 dias úteis", servicos: [{ catalogoId: "s1", valorUnitario: 450, valorTotal: 450 }] });
    // O número sugerido não é guardado: o servidor dá o próximo da sequência
    expect(posts[0]).not.toHaveProperty("codigo");
    expect(localStorage.length).toBe(0);
  });

  it("salvar sem sinal (24/12): espera e sai sozinho, uma vez, quando o sinal volta; mudar um campo desfaz a espera", async () => {
    const rede = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const enviar = async () => { await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(); };
    const voltar = async () => { rede.mockReturnValue(true); await act(async () => { window.dispatchEvent(new Event("online")); }); await esperar(); };
    await montar({ clienteIdInicial: "c1" });
    await preencher();
    await enviar();
    expect($("[data-esperando-sinal]")?.textContent).toContain("Sem conexão.");
    expect(posts).toEqual([]);
    await digitar(prazo(), "4 dias úteis");
    expect($("[data-esperando-sinal]")).toBeNull();
    await voltar();
    expect(posts).toEqual([]);
    rede.mockReturnValue(false);
    await enviar();
    await voltar();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ clienteId: "c1", prazoExecucao: "4 dias úteis" });
    expect($("[data-esperando-sinal]")).toBeNull();
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperar();
    expect(posts).toHaveLength(1);
    rede.mockRestore();
  });

  it("a página Sem conexão diz que o orçamento está guardado e abre sozinha quando o sinal volta", async () => {
    const recarregou = vi.fn();
    vi.spyOn(window.location, "reload").mockImplementation(recarregou);
    guardarRascunho(chaveDoRascunho("e1", "u1", "/orcamentos/novo"), null, { x: 1 });
    const { default: Pagina } = await import("@/app/offline/page");
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(Pagina)); });
    expect($("[data-orcamento-guardado]")?.textContent).toBe("O orçamento em edição está guardado neste aparelho.");
    window.dispatchEvent(new Event("online"));
    expect(recarregou).toHaveBeenCalledTimes(1);
  });

  it("trocar de aplicativo guarda na hora, sem esperar a pausa da digitação", async () => {
    await montar();
    await act(async () => {
      const el = prazo()!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "5 dias");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(localStorage.length).toBe(0);
    window.dispatchEvent(new Event("pagehide"));
    expect(localStorage.length).toBe(1);
  });

  it("o preço de tabela já trocado continua trocado depois que a tabela do cliente chega", async () => {
    tabela = { tabela: { id: "t1", nome: "Especial", ativo: true, itens: { s1: { valorFinal: 400 } } }, id: "t1", nome: "Especial", ativo: true, itens: { s1: { valorFinal: 400 } } };
    await montar({ clienteIdInicial: "c1" });
    await preencher();
    await guardou();
    await recarregar();
    expect(unitario()?.value).toBe("450,00");
  });

  it("só abrir e sair não deixa rascunho; sair depois de digitar também não", async () => {
    await montar({ clienteIdInicial: "c1" });
    await guardou();
    expect(localStorage.length).toBe(0);
    await digitar(prazo(), "3 dias úteis");
    await guardou();
    expect(localStorage.length).toBe(1);
    await sair();
    expect(localStorage.length).toBe(0);
  });

  it("Descartar edições pergunta e volta ao formulário em branco", async () => {
    await montar();
    await digitar(prazo(), "3 dias úteis");
    await guardou();
    await recarregar();
    await clicar(faixa()!.querySelector("button"));
    expect(confirmar).toHaveBeenCalledOnce();
    expect(faixa()).toBeNull();
    expect(prazo()?.value).toBe("");
    expect(localStorage.length).toBe(0);
  });

  it("depois de Descartar edições, sair não pergunta outra vez; mexeu de novo, volta a perguntar", async () => {
    const [{ ProtegerSaida, confirmarFecharSemSalvar }, { OrcamentoForm }] = await Promise.all([import("@/components/ui/proteger-saida"), import("@/components/forms/orcamento-form")]);
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const abrir = async () => {
      root = createRoot(document.body.appendChild(document.createElement("div")));
      await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), empresaId: "e1", usuarioId: "u1", children: createElement(ProtegerSaida, null, createElement(OrcamentoForm as any, { mode: "novo", ...BASE })) })); });
      await esperar();
    };
    await abrir();
    await digitar(prazo(), "3 dias úteis");
    await guardou();
    const antes = { ...localStorage } as Record<string, string>;
    await sair(); document.body.innerHTML = "";
    for (const [k, v] of Object.entries(antes)) localStorage.setItem(k, v);
    await abrir();
    // Recuperada e ainda não salva: o × pergunta
    expect(faixa()).toBeTruthy();
    expect(confirmarFecharSemSalvar(null)).not.toBeNull();
    await act(async () => { await Promise.resolve(); });
    await sair(); document.body.innerHTML = "";
    for (const [k, v] of Object.entries(antes)) localStorage.setItem(k, v);
    await abrir();
    await clicar(faixa()!.querySelector("button"));
    expect(prazo()?.value).toBe("");
    expect(confirmarFecharSemSalvar(null)).toBeNull();
    await digitar(prazo(), "5 dias");
    expect(confirmarFecharSemSalvar(null)).not.toBeNull();
  });

  it("no mesmo aparelho, outra pessoa não vê o rascunho", async () => {
    await montar();
    await digitar(prazo(), "3 dias úteis");
    await guardou();
    await recarregar({}, "u2");
    expect(faixa()).toBeNull();
    expect(prazo()?.value).toBe("");
  });
});

describe("a validade do rascunho", () => {
  const chave = chaveDoRascunho("e1", "u1", "/orcamentos/o1/editar")!;
  it("vale 7 dias e só na mesma versão do orçamento; sem pessoa ou empresa, não guarda", () => {
    guardarRascunho(chave, "v1", { nome: "A" }, 1000);
    expect(lerRascunho(chave, "v1", 2000)?.dados).toEqual({ nome: "A" });
    expect(lerRascunho(chave, "v2", 2000)).toBeNull();
    expect(lerRascunho(chave, "v1", 2000)).toBeNull();
    guardarRascunho(chave, "v1", { nome: "A" }, 1000);
    expect(lerRascunho(chave, "v1", 1000 + 7 * 86_400_000)).toBeNull();
    expect(chaveDoRascunho("e1", undefined, "/x")).toBeNull();
    apagarRascunho(null);
  });
  it("o aparelho sem espaço ou sem acesso não derruba a tela", () => {
    const quebrado = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("cheio"); }, removeItem: () => { throw new Error("x"); } };
    expect(() => guardarRascunho(chave, null, {}, 1, quebrado)).not.toThrow();
    expect(lerRascunho(chave, null, 1, quebrado)).toBeNull();
    expect(() => apagarRascunho(chave, quebrado)).not.toThrow();
  });
});
