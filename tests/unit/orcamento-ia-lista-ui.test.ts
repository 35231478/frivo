// @vitest-environment happy-dom
/**
 * FRIVO IA, Fase 3 (Entrega B) — o quadro "Materiais e serviços" do painel, num DOM de verdade:
 *  - abre a lista guardada; agrupa materiais e serviços; cada linha com quantidade, origem e o item do cadastro;
 *  - trocar o item (ou deixar fora do cadastro) e descartar vão pelo PATCH; a descartada volta;
 *  - montar de novo pede confirmação quando há linhas não levadas; a resposta cortada avisa;
 *  - "Levar ao orçamento" só em rascunho e com permissão; abre o editor com ?documentos=1;
 *  - "Cadastrar" cria o item pelo cadastro rápido e o usa na linha;
 *  - quem só vê não monta, não ajusta e não leva; os textos não falam de IA nem passam de 110 caracteres.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const item = (id: string, x: Record<string, unknown> = {}) => ({
  id, tipo: "MATERIAL", descricao: `Linha ${id}`, unidade: "un", quantidade: 4, situacao: "SUGERIDO", documentoId: "d1", documentoNome: "Projeto.pdf",
  pagina: 3, trecho: null, origem: "Projeto.pdf, p. 3", cadastro: null, candidatos: [], ...x,
});
const LISTA = [
  item("i1", { descricao: "Split hi-wall 12.000 BTU/h", cadastro: { id: "p12", nome: "Split Hi-Wall 12000", unidade: "un", valorPadrao: 2890 },
    candidatos: [{ id: "p12", nome: "Split Hi-Wall 12000", unidade: "un", nota: 0.9 }, { id: "p18", nome: "Split Hi-Wall 18000", unidade: "un", nota: 0.6 }] }),
  item("i2", { descricao: "Bomba de condensado mini", quantidade: 2.5 }),
  item("i3", { tipo: "SERVICO", descricao: "Instalação de split", origem: "Quantitativos.csv, linha 3", cadastro: { id: "sI", nome: "Instalação", unidade: "un", valorPadrao: 650 }, candidatos: [{ id: "sI", nome: "Instalação", unidade: "un", nota: 0.8 }] }),
  item("i4", { situacao: "LEVADO" }),
  item("i5", { situacao: "DESCARTADO", descricao: "Andaime" }),
];

beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/orcamentos/o1/ia/itens": { status: 200, corpo: { itens: LISTA } } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    if (metodo === "PATCH") {
      const id = url.split("/").pop()!;
      const base = LISTA.find((i) => i.id === id)!;
      const r = respostas[`PATCH ${url}`];
      if (r) return new Response(JSON.stringify(r.corpo), { status: r.status });
      const cad = corpo.cadastroId === undefined ? base.cadastro : corpo.cadastroId ? { id: corpo.cadastroId, nome: `Cad ${corpo.cadastroId}`, unidade: "un", valorPadrao: null } : null;
      return new Response(JSON.stringify({ item: { ...base, ...(corpo.situacao ? { situacao: corpo.situacao } : {}), cadastro: cad } }), { status: 200 });
    }
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const [{ ListaDosDocumentos }, { PermissoesProvider }] = await Promise.all([import("@/components/orcamento/lista-dos-documentos"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ListaDosDocumentos as any, {
      orcamentoId: "o1", podeEditar: true, podeLevar: true, disponivel: true, temDocumento: true, ...props,
    }) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(sel: Element | null | undefined, v: string) {
  expect(sel).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v);
    sel!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}

describe("quadro Materiais e serviços", () => {
  it("abre a lista guardada, agrupada, com quantidade, origem e cadastro; levadas e descartadas à parte", async () => {
    await montar();
    expect($$("[data-grupo-lista]").map((g) => g.getAttribute("data-grupo-lista"))).toEqual(["MATERIAL", "SERVICO"]);
    expect($$("[data-linha-lista]").map((l) => l.getAttribute("data-linha-lista"))).toEqual(["i1", "i2", "i3"]);
    const bomba = $("[data-linha-lista='i2']")!;
    expect(bomba.textContent).toContain("2,5 un · Projeto.pdf, p. 3");
    // sem candidatos e sem cadastro: texto "Fora do cadastro" e o botão Cadastrar
    expect(bomba.querySelector("[data-cadastro-linha-texto]")!.textContent).toBe("Fora do cadastro");
    expect(bomba.querySelector("[data-cadastrar-linha]")).toBeTruthy();
    expect($<HTMLSelectElement>("[data-linha-lista='i1'] select")!.value).toBe("p12");
    expect($("[data-levadas-lista]")!.textContent).toContain("1 linha já está no orçamento.");
    expect($("[data-descartadas-lista]")!.textContent).toContain("1 descartada");
    expect($<HTMLAnchorElement>("[data-levar-ao-orcamento]")!.getAttribute("href")).toBe("/orcamentos/o1/editar?documentos=1");
    expect($("[data-levar-ao-orcamento]")!.textContent).toContain("Levar ao orçamento (3)");
    expect($("[data-lista-dos-documentos]")!.textContent).toContain("1 linha fora do cadastro entra sem preço.");
    const tudo = $("[data-lista-dos-documentos]")!;
    expect(tudo.textContent).not.toMatch(/\bIA\b|intelig/i);
    for (const t of tudo.querySelectorAll("p, button, a, summary")) expect(t.textContent!.length).toBeLessThan(110);
  });

  it("trocar o item, deixar fora do cadastro, descartar e voltar vão pelo PATCH", async () => {
    await montar();
    await escolher($("[data-linha-lista='i1'] select"), "p18");
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PATCH", url: "/api/orcamentos/o1/ia/itens/i1", corpo: { cadastroId: "p18" } });
    await escolher($("[data-linha-lista='i1'] select"), "");
    expect(chamadas.at(-1)!.corpo).toEqual({ cadastroId: null });
    await clicar($("[data-linha-lista='i3'] [data-descartar-linha]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/orcamentos/o1/ia/itens/i3", corpo: { situacao: "DESCARTADO" } });
    expect($("[data-linha-lista='i3']")).toBeNull();
    expect($("[data-descartadas-lista]")!.textContent).toContain("2 descartadas");
    await clicar($$("[data-descartadas-lista] li").find((l) => l.textContent?.includes("Andaime"))!.querySelector("[data-voltar-linha]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/orcamentos/o1/ia/itens/i5", corpo: { situacao: "SUGERIDO" } });
    // o erro do servidor aparece sem trocar a linha
    respostas["PATCH /api/orcamentos/o1/ia/itens/i2"] = { status: 400, corpo: { erro: "Escolha um item ativo do cadastro, disponível para este cliente." } };
    await clicar($("[data-linha-lista='i2'] [data-descartar-linha]"));
    expect($("[data-erro-lista]")!.textContent).toContain("Escolha um item ativo do cadastro");
    expect($("[data-linha-lista='i2']")).toBeTruthy();
  });

  it("montar de novo pede confirmação; a resposta cortada avisa; o erro não fala de IA", async () => {
    await montar();
    respostas["POST /api/orcamentos/o1/ia/itens"] = { status: 200, corpo: { itens: [item("n1")], cortada: true } };
    await clicar($("[data-montar-lista]"));
    expect(window.confirm).toHaveBeenCalled();
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(true);
    expect($$("[data-linha-lista]").map((l) => l.getAttribute("data-linha-lista"))).toEqual(["n1"]);
    expect($("[data-lista-cortada]")).toBeTruthy();

    (window.confirm as any).mockReturnValueOnce(false);
    chamadas.length = 0;
    await clicar($("[data-montar-lista]"));
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);

    respostas["POST /api/orcamentos/o1/ia/itens"] = { status: 503, corpo: { erro: "Perguntas indisponíveis no momento." } };
    await clicar($("[data-montar-lista]"));
    expect($("[data-erro-lista]")!.textContent).toContain("indisponíveis");
  });

  it("lista vazia: Montar a lista sem confirmação; sem documento fica desabilitado", async () => {
    respostas["GET /api/orcamentos/o1/ia/itens"] = { status: 200, corpo: { itens: [] } };
    await montar({ temDocumento: false });
    expect($<HTMLButtonElement>("[data-montar-lista]")!.disabled).toBe(true);
    expect($("[data-montar-lista]")!.textContent).toContain("Montar a lista");
    expect($("[data-levar-ao-orcamento]")).toBeNull();
  });

  it("fora do rascunho não leva (mostra o porquê); quem só vê não monta, não ajusta nem cadastra", async () => {
    await montar({ podeLevar: false, avisoLevar: "Só orçamento em rascunho recebe as linhas." });
    expect($("[data-levar-ao-orcamento]")).toBeNull();
    expect($("[data-aviso-levar]")!.textContent).toBe("Só orçamento em rascunho recebe as linhas.");
    act(() => root.unmount()); caixa.remove();

    await montar({ podeEditar: false }, montarPermissoes({ orcamentos: ["visualizar"] }));
    expect($("[data-montar-lista]")).toBeNull();
    expect($("[data-descartar-linha]")).toBeNull();
    expect($("[data-cadastrar-linha]")).toBeNull();
    expect($("select")).toBeNull();
    expect($("[data-levar-ao-orcamento]")).toBeNull();
    expect($("[data-linha-lista='i1'] [data-cadastro-linha-texto]")!.textContent).toBe("No cadastro: Split Hi-Wall 12000");
  });

  it("Cadastrar: o cadastro rápido vem com o nome e a unidade da linha, cria o produto e o usa na linha", async () => {
    respostas["POST /api/produtos"] = { status: 201, corpo: { id: "pNovo", nome: "Bomba de condensado mini" } };
    await montar();
    await clicar($("[data-linha-lista='i2'] [data-cadastrar-linha]"));
    const nome = $$<HTMLInputElement>("input").find((i) => i.value === "Bomba de condensado mini");
    expect(nome).toBeTruthy();
    expect($$<HTMLInputElement>("input").some((i) => i.value === "un")).toBe(true);
    await clicar($$("button").find((b) => b.textContent?.includes("Salvar e usar nesta linha")));
    expect(chamadas.find((c) => c.url === "/api/produtos")!.corpo).toMatchObject({ nome: "Bomba de condensado mini", unidade: "un" });
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PATCH", url: "/api/orcamentos/o1/ia/itens/i2", corpo: { cadastroId: "pNovo" } });
  });
});
