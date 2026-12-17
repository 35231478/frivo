// @vitest-environment happy-dom
/**
 * PR 7 da varredura do operacional (anotação do Edione): a lista das Conversas no escritório.
 *  - o nome inteiro ao passar o mouse (title), na lista e no cabeçalho da conversa aberta;
 *  - a coluna da lista com a largura que quem usa arrasta (ou ajusta pelo teclado), lembrada no navegador;
 *  - o guardado torto, ou o armazenamento bloqueado, volta ao padrão sem quebrar a tela;
 *  - a fonte menor na lista (nome e última mensagem).
 * Regra pura em lib/chat/largura-lista; a tela em components/chat/conversas-escritorio. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  CHAVE_LARGURA_LISTA, LARGURA_LISTA_MAX, LARGURA_LISTA_MIN, LARGURA_LISTA_PADRAO, PASSO_LARGURA_LISTA, larguraPelaTecla, lerLarguraLista, limitarLarguraLista,
} from "@/lib/chat/largura-lista";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/chat/use-novidades", () => ({ useNovidades: () => undefined, avisarNovidades: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
vi.mock("@/lib/ui/sino", () => ({ atualizarSino: vi.fn() }));

const NOME_LONGO = "Maria Aparecida dos Santos Figueiredo Exemplo";
const CLIENTE_LONGO = "Condomínio Residencial Jardim das Palmeiras Fictício";
const PESSOAS = { pessoas: [{ usuarioId: "uM", tecnicoId: "tM", nome: NOME_LONGO, avatar: null, naoLidas: 2, ultima: null }], naoLidas: 2, setores: [], destinos: [] };
const CONVERSAS = { conversas: [{ osId: "o1", osNumero: "OS-9001", cliente: CLIENTE_LONGO, tecnicos: ["Igor Exemplo", "Ana Exemplo"], naoLidas: 0, ultima: null }], semConversa: [{ osId: "o2", osNumero: "OS-9002", cliente: CLIENTE_LONGO }] };

let root: Root | undefined;
beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const corpo = url === "/api/conversas/pessoas" ? PESSOAS : url === "/api/conversas" ? CONVERSAS
      : url === "/api/conversas/pessoas/uM" ? { pessoa: { usuarioId: "uM", nome: NOME_LONGO, avatar: null }, mensagens: [], osDoDia: [], osPadrao: null } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
async function tela(props: Record<string, unknown> = {}) {
  const { ConversasEscritorio } = await import("@/components/chat/conversas-escritorio");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => {
    root!.render(createElement(ConversasEscritorio, { osInicial: null, pessoaInicial: null, podeEscrever: true, podeConversas: true, podeEnviarConversas: true, ...props }));
  });
  await esperar();
}
const largura = () => Number($("[data-largura-lista]")?.getAttribute("data-largura-lista"));
const tecla = async (key: string) => { await act(async () => { $("[data-divisoria-lista]")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }); await esperar(); };
const ponteiro = (tipo: string, clientX: number, alvo: EventTarget = window) =>
  act(async () => { alvo.dispatchEvent(new MouseEvent(tipo, { clientX, bubbles: true }) as unknown as PointerEvent); });

describe("a regra da largura (pura)", () => {
  it("o guardado válido vale; o torto, vazio ou fora do intervalo volta ao padrão ou ao limite", () => {
    expect(lerLarguraLista("420")).toBe(420);
    expect(lerLarguraLista(" 300 ")).toBe(300);
    for (const v of [null, undefined, "", "abc", "12.5", "-300", "{}", 420, "99999"]) expect(lerLarguraLista(v)).toBe(LARGURA_LISTA_PADRAO);
    expect(lerLarguraLista("100")).toBe(LARGURA_LISTA_MIN);
    expect(lerLarguraLista("2000")).toBe(LARGURA_LISTA_MAX);
    expect(limitarLarguraLista(Number.NaN)).toBe(LARGURA_LISTA_PADRAO);
    expect(limitarLarguraLista(400.6)).toBe(401);
  });
  it("o teclado: setas um passo, Home e End nos limites, outra tecla nada", () => {
    expect(larguraPelaTecla(352, "ArrowRight")).toBe(352 + PASSO_LARGURA_LISTA);
    expect(larguraPelaTecla(352, "ArrowLeft")).toBe(352 - PASSO_LARGURA_LISTA);
    expect(larguraPelaTecla(LARGURA_LISTA_MIN, "ArrowLeft")).toBe(LARGURA_LISTA_MIN);
    expect(larguraPelaTecla(352, "Home")).toBe(LARGURA_LISTA_MIN);
    expect(larguraPelaTecla(352, "End")).toBe(LARGURA_LISTA_MAX);
    expect(larguraPelaTecla(352, "Enter")).toBeNull();
  });
  it("o padrão é a largura de antes (22rem)", () => expect(LARGURA_LISTA_PADRAO).toBe(22 * 16));
});

describe("a lista das Conversas", () => {
  it("o nome inteiro ao passar o mouse, na lista de pessoas e no cabeçalho da conversa aberta; fonte menor", async () => {
    await tela();
    const nome = $("[data-pessoa-item='uM'] [data-nome-conversa]")!;
    expect(nome.getAttribute("title")).toBe(NOME_LONGO);
    expect(nome.className).toContain("text-sm");
    expect(nome.className).toContain("truncate");
    expect($("[data-pessoa-item='uM'] [data-ultima]")!.className).toContain("text-xs");
    await act(async () => { $("[data-pessoa-item='uM']")!.click(); });
    await esperar();
    expect($("[data-titulo-conversa]")!.getAttribute("title")).toBe(NOME_LONGO);
  });

  it("na visão por OS: o número com o cliente inteiro, os técnicos e o Começar conversa", async () => {
    await tela({ podeConversas: false });
    expect($("[data-conversa-item='o1'] [data-nome-conversa]")!.getAttribute("title")).toBe(`OS-9001 · ${CLIENTE_LONGO}`);
    expect($("[data-conversa-item='o1'] [title='Igor Exemplo, Ana Exemplo']")).toBeTruthy();
    expect($("[data-comecar-conversa='o2'] [title]")!.getAttribute("title")).toBe(`OS-9002 · ${CLIENTE_LONGO}`);
  });

  it("sem nada guardado: a largura de sempre; a divisória só no computador e acessível", async () => {
    await tela();
    expect(largura()).toBe(LARGURA_LISTA_PADRAO);
    const grade = $("[data-largura-lista]")!;
    expect(grade.className).toContain("lg:grid-cols-[var(--largura-lista)_minmax(0,1fr)]");
    expect(grade.style.getPropertyValue("--largura-lista")).toBe(`${LARGURA_LISTA_PADRAO}px`);
    const d = $("[data-divisoria-lista]")!;
    expect(d.getAttribute("role")).toBe("separator");
    expect(d.getAttribute("aria-valuenow")).toBe(String(LARGURA_LISTA_PADRAO));
    expect(d.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(d.className).toContain("lg:block");
  });

  it("a largura guardada volta ao abrir; o teclado muda e guarda; dois cliques voltam ao padrão e esquecem", async () => {
    window.localStorage.setItem(CHAVE_LARGURA_LISTA, "448");
    await tela();
    expect(largura()).toBe(448);
    await tecla("ArrowLeft");
    expect(largura()).toBe(448 - PASSO_LARGURA_LISTA);
    expect(window.localStorage.getItem(CHAVE_LARGURA_LISTA)).toBe(String(448 - PASSO_LARGURA_LISTA));
    await tecla("End");
    expect(largura()).toBe(LARGURA_LISTA_MAX);
    await act(async () => { $("[data-divisoria-lista]")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    await esperar();
    expect(largura()).toBe(LARGURA_LISTA_PADRAO);
    expect(window.localStorage.getItem(CHAVE_LARGURA_LISTA)).toBeNull();
  });

  it("arrastar: a largura acompanha o ponteiro, para nos limites e fica guardada ao soltar", async () => {
    await tela();
    await ponteiro("pointerdown", 400, $("[data-divisoria-lista]")!);
    await ponteiro("pointermove", 480);
    expect(largura()).toBe(LARGURA_LISTA_PADRAO + 80);
    expect(window.localStorage.getItem(CHAVE_LARGURA_LISTA)).toBeNull();
    await ponteiro("pointermove", 2000);
    expect(largura()).toBe(LARGURA_LISTA_MAX);
    await ponteiro("pointerup", 2000);
    await esperar();
    expect(window.localStorage.getItem(CHAVE_LARGURA_LISTA)).toBe(String(LARGURA_LISTA_MAX));
    // depois de soltar, mexer o mouse não muda mais
    await ponteiro("pointermove", 300);
    expect(largura()).toBe(LARGURA_LISTA_MAX);
  });

  it("guardado torto ou armazenamento bloqueado: o padrão, e a tela funciona", async () => {
    window.localStorage.setItem(CHAVE_LARGURA_LISTA, "lixo");
    await tela();
    expect(largura()).toBe(LARGURA_LISTA_PADRAO);
    if (root) act(() => root!.unmount());
    root = undefined;
    document.body.innerHTML = "";
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("bloqueado"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("bloqueado"); });
    await tela();
    expect(largura()).toBe(LARGURA_LISTA_PADRAO);
    await tecla("ArrowRight");
    expect(largura()).toBe(LARGURA_LISTA_PADRAO + PASSO_LARGURA_LISTA);
  });
});

describe("17/12: a aba Clientes (WhatsApp), na mesma tela desde 16/12, com o mesmo comportamento", () => {
  const PREVIA_LONGA = "Bom dia, o ar-condicionado da sala de reuniões voltou a pingar depois da visita de ontem";
  const ITEM = {
    id: "w1", telefone: "5562999990000", telefoneFormatado: "(62) 99999-0000", nomePerfil: "Contato", clienteId: "c1", cliente: CLIENTE_LONGO,
    situacao: "ABERTA", atendenteId: null, atendenteNome: null, ultimaMensagemEm: "2026-12-17T12:00:00.000Z", ultimaPrevia: PREVIA_LONGA,
    aguardandoResposta: false, naoLida: true, abertaEm: "2026-12-17T11:00:00.000Z", alarmes: [],
  };
  async function telaWhatsapp() {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const corpo = url.startsWith("/api/atendimento/conversas?") ? { conversas: [ITEM], contagens: { abertas: 1, minhas: 0, semDono: 1, alarmes: 0 } } : {};
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { AtendimentoTela } = await import("@/components/atendimento/atendimento-tela");
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(AtendimentoTela, { conversaInicial: null })); });
    await esperar();
  }

  it("o cliente e a última mensagem inteiros ao passar o mouse, com a fonte menor", async () => {
    await telaWhatsapp();
    const nome = $("[data-atendimento] [data-nome-conversa]")!;
    expect(nome.textContent).toBe(CLIENTE_LONGO);
    expect(nome.getAttribute("title")).toBe(CLIENTE_LONGO);
    expect(nome.className).toContain("truncate");
    expect(nome.className).toContain("text-sm");
    const ultima = $("[data-atendimento] [data-ultima]")!;
    expect(ultima.getAttribute("title")).toBe(PREVIA_LONGA);
    expect(ultima.className).toContain("text-xs");
  });

  it("a divisória arrasta e guarda a MESMA largura da aba Equipe", async () => {
    window.localStorage.setItem(CHAVE_LARGURA_LISTA, "420");
    await telaWhatsapp();
    expect(largura()).toBe(420);
    expect($("[data-atendimento]")!.getAttribute("style")).toContain("--largura-lista: 420px");
    expect($("[data-divisoria-lista]")!.className).toContain("hidden lg:block");
    await tecla("ArrowRight");
    expect(largura()).toBe(420 + PASSO_LARGURA_LISTA);
    expect(window.localStorage.getItem(CHAVE_LARGURA_LISTA)).toBe(String(420 + PASSO_LARGURA_LISTA));
    const div = $("[data-divisoria-lista]")!;
    await ponteiro("pointerdown", 500, div);
    await ponteiro("pointermove", 4000);
    await ponteiro("pointerup", 4000);
    await esperar();
    expect(largura()).toBe(LARGURA_LISTA_MAX);
    expect(window.localStorage.getItem(CHAVE_LARGURA_LISTA)).toBe(String(LARGURA_LISTA_MAX));
  });
});
