// @vitest-environment happy-dom
/**
 * R4 (teste de campo 05/12): o campo "Ícone" do tipo de equipamento (Configurações › Tipos de equipamento), num DOM
 * de verdade (happy-dom), API simulada e dados fictícios:
 *  - aba Geral: "Ícone" com a escolha visual (Automático + os 8, um marcado); Automático mostra qual seria pelo tipo base;
 *  - escolher e salvar manda o ícone; voltar ao Automático manda null; tipo novo cria com o ícone;
 *  - a recusa da API aparece;
 *  - na lista dos tipos, o ícone ao lado do nome (o escolhido, ou o automático).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ICONES_EQUIPAMENTO, ICONES_NA_TELA } from "@/lib/equipamento/icones";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

type Resp = { status: number; corpo: unknown };
let raiz: Root | null = null;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, Resp | ((corpo: any) => Resp)> = {};

beforeEach(() => {
  chamadas.length = 0; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url: String(url), metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && String(url).startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r0 = chave ? respostas[chave] : { status: 200, corpo: String(url).startsWith("/api/formularios") || String(url).startsWith("/api/tipos-os") ? [] : {} };
    const r = typeof r0 === "function" ? r0(corpo) : r0;
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa);
});
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  raiz = createRoot(caixa);
  await act(async () => { raiz!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (re: RegExp) => $$("button").find((b) => re.test(texto(b)));
const marcado = () => $$("[data-escolha-icone] [role=radio]").filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.dataset.icone);

async function abrirEditor(item: Record<string, unknown> | null, onSalvo = vi.fn()) {
  const { EditorTipoEquipamento } = await import("@/components/cadastros/editores/editor-tipo-equipamento");
  await montar(createElement(EditorTipoEquipamento, { item: item as any, aberto: true, onFechar: () => {}, onSalvo }));
  return onSalvo;
}

describe("Tipos de equipamento › Geral › Ícone", () => {
  it("a escolha visual: Automático (com o ícone do tipo base) e os 8, cada um com o desenho e o nome; o salvo vem marcado", async () => {
    await abrirEditor({ id: "te1", nome: "Split fictício", chaveEnum: "AR_CONDICIONADO_SPLIT", icone: null, ativo: true });
    const grupo = $("[data-escolha-icone] [role=radiogroup]");
    expect(grupo?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(texto(document.getElementById(grupo!.getAttribute("aria-labelledby")!))).toBe("Ícone");
    const opcoes = $$("[data-escolha-icone] [role=radio]");
    expect(opcoes.map((b) => b.dataset.icone)).toEqual(["automatico", ...ICONES_NA_TELA]);
    expect(opcoes.slice(1).map((b) => texto(b))).toEqual(ICONES_NA_TELA.map((i) => ICONES_EQUIPAMENTO[i].nome));
    // Automático mostra o que seria pelo tipo base (split: hi-wall)
    expect(texto(opcoes[0])).toBe("AutomáticoSplit hi-wall"); // duas linhas no botão
    expect(opcoes[0].getAttribute("aria-label")).toBe("Automático, pelo tipo base: Split hi-wall");
    expect(opcoes[0].querySelector("svg")?.getAttribute("data-icone-equipamento")).toBe("hiwall");
    for (const b of opcoes.slice(1)) expect(b.querySelector("svg")?.getAttribute("data-icone-equipamento")).toBe(b.dataset.icone);
    expect(marcado()).toEqual(["automatico"]);
    expect(texto(document.body)).not.toMatch(/—|você/i);

    act(() => raiz!.unmount()); raiz = null;
    await abrirEditor({ id: "te2", nome: "Chiller fictício", chaveEnum: "CHILLER", icone: "cassete", ativo: true });
    expect(marcado()).toEqual(["cassete"]);
    expect($("[data-icone=automatico]")?.getAttribute("aria-label")).toBe("Automático, pelo tipo base: VRF / chiller");
  });

  it("escolher e salvar manda o ícone; voltar ao Automático manda null", async () => {
    respostas["PATCH /api/cadastros/tipos-equipamento/te1"] = (corpo) => ({ status: 200, corpo: { id: "te1", nome: "Split fictício", ativo: true, ...corpo } });
    const onSalvo = await abrirEditor({ id: "te1", nome: "Split fictício", chaveEnum: "AR_CONDICIONADO_SPLIT", icone: null, ativo: true });
    await clicar($("[data-icone=condensadora]"));
    expect(marcado()).toEqual(["condensadora"]);
    await clicar(botao(/^Salvar$/));
    const patch = chamadas.filter((c) => c.metodo === "PATCH");
    expect(patch.at(-1)).toMatchObject({ url: "/api/cadastros/tipos-equipamento/te1", corpo: { nome: "Split fictício", descricao: null, icone: "condensadora" } });
    expect(onSalvo).toHaveBeenLastCalledWith(expect.objectContaining({ icone: "condensadora" }));

    act(() => raiz!.unmount()); raiz = null;
    await abrirEditor({ id: "te1", nome: "Split fictício", chaveEnum: "AR_CONDICIONADO_SPLIT", icone: "condensadora", ativo: true });
    expect(marcado()).toEqual(["condensadora"]);
    await clicar($("[data-icone=automatico]"));
    expect(marcado()).toEqual(["automatico"]);
    await clicar(botao(/^Salvar$/));
    expect(chamadas.filter((c) => c.metodo === "PATCH").at(-1)!.corpo).toMatchObject({ icone: null });
  });

  it("tipo novo: cria com o ícone escolhido (Automático = genérico, sem tipo base)", async () => {
    respostas["POST /api/cadastros/tipos-equipamento"] = (corpo) => ({ status: 201, corpo: { id: "teNovo", ativo: true, ...corpo } });
    await abrirEditor(null);
    expect($("[data-icone=automatico]")?.getAttribute("aria-label")).toBe("Automático, pelo tipo base: Genérico");
    const nome = $<HTMLInputElement>("input[placeholder^='Ex: Split']")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nome, "Fancoil do hotel");
      nome.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar($("[data-icone=duto]"));
    await clicar(botao(/^Salvar$/));
    expect(chamadas.find((c) => c.metodo === "POST")).toMatchObject({ url: "/api/cadastros/tipos-equipamento", corpo: { nome: "Fancoil do hotel", icone: "duto" } });
  });

  it("a recusa da API aparece e o editor continua aberto com a escolha", async () => {
    respostas["PATCH /api/cadastros/tipos-equipamento/te1"] = { status: 400, corpo: { erro: "Ícone inválido." } };
    const onSalvo = await abrirEditor({ id: "te1", nome: "Split fictício", chaveEnum: "AR_CONDICIONADO_SPLIT", icone: null, ativo: true });
    await clicar($("[data-icone=vrf]"));
    await clicar(botao(/^Salvar$/));
    expect(texto($("[role=alert]"))).toBe("Ícone inválido.");
    expect(onSalvo).not.toHaveBeenCalled();
    expect(marcado()).toEqual(["vrf"]);
  });
});

describe("Tipos de equipamento › lista", () => {
  it("o ícone ao lado do nome: o escolhido ou o automático pelo tipo base", async () => {
    const itens = [
      { id: "t1", nome: "Split Hi-Wall (parede)", chaveEnum: "AR_CONDICIONADO_SPLIT", icone: null, descricao: null, ativo: true, _count: { equipamentos: 2, formTypeMappings: 0, checklistItens: 0 } },
      { id: "t2", nome: "Chiller", chaveEnum: "CHILLER", icone: "cassete", descricao: null, ativo: true, _count: { equipamentos: 0, formTypeMappings: 0, checklistItens: 0 } },
      { id: "t3", nome: "Bebedouro", chaveEnum: null, icone: "antigo-invalido", descricao: null, ativo: true, _count: { equipamentos: 0, formTypeMappings: 0, checklistItens: 0 } },
    ];
    respostas["GET /api/cadastros/tipos-equipamento"] = { status: 200, corpo: { itens, total: 3, pagina: 1, porPagina: 50, contagens: { ativos: 3, inativos: 0, todos: 3 } } };
    respostas["GET /api/preferencias/"] = { status: 200, corpo: { valor: null } };
    const { TiposEquipamentoTela } = await import("@/components/cadastros/telas/tipos-equipamento");
    await montar(createElement(TiposEquipamentoTela));
    for (let i = 0; i < 20 && !document.body.textContent?.includes("Bebedouro"); i++) await esperar();
    const iconeDe = (nome: string) => {
      const celula = $$("span").find((s) => s.querySelector(":scope > svg[data-icone-equipamento]") && texto(s).startsWith(nome));
      return celula?.querySelector("svg")?.getAttribute("data-icone-equipamento");
    };
    expect(iconeDe("Split Hi-Wall (parede)")).toBe("hiwall");
    expect(iconeDe("Chiller")).toBe("cassete");
    expect(iconeDe("Bebedouro")).toBe("generico");
    const svg = $("svg[data-icone-equipamento]")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("class")).toContain("text-acento");
  });
});
