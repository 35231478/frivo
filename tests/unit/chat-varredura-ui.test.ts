// @vitest-environment happy-dom
/**
 * VARREDURA DO CHAT — as correções das telas (happy-dom; o servidor simulado; dados fictícios):
 *  - transferir: o destino escolhido e o motivo não voltam ao começo quando a tela se atualiza;
 *  - o nome da conversa principal é o da empresa (chip e destino de transferir);
 *  - a lista que não carregou diz por quê e tem "Tentar de novo" (antes, "Carregando…" para sempre);
 *  - sem "OS › Visualizar", sem a chave "Pessoas | OS";
 *  - o sino com a tela aberta: o endereço novo abre a conversa certa;
 *  - "Outra OS": sem resultado, "Nenhuma OS encontrada."; recusada, o aviso;
 *  - o que se digita enquanto a mensagem sobe não some;
 *  - o menu da foto só oferece "Equipamento da foto" quando há equipamento.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const tempoReal = vi.hoisted(() => ({ ouvintes: [] as ((r: any) => void)[] }));
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@/components/chat/use-novidades", async () => {
  const React = await import("react");
  return {
    useNovidades: (_url: string, cb: (r: any) => void) => {
      const ref = React.useRef(cb);
      ref.current = cb;
      React.useEffect(() => {
        const o = (r: any) => ref.current(r);
        tempoReal.ouvintes.push(o);
        return () => { tempoReal.ouvintes = tempoReal.ouvintes.filter((x) => x !== o); };
      }, []);
    },
    avisarNovidades: vi.fn(),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
vi.mock("@/lib/ui/sino", () => ({ atualizarSino: vi.fn() }));

let root: Root | undefined;
let chamadas: { url: string; metodo: string }[] = [];
let respostas: Record<string, (() => Promise<Response> | Response) | { status: number; corpo: unknown }> = {};
beforeEach(() => {
  chamadas = []; respostas = {}; tempoReal.ouvintes = []; nav.replace.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    if (typeof r === "function") return r();
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function montar(el: React.ReactElement) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(el); });
  await esperar();
}
async function rerender(el: React.ReactElement) { await act(async () => { root!.render(el); }); await esperar(); }
async function clicar(el: Element | null) { expect(el, "o elemento existe").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
async function digitar(el: Element | null, valor: string) {
  const e = el as HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement;
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!;
  await act(async () => { set.call(e, valor); e.dispatchEvent(new Event(e instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
  await esperar();
}
const novidade = async (r: object) => { await act(async () => { for (const o of tempoReal.ouvintes) o(r); }); await esperar(); };

const HOJE = new Date().toISOString();
const msg = (over: Partial<ComentarioTela>): ComentarioTela => ({ id: "m", clientId: "m", texto: "Oi", autor: "Igor Exemplo", origem: "APP", criadoEm: HOJE, meu: false, ...over });
const PESSOAS = [{ usuarioId: "uI", tecnicoId: "tI", nome: "Igor Exemplo", avatar: null, naoLidas: 0, ultima: null }];
const LISTA = { pessoas: PESSOAS, naoLidas: 0, setores: [{ id: "s1", nome: "Financeiro", ativo: true, naoLidas: 0 }], destinos: [{ id: "s1", nome: "Financeiro" }, { id: "s2", nome: "RH" }], principal: "Central Gelo" };

async function tela(props: Record<string, unknown> = {}) {
  respostas["GET /api/conversas/pessoas"] = { status: 200, corpo: LISTA };
  respostas["GET /api/conversas/pessoas/uI"] = { status: 200, corpo: { pessoa: { usuarioId: "uI", nome: "Igor Exemplo", avatar: null }, mensagens: [msg({ id: "a", clientId: "a", texto: "Cheguei." })], osDoDia: [], osPadrao: null } };
  respostas["GET /api/conversas"] = { status: 200, corpo: { conversas: [], semConversa: [] } };
  const { ConversasEscritorio } = await import("@/components/chat/conversas-escritorio");
  const el = (p: Record<string, unknown>) => createElement(ConversasEscritorio, { osInicial: null, pessoaInicial: null, podeEscrever: true, podeConversas: true, podeEnviarConversas: true, ...p });
  await montar(el(props));
  return el;
}

describe("Conversas no escritório", () => {
  it("transferir: o destino e o motivo ficam quando a tela se atualiza (antes, voltavam ao 1º e o motivo sumia)", async () => {
    await tela({ pessoaInicial: "uI" });
    await clicar($$("button").find((b) => /Transferir/.test(txt(b)))!);
    const destino = $("[data-transferir-destino]") as HTMLSelectElement;
    expect([...destino.options].map((o) => o.textContent)).toEqual(["Financeiro", "RH"]);
    await digitar(destino, "s2");
    await digitar($("[data-transferir-motivo]"), "Assunto de férias");
    // o tempo real refaz a lista (as opções são outro array)
    await novidade({ marca: "2.0", mudou: true });
    expect(chamadas.filter((c) => c.url === "/api/conversas/pessoas").length).toBeGreaterThan(1);
    expect(($("[data-transferir-destino]") as HTMLSelectElement).value).toBe("s2");
    expect(($("[data-transferir-motivo]") as HTMLTextAreaElement).value).toBe("Assunto de férias");
  });

  it("o nome da conversa principal é o da empresa (o chip), não 'Escritório' fixo", async () => {
    await tela();
    expect(txt($("[data-setor-chip='principal']"))).toBe("Central Gelo");
  });

  it("a lista que não carregou diz por quê e tem 'Tentar de novo' (antes, 'Carregando…' para sempre)", async () => {
    await (async () => {
      respostas["GET /api/conversas/pessoas"] = () => Promise.reject(new Error("rede"));
      const { ConversasEscritorio } = await import("@/components/chat/conversas-escritorio");
      await montar(createElement(ConversasEscritorio, { osInicial: null, pessoaInicial: null, podeEscrever: true, podeConversas: true, podeEnviarConversas: true }));
    })();
    expect(txt($("[data-erro-lista]"))).toContain("Sem conexão: a lista não foi atualizada.");
    expect(document.body.textContent).not.toContain("Carregando…");
    respostas["GET /api/conversas/pessoas"] = { status: 200, corpo: LISTA };
    await clicar($("[data-erro-lista] [data-tentar-de-novo]"));
    expect($("[data-erro-lista]")).toBeNull();
    expect($$("[data-pessoa-item]").map((e) => e.getAttribute("data-pessoa-item"))).toEqual(["uI"]);
  });

  it("a conversa que não carregou (sem rede) diz isso, não 'Nenhuma mensagem ainda'", async () => {
    respostas["GET /api/conversas/pessoas/uI"] = () => Promise.reject(new TypeError("Failed to fetch"));
    const { ConversaEscritorio } = await import("@/components/chat/conversa-escritorio");
    await montar(createElement(ConversaEscritorio, { alvo: { tipo: "pessoa", usuarioId: "uI" }, podeEscrever: true }));
    expect(document.body.textContent).toContain("Sem conexão: a conversa não foi carregada. Tente de novo em instantes.");
    expect(document.body.textContent).not.toContain("Nenhuma mensagem ainda");
  });

  it("sem 'OS › Visualizar': sem a chave 'Pessoas | OS' (a visão por OS pede essa permissão)", async () => {
    await tela({ podeVerOs: false });
    expect($("[data-visao-chave]")).toBeNull();
    const el = await tela({ podeVerOs: true });
    void el;
    expect($$("[data-visao-chave]").length).toBe(2);
  });

  it("o sino com a tela aberta: o endereço novo (?pessoa=) abre a conversa certa (antes, ficava na de antes)", async () => {
    const el = await tela();
    expect($("[data-nenhuma-aberta]")).toBeTruthy();
    await rerender(el({ pessoaInicial: "uI" }));
    expect($("[data-nenhuma-aberta]")).toBeNull();
    expect(chamadas.some((c) => c.url === "/api/conversas/pessoas/uI")).toBe(true);
    // o ícone do topo (sem conversa no endereço) volta à lista
    await rerender(el({ pessoaInicial: null }));
    expect($("[data-nenhuma-aberta]")).toBeTruthy();
  });
});

describe("as peças da conversa", () => {
  it("'Outra OS': sem resultado diz 'Nenhuma OS encontrada.'; recusada, 'Não foi possível pesquisar.'", async () => {
    const { SeletorOs } = await import("@/components/chat/seletor-os");
    let buscar = vi.fn(async () => [] as any[]);
    await montar(createElement(SeletorOs, { opcoes: [], valor: null, onValor: () => {}, buscar }));
    await clicar($("[data-outra-os]"));
    await digitar($("[data-busca-os-texto]"), "OS-9");
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    await esperar();
    expect(txt($("[data-busca-os-resultado]"))).toBe("Nenhuma OS encontrada.");
    act(() => root!.unmount()); root = undefined;
    buscar = vi.fn(async () => { throw new Error("403"); });
    await montar(createElement(SeletorOs, { opcoes: [], valor: null, onValor: () => {}, buscar }));
    await clicar($("[data-outra-os]"));
    await digitar($("[data-busca-os-texto]"), "OS-9");
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    await esperar();
    expect(txt($("[data-busca-os-resultado]"))).toBe("Não foi possível pesquisar. Tente de novo.");
  });

  it("o que se digita enquanto a mensagem sobe não some (antes, o campo era limpo no fim do envio)", async () => {
    const { ConversaChat } = await import("@/components/chat/conversa");
    let liberar: (v: string | null) => void = () => {};
    const onEnviar = vi.fn(() => new Promise<string | null>((r) => { liberar = r; }));
    await montar(createElement(ConversaChat, { mensagens: [], carregando: false, onEnviar, urlFoto: () => "" } as any));
    const campo = $("textarea")!;
    await digitar(campo, "Primeira mensagem");
    await clicar($("[data-enviar-mensagem]"));
    expect(onEnviar).toHaveBeenCalledTimes(1);
    await digitar(campo, "Segunda, digitada durante o envio");
    await act(async () => { liberar(null); });
    await esperar();
    expect((campo as HTMLTextAreaElement).value).toBe("Segunda, digitada durante o envio");
    // sem nada digitado no meio, o campo limpa como sempre
    await clicar($("[data-enviar-mensagem]"));
    await act(async () => { liberar(null); });
    await esperar();
    expect((campo as HTMLTextAreaElement).value).toBe("");
  });

  it("o menu da foto: 'Equipamento da foto' só quando a OS tem equipamento (antes, abria uma lista só com 'Sem equipamento')", async () => {
    const { Balao } = await import("@/components/chat/balao");
    const foto = msg({ id: "f", clientId: "f", texto: "", os: { id: "os1", numero: "OS-1", cliente: "Padaria" } as any, foto: { id: "ft", miniatura: "data:image/png;base64,AA==", equipamento: null } as any });
    const props = (equipamentos: any[]) => ({ m: foto, onCorrigirEquipamento: vi.fn(async () => null), equipamentos, onResponder: () => {}, onAmpliar: () => {} } as any);
    await montar(createElement(Balao, props([])));
    // o menu abre com o botão direito (computador) ou o toque longo
    const abrirMenu = async () => {
      const alvo = $("[data-foto-mensagem]")!.parentElement!;
      await act(async () => { alvo.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
      await esperar();
    };
    await abrirMenu();
    expect(document.body.textContent).not.toContain("Equipamento da foto");
    act(() => root!.unmount()); root = undefined;
    await montar(createElement(Balao, props([{ id: "eq1", titulo: "Split da recepção" }])));
    await abrirMenu();
    expect(document.body.textContent).toContain("Equipamento da foto");
  });
});
