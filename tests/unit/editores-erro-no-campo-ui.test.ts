// @vitest-environment happy-dom
/**
 * Editores próprios dos cadastros: o que falta aparece de uma vez, em cada campo, com foco no primeiro (o padrão de
 * components/ui/formulario-erros). Antes, uma faixa no topo da janela dizia um problema por vez, longe do campo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(""),
}));

let root: Root | null = null;
let gravou: { url: string; corpo: any }[] = [];
let salvos: unknown[] = [];
let resposta: { status: number; corpo: unknown };
beforeEach(() => {
  gravou = []; salvos = []; resposta = { status: 200, corpo: { id: "x1", nome: "Novo", ativo: true } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const grava = (init?.method ?? "GET") !== "GET";
    if (grava) gravou.push({ url: String(url), corpo: JSON.parse(String(init!.body)) });
    return new Response(JSON.stringify(grava ? resposta.corpo : []), { status: grava ? resposta.status : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const campo = (n: string) => document.querySelector<HTMLElement>(`[data-campo-nome="${n}"]`);
const comErro = () => [...document.querySelectorAll("[data-campo-com-erro]")].map((e) => txt(e.querySelector("[id$='-erro']")));
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1)!;
const clicar = async (b: HTMLElement) => { await act(async () => { b.click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const focoEm = (n: string) => campo(n)!.contains(document.activeElement);

async function montar(modulo: () => Promise<any>, nome: string, props: Record<string, unknown> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const Editor = (await modulo())[nome];
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, {
      role: "ADMIN", permissoes: {},
      children: createElement(Editor, { item: null, copiaDe: null, aberto: true, onFechar: () => {}, onSalvo: (i: unknown) => salvos.push(i), ...props }),
    } as any));
  });
  await esperar();
}

const EDITORES: [string, () => Promise<any>, string, string][] = [
  ["tabela de preços", () => import("@/components/cadastros/editores/editor-tabela-preco"), "EditorTabelaPreco", "Informe o nome da tabela."],
  ["tipo de equipamento", () => import("@/components/cadastros/editores/editor-tipo-equipamento"), "EditorTipoEquipamento", "Informe o nome do equipamento."],
  ["perfil de acesso", () => import("@/components/cadastros/editores/editor-perfil"), "EditorPerfil", "Informe o nome do perfil."],
  ["modelo de encargos", () => import("@/components/cadastros/editores/editor-modelo-encargos"), "EditorModeloEncargos", "Informe o nome do modelo."],
];

describe("editores dos cadastros: erro no campo", () => {
  for (const [titulo, modulo, nome, msg] of EDITORES) {
    it(`${titulo}: sem nome, o campo acusa, ganha o foco e nada é gravado; digitar tira o erro`, async () => {
      await montar(modulo, nome);
      await clicar(nome === "EditorTabelaPreco" ? document.querySelector<HTMLElement>("[data-publicar-tabela]") ?? botao("Salvar") : botao("Salvar"));
      expect(comErro()).toEqual([msg]);
      expect(focoEm("nome")).toBe(true);
      expect(gravou).toEqual([]);
      await digitar(campo("nome")!.querySelector("input")!, "Exemplo");
      expect(comErro()).toEqual([]);
      expect(document.querySelector("[data-resumo-erros]")).toBeNull();
    });
  }

  it("nome recusado pelo servidor também aparece no campo", async () => {
    await montar(EDITORES[2][1], "EditorPerfil");
    await digitar(campo("nome")!.querySelector("input")!, "Repetido");
    resposta = { status: 409, corpo: { erro: "Já existe um perfil com esse nome.", campos: { nome: "Já existe um perfil com esse nome." } } };
    await clicar(botao("Salvar"));
    expect(comErro()).toEqual(["Já existe um perfil com esse nome."]);
    expect(salvos).toEqual([]);
  });

  it("etapas com prazo: nome e etapas faltando aparecem juntos; a etapa sem nome acusa nela", async () => {
    await montar(() => import("@/components/cadastros/editores/editor-modelo-prazo"), "EditorModeloPrazo");
    await clicar(botao("Salvar"));
    expect(comErro()).toEqual(["Informe o nome do modelo.", "Adicione ao menos uma etapa."]);
    expect(focoEm("nome")).toBe(true);
    await digitar(campo("nome")!.querySelector("input")!, "Garantia");
    await clicar(botao("Adicionar etapa"));
    expect(comErro()).toEqual([]);
    await clicar(botao("Salvar"));
    expect(comErro()).toEqual(["Informe o nome da etapa."]);
    expect(gravou).toEqual([]);
    // Excluir a etapa com erro leva o erro junto
    await clicar(document.querySelector<HTMLElement>('[aria-label="Excluir etapa"]')!);
    expect(document.querySelector("[data-resumo-erros]")).toBeNull();
  });

  it("encargos: cada linha acusa o seu; a linha toda vazia não conta", async () => {
    await montar(EDITORES[3][1], "EditorModeloEncargos");
    await digitar(campo("nome")!.querySelector("input")!, "CLT");
    await digitar(campo("percentual-0")!.querySelector("input")!, "150");
    await clicar(botao("Salvar"));
    expect(comErro()).toEqual(["Informe o nome do encargo.", "De 0 a 100."]);
    await digitar(campo("nome-0")!.querySelector("input")!, "FGTS");
    await digitar(campo("percentual-0")!.querySelector("input")!, "8");
    await clicar(botao("Adicionar encargo"));
    await clicar(botao("Salvar"));
    expect(gravou[0].corpo.itens).toEqual([{ nome: "FGTS", percentual: "8" }]);
    expect(salvos.length).toBe(1);
  });

  it("modelo de documento: nome e texto de uma vez; usar o exemplo tira os dois erros", async () => {
    await montar(() => import("@/components/cadastros/editores/editor-modelo-documento"), "EditorModeloDocumento");
    await clicar(botao("Salvar"));
    expect(comErro()).toEqual(["Dê um nome ao modelo.", "Escreva o texto do documento."]);
    expect(gravou).toEqual([]);
    await clicar(botao("Usar o exemplo"));
    expect(comErro()).toEqual([]);
    await clicar(botao("Salvar"));
    expect(gravou.length).toBe(1);
  });

  it("kit sem produto na empresa: o seletor oferece criar o produto, e o criado fica escolhido na linha", async () => {
    const { ItensDoKitSecao } = await import("@/components/produtos/itens-do-kit");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { permissoesTotais } = await import("@/lib/permissoes");
    const mudou: Record<string, string> = {};
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement(PermissoesProvider, {
        role: "ADMIN", permissoes: permissoesTotais(),
        children: createElement(ItensDoKitSecao as any, { item: null, valores: {}, mudar: (k: string, v: string) => { mudou[k] = v; }, bloqueado: () => false, campos: [] }),
      } as any));
    });
    await esperar();
    await clicar(document.querySelector<HTMLElement>("[data-item-kit] button")!);
    const novo = [...document.querySelectorAll<HTMLElement>("button, [role=option]")].find((b) => txt(b).includes("Novo produto"))!;
    await clicar(novo);
    resposta = { status: 201, corpo: { id: "p9", nome: "Tubo de cobre", ativo: true, valorPadrao: 12, unidade: "m" } };
    await digitar([...document.querySelectorAll('[role="dialog"]')].at(-1)!.querySelector("input")!, "Tubo de cobre");
    await clicar([...document.querySelectorAll("button")].filter((b) => /^(Salvar|Cadastrar|Criar)/.test(txt(b))).at(-1)!);
    expect(gravou.map((g) => g.url)).toEqual(["/api/cadastros/produtos"]);
    expect(JSON.parse(mudou.itensKit)[0].produtoId).toBe("p9");
    expect(txt(document.querySelector("[data-total-item]"))).toContain("12,00");
  });
});
