// @vitest-environment happy-dom
/**
 * FRIVO IA, Fase 3 (Entrega B) — o editor do orçamento aberto por "Levar ao orçamento", num DOM de verdade:
 *  - as linhas da lista entram no fim das tabelas (depois das que o orçamento já tem), com o quadro da origem;
 *  - a do cadastro tem o preço padrão; a fora do cadastro entra sem preço, marcada, e o quadro conta as sem preço;
 *  - o serviço do cadastro com composição traz os materiais, como na busca;
 *  - salvar grava as linhas pelo PUT do orçamento e SÓ DEPOIS marca como levadas as que ficaram;
 *  - "Tirar estas linhas" tira todas; salvar então não marca nada; o salvar que falha não marca nada;
 *  - os textos da tela não falam de IA.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/o1/editar", useSearchParams: () => new URLSearchParams("documentos=1"),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const INICIAL = {
  id: "o1", nome: "Climatização da clínica", clienteId: "c1", validadeEm: "2026-12-31", descontoServicos: 0, tipoDescontoServicos: "VALOR",
  descontoProdutos: 0, tipoDescontoProdutos: "VALOR", issAliquota: 0, ordensServicoIds: [], produtos: [],
  servicos: [{ id: "ja1", catalogoId: null, descricao: "Visita técnica", quantidade: 1, valorUnitario: 200 }],
};
const BASE = {
  mode: "editar",
  clientes: [{ id: "c1", nome: "Clínica Exemplo Ltda", nomeFantasia: "Clínica Exemplo" }],
  catalogoServicos: [{ id: "sInst", nome: "Instalação de split", descricao: null, unidade: "UN", valorPadrao: 650, temMateriais: true }],
  catalogoProdutos: [{ id: "p12", nome: "Split Hi-Wall 12000 BTUs", descricao: null, unidade: "UN", valorPadrao: 2890 }],
  tecnicos: [], termoTemplates: [], inicial: INICIAL,
  itensDosDocumentos: [
    { iaItemId: "i1", tabela: "PRODUTO", catalogoId: "p12", descricao: "4 un split 12000", quantidade: 4, origem: "Projeto executivo.pdf, p. 3" },
    { iaItemId: "i2", tabela: "PRODUTO", catalogoId: null, descricao: "Bomba de condensado mini", quantidade: 4, origem: "Projeto executivo.pdf, p. 5" },
    { iaItemId: "i3", tabela: "SERVICO", catalogoId: "sInst", descricao: "Instalação", quantidade: 4, origem: "Quantitativos.csv, linha 3" },
  ],
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = {
    "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null },
    "GET /api/orcamentos/materiais-padrao?servicoId=sInst": { status: 200, corpo: { materiais: [] } },
    "PUT /api/orcamentos/o1": { status: 200, corpo: { id: "o1" } },
    "POST /api/orcamentos/o1/ia/itens/levar": { status: 200, corpo: { levados: 3 } },
  };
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
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OrcamentoForm as any, { ...BASE, ...props }) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function salvar() {
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
  return {
    put: chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/orcamentos/o1")?.corpo,
    levar: chamadas.filter((c) => c.url === "/api/orcamentos/o1/ia/itens/levar"),
    ordem: chamadas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url}`),
  };
}

describe("editor aberto por Levar ao orçamento", () => {
  it("as linhas entram no fim das tabelas, com o quadro da origem; a fora do cadastro entra sem preço e marcada", async () => {
    await montar();
    const quadro = $("[data-itens-dos-documentos]")!;
    expect(quadro).toBeTruthy();
    expect(quadro.textContent).toContain("Dos documentos do orçamento");
    expect(quadro.textContent).toContain("Projeto executivo.pdf, p. 3");
    expect(quadro.textContent).toContain("no documento: 4 un split 12000");
    expect(quadro.textContent).toContain("Quantitativos.csv, linha 3");
    expect(quadro.textContent).toContain("1 linha está sem preço.");
    expect($$("[data-fora-do-cadastro]")).toHaveLength(1);
    expect(quadro.querySelector("[data-item-dos-documentos='i2'] [data-fora-do-cadastro]")).toBeTruthy();
    expect(quadro.textContent).not.toMatch(/\bIA\b|intelig/i);
    for (const t of quadro.querySelectorAll("p, span, button")) expect(t.textContent!.length).toBeLessThan(110);
    // o serviço do cadastro com composição busca os materiais, como ao escolher na busca
    expect(chamadas.some((c) => c.url.startsWith("/api/orcamentos/materiais-padrao?servicoId=sInst"))).toBe(true);
  });

  it("salvar grava as linhas pelo PUT e só depois marca como levadas", async () => {
    await montar();
    const r = await salvar();
    expect(r.put.servicos.map((s: any) => s.descricao)).toEqual(["Visita técnica", "Instalação de split"]);
    expect(r.put.servicos[1]).toMatchObject({ catalogoId: "sInst", quantidade: 4, valorUnitario: 650 });
    expect(r.put.produtos).toEqual([
      expect.objectContaining({ catalogoId: "p12", descricao: "Split Hi-Wall 12000 BTUs", quantidade: 4, valorUnitario: 2890 }),
      expect.objectContaining({ catalogoId: null, descricao: "Bomba de condensado mini", quantidade: 4, valorUnitario: 0 }),
    ]);
    // a marca da lista não vai no corpo do orçamento
    expect(JSON.stringify(r.put)).not.toContain("daLista");
    expect(r.levar).toHaveLength(1);
    expect(r.levar[0].corpo.ids.sort()).toEqual(["i1", "i2", "i3"]);
    expect(r.ordem.indexOf("PUT /api/orcamentos/o1")).toBeLessThan(r.ordem.indexOf("POST /api/orcamentos/o1/ia/itens/levar"));
  });

  it("Tirar estas linhas: saem todas, o que já estava fica, e salvar não marca nada", async () => {
    await montar();
    await clicar($("[data-tirar-dos-documentos]"));
    expect($("[data-itens-dos-documentos]")).toBeNull();
    const r = await salvar();
    expect(r.put.servicos.map((s: any) => s.descricao)).toEqual(["Visita técnica"]);
    expect(r.put.produtos).toEqual([]);
    expect(r.levar).toHaveLength(0);
  });

  it("o salvar que falha não marca nada; sem a lista, o editor fica como era", async () => {
    respostas["PUT /api/orcamentos/o1"] = { status: 400, corpo: { erro: "Não foi possível salvar. Tente de novo." } };
    await montar();
    expect((await salvar()).levar).toHaveLength(0);
    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    respostas["PUT /api/orcamentos/o1"] = { status: 200, corpo: { id: "o1" } };
    await montar({ itensDosDocumentos: undefined });
    expect($("[data-itens-dos-documentos]")).toBeNull();
    const r = await salvar();
    expect(r.put.servicos).toHaveLength(1);
    expect(r.levar).toHaveLength(0);
  });
});
