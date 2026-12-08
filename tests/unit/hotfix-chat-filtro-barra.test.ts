// @vitest-environment happy-dom
/**
 * Hotfix do chat (iPhone real, app instalado, 06/12) — dois defeitos do #440/#441:
 *  1. FILTRO x OS ESCOLHIDA: com o filtro ligado (segurar o título da OS), escolher outra OS nos chips de baixo não
 *     trocava a conversa. Agora: com o filtro ligado, a escolha troca o filtro (a faixa acompanha); sem filtro, nada
 *     muda; o X volta a mostrar todas; ligar o filtro escolhe a mesma OS nos chips; o título preso mostra só a data
 *     (a OS já está na faixa); OS sem mensagem: "Sem mensagens nesta OS".
 *  2. A TELA DO CHAT tinha altura própria (a área visível), fora da casca nova do #441: no app instalado ela terminava
 *     ~47 pt acima da barra. Agora, sem teclado, o fim dela segue a barra (--tec-barra - --tec-fundo), como os rodapés
 *     das outras telas; com o teclado, a área visível (como antes).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  filtroAposEscolhaDaOs, MSG_SEM_MENSAGENS_NA_OS, rotuloDaOpcao, rotuloDoFiltroOs, ROTULO_SEM_OS, TOQUE_LONGO_MS, type OsDoDia,
} from "@/lib/chat/regras";
import { posicaoDaTelaChat } from "@/lib/tecnico/area-visivel";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";
import { readFileSync } from "node:fs";

const OS5 = { id: "os5", numero: "OS-4475", cliente: "Conselho", local: "Colégio Estadual Doutor Henrique Santillo" };
const OS6 = { id: "os6", numero: "OS-4476", cliente: "Padaria Sol" };
const OS8 = { id: "os8", numero: "OS-4478", cliente: "Clínica Vida" };
const msg = (id: string, o: ComentarioTela["os"]): ComentarioTela =>
  ({ id, clientId: id, texto: id, autor: "Ana", origem: "ESCRITORIO", criadoEm: new Date().toISOString(), meu: false, os: o } as ComentarioTela);
const opcao = (o: typeof OS8, x: Partial<OsDoDia> = {}): OsDoDia => ({ osId: o.id, numero: o.numero, cliente: o.cliente, emAndamento: false, ...x });

describe("1. as regras do filtro x OS escolhida", () => {
  it("com o filtro ligado, outra OS troca o filtro; a mesma não muda; sem filtro, nada muda", () => {
    const f = { id: "os5", rotulo: "OS-4475 · Henrique Santillo" };
    expect(filtroAposEscolhaDaOs(f, "os6", "OS-4476 · Padaria Sol")).toEqual({ id: "os6", rotulo: "OS-4476 · Padaria Sol" });
    expect(filtroAposEscolhaDaOs(f, "os5", "outro")).toBe(f);
    expect(filtroAposEscolhaDaOs(undefined, "os6", "OS-4476")).toBeUndefined();
    // "Sem OS" nos chips: o filtro passa para as sem OS
    expect(filtroAposEscolhaDaOs(f, null, ROTULO_SEM_OS)).toEqual({ id: null, rotulo: ROTULO_SEM_OS });
    // a tela que não escolhe OS
    expect(filtroAposEscolhaDaOs(f, undefined, "x")).toBe(f);
  });

  it("o rótulo da faixa: número e local (sem local, o cliente); sem OS; o da OS dos chips", () => {
    expect(rotuloDoFiltroOs(OS5)).toBe("OS-4475 · Colégio Estadual Doutor Henrique Santillo");
    expect(rotuloDoFiltroOs(OS6)).toBe("OS-4476 · Padaria Sol");
    expect(rotuloDoFiltroOs(null)).toBe(ROTULO_SEM_OS);
    expect(rotuloDaOpcao("os8", [opcao(OS8, { local: "  " })])).toBe("OS-4478 · Clínica Vida");
    expect(rotuloDaOpcao("os9", [opcao(OS8)])).toBeNull();
  });
});

/* ───────── a conversa (o componente compartilhado) ───────── */
let root: Root | undefined;
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.innerHTML = ""; vi.useRealTimers(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };

describe("1. na tela: escolher a OS embaixo é trocar de conversa", () => {
  const mensagens = [msg("h1", OS5), msg("h2", OS6), msg("h3", OS5)];
  const opcoes = [opcao(OS5), opcao(OS6), opcao(OS8)];
  async function conversa(osDaMensagem: string | null, extra: Record<string, unknown> = {}) {
    const { ConversaChat } = await import("@/components/chat/conversa");
    const props = { mensagens, onEnviar: async () => null, urlFoto: () => "", mostrarOs: true, osDaMensagem, rotuloDaOs: (id: string) => rotuloDaOpcao(id, opcoes), ...extra };
    if (!root) root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(ConversaChat, props)); });
  }
  const segurar = async (osId: string) => {
    vi.useFakeTimers();
    const b = $(`[data-abrir-os-trecho='${osId}']`)!;
    await act(async () => { b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 5, clientY: 5 })); });
    await act(async () => { vi.advanceTimersByTime(TOQUE_LONGO_MS + 10); });
    await act(async () => { b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); });
    vi.useRealTimers();
  };
  const ids = () => $$("[data-mensagem]").map((m) => m.getAttribute("data-mensagem"));

  it("filtro ligado em OS-4475: escolher OS-4476 e depois OS-4478 nos chips troca o filtro (a faixa acompanha); o X volta a todas", async () => {
    const onFiltrarOs = vi.fn();
    await conversa("os5", { onFiltrarOs });
    await segurar("os5");
    expect(onFiltrarOs).toHaveBeenCalledWith("os5");
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4475 · Colégio Estadual Doutor Henrique Santillo");
    expect(ids()).toEqual(["h1", "h3"]);
    await conversa("os6", { onFiltrarOs });
    expect($("[data-filtro-os]")!.getAttribute("data-filtro-os")).toBe("os6");
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4476 · Padaria Sol");
    expect(ids()).toEqual(["h2"]);
    // OS-4478 não tem mensagem: o estado vazio curto
    await conversa("os8", { onFiltrarOs });
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4478 · Clínica Vida");
    expect(ids()).toEqual([]);
    expect(txt($("[data-sem-mensagens-os]"))).toBe(MSG_SEM_MENSAGENS_NA_OS);
    expect($("[data-sem-mensagens]")).toBeNull();
    await clicar($("[data-limpar-filtro-os]"));
    expect($("[data-filtro-os]")).toBeNull();
    expect(ids()).toEqual(["h1", "h2", "h3"]);
  });

  it("sem filtro, escolher outra OS não filtra nada", async () => {
    await conversa("os5");
    await conversa("os6");
    await conversa(null);
    expect($("[data-filtro-os]")).toBeNull();
    expect(ids()).toEqual(["h1", "h2", "h3"]);
  });

  it("ligar o filtro numa OS diferente da escolhida não é desfeito; a OS que não está nos chips usa o rótulo da mensagem", async () => {
    await conversa("os8");
    await segurar("os6");
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4476 · Padaria Sol");
    // a tela escolheu a mesma OS nos chips
    await conversa("os6");
    expect(ids()).toEqual(["h2"]);
    // uma OS fora dos chips (o rótulo vem da conversa)
    await conversa("os5", { rotuloDaOs: () => null });
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4475 · Colégio Estadual Doutor Henrique Santillo");
  });

  it("P-09: o filtro de entrada liga quando chega; depois só o rótulo acompanha, e o X continua valendo", async () => {
    await conversa("os5", { filtroInicial: null });
    expect($("[data-filtro-os]")).toBeNull();
    // chega a OS de origem (o rótulo de antes das OS do dia: o cliente)
    await conversa("os5", { filtroInicial: { id: "os5", rotulo: "OS-4475 · Conselho" } });
    expect($("[data-filtro-os]")!.getAttribute("data-filtro-os")).toBe("os5");
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4475 · Conselho");
    expect(ids()).toEqual(["h1", "h3"]);
    // chegaram as OS do dia: o rótulo com o local
    await conversa("os5", { filtroInicial: { id: "os5", rotulo: "OS-4475 · Colégio Estadual Doutor Henrique Santillo" } });
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4475 · Colégio Estadual Doutor Henrique Santillo");
    expect(ids()).toEqual(["h1", "h3"]);
    // o técnico tirou o filtro: um rótulo novo da entrada não liga de novo
    await clicar($("[data-limpar-filtro-os]"));
    await conversa("os5", { filtroInicial: { id: "os5", rotulo: "OS-4475 · outro" } });
    expect($("[data-filtro-os]")).toBeNull();
    expect(ids()).toEqual(["h1", "h2", "h3"]);
  });

  it("P-09: o filtro de entrada não desfaz a troca para outra OS", async () => {
    await conversa("os5", { filtroInicial: { id: "os5", rotulo: "OS-4475 · Conselho" } });
    await conversa("os6", { filtroInicial: { id: "os5", rotulo: "OS-4475 · Conselho" } });
    expect($("[data-filtro-os]")!.getAttribute("data-filtro-os")).toBe("os6");
    await conversa("os6", { filtroInicial: { id: "os5", rotulo: "OS-4475 · Colégio Estadual Doutor Henrique Santillo" } });
    expect($("[data-filtro-os]")!.getAttribute("data-filtro-os")).toBe("os6");
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4476 · Padaria Sol");
    expect(ids()).toEqual(["h2"]);
  });

  it("com o filtro ligado, o título preso mostra só a data (a OS está na faixa); sem filtro, data · OS · local", async () => {
    await conversa("os5");
    expect(txt($$("[data-titulo-trecho]")[0])).toBe("Hoje · OS-4475 · Colégio Estadual Doutor Henrique Santillo");
    await segurar("os5");
    expect($$("[data-titulo-trecho]").map(txt)).toEqual(["Hoje"]);
    expect($("[data-titulo-trecho]")!.textContent).not.toContain("OS-4475");
    // o mesmo botão (o toque ao soltar não atravessa para a mensagem de baixo); o leitor de tela ainda ouve a OS
    const b = $("[data-abrir-os-trecho='os5']")!;
    expect(txt(b)).toBe("Hoje");
    expect(b.getAttribute("aria-label")).toBe("Hoje · OS-4475 · Colégio Estadual Doutor Henrique Santillo");
  });
});

describe("1. no app: ligar o filtro escolhe a mesma OS nos chips", () => {
  it("o chat do técnico liga o rótulo e a escolha da OS do filtro (só OS dos chips ou Sem OS)", () => {
    const fonte = readFileSync("components/tecnico/chat.tsx", "utf8");
    expect(fonte).toContain("rotuloDaOs={(id) => rotuloDaOpcao(id, opcoes)}");
    expect(fonte).toContain("onFiltrarOs={(id) => { if (id === null || opcoes.some((o) => o.osId === id)) setEscolha(id); }}");
  });
});

describe("2. a tela do Chat segue a casca do #441", () => {
  it("sem teclado: o fim é a barra (que desce até o fim real da tela no app instalado), nada da área visível", () => {
    const p = posicaoDaTelaChat({ altura: 805, deslocamento: 0, teclado: false });
    expect(p).toEqual({ top: "calc(var(--tec-topo, 0px) + 0px)", bottom: "calc(var(--tec-barra, 0px) - var(--tec-fundo, 0px))" });
    expect(JSON.stringify(p)).not.toContain("805");
    // o mesmo fim dos botões que ficam acima da barra nas outras telas (os-moldura: ACIMA_DA_BARRA)
    expect(readFileSync("components/tecnico/os-moldura.tsx", "utf8")).toContain("- var(--tec-fundo, 0px))` }");
  });

  it("com teclado: a área visível (a barra some, o campo encosta no teclado), como antes", () => {
    expect(posicaoDaTelaChat({ altura: 508, deslocamento: 90, teclado: true }))
      .toEqual({ top: "calc(var(--tec-topo, 0px) + 90px)", height: "calc(508px - var(--tec-topo, 0px) - var(--tec-barra, 0px))" });
  });

  it("a tela do chat usa a posição da casca (nada de altura própria com 100dvh ou área visível)", () => {
    const fonte = readFileSync("components/tecnico/chat.tsx", "utf8");
    expect(fonte).toContain("style={posicaoDaTelaChat(area)}");
    expect(fonte).not.toMatch(/height: `calc\(\$\{area\.altura\}px/);
    expect(fonte).not.toMatch(/100dvh|100vh/);
  });
});
