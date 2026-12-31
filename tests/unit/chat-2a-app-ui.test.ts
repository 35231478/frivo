// @vitest-environment happy-dom
/**
 * CHAT-2A — a tela Chat do APP com "Meu encarregado", num DOM de verdade, com o banco do aparelho e o motor reais e um
 * servidor simulado (dados fictícios):
 *  - sem encarregado nem equipe: EXATAMENTE a tela de hoje (direto na conversa, sem "voltar", um pedido só);
 *  - com encarregado: a 1ª vez abre a conversa de sempre com o "voltar"; a lista curta (nome, quem atende, não lidas)
 *    fica guardada e passa a abrir primeiro;
 *  - "Meu encarregado": título, ⓘ, placeholder, o balão "· encarregado"; escrever vai pela fila com o canal, e a
 *    mensagem da fila não aparece na conversa com o escritório (nem a do escritório na do encarregado);
 *  - o líder: a conversa de cada membro; escrever leva o destinatário;
 *  - nada de "você"; o endereço da conversa (o do push) abre direto nela.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";
import type { ConversaDoApp } from "@/lib/chat/canais";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

/* ───────── servidor simulado ───────── */
let conversas: ConversaDoApp[] = [];
let pedidos: string[] = [];
let enviadas: any[] = [];
const PRINCIPAL: ConversaDoApp = { chave: "principal", nome: "Escritório", detalhe: null, imagem: null, naoLidas: 0 };
const ENCARREGADO: ConversaDoApp = { chave: "encarregado", nome: "Meu encarregado", detalhe: "Bruna Líder", imagem: null, naoLidas: 1 };
const msg = (id: string, texto: string, autor: string, extra: Partial<ComentarioTela> = {}): ComentarioTela => ({
  id, clientId: null, texto, autor, origem: "ESCRITORIO", criadoEm: "2026-11-12T15:00:00.000Z", meu: false, os: null, ...extra,
});
const DO_ESCRITORIO = [msg("m1", "Reunião às 17h no escritório.", "Ana Souza")];
const DO_ENCARREGADO = [msg("e1", "Amanhã começamos às 7h.", "Bruna Líder", { origem: "APP", canal: "ENCARREGADO", papel: "encarregado" })];
const DO_MEMBRO = [msg("e2", "Preciso de folga na sexta.", "Diego Membro", { origem: "APP", canal: "ENCARREGADO", papel: "tecnico" })];

const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  const u = new URL(url, "http://app.local");
  if (u.pathname === "/api/tecnico/conversas/novidades") {
    if (!u.searchParams.get("desde")) return json({ marca: "1.0.0", mudou: false, naoLidas: 0 });
    return new Promise((_, falha) => init?.signal?.addEventListener("abort", () => falha(new DOMException("abortado", "AbortError"))));
  }
  pedidos.push(`${init?.method ?? "GET"} ${u.pathname}${u.search}`);
  if (u.pathname === "/api/tecnico/conversas") {
    if (u.searchParams.get("lista") === "1") return json({ conversas });
    const c = u.searchParams.get("c");
    const base = { osDoDia: [], osPadrao: null, atividadesDasOs: [], equipamentosDasOs: {}, conversas };
    if (!c) return json({ ...base, mensagens: DO_ESCRITORIO });
    if (c === "encarregado") return json({ ...base, mensagens: DO_ENCARREGADO, conversa: { id: c, nome: "Meu encarregado", personalizado: true, imagem: null } });
    return json({ ...base, mensagens: DO_MEMBRO, conversa: { id: c, nome: "Diego Membro", personalizado: true, imagem: null } });
  }
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Eva Exemplo" }, dia: "2026-11-12", atividades: [], anteriores: [] });
  if (url === "/api/tecnico/sync") {
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes);
    return json({ resultados: corpo.operacoes.map((o: any) => ({ id: o.id, ok: false, status: 503, erro: "fora do ar" })) });
  }
  return json({}, 404);
});

/* ───────── montagem ───────── */
let root: Root | undefined; let caixa: HTMLDivElement | undefined; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/chat")]); }, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  conversas = [PRINCIPAL]; pedidos = []; enviadas = [];
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => true, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => { fechar(); banco.fechar(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const USUARIO = { id: "uT", nome: "Eva Exemplo", email: "eva@exemplo.test", empresaNome: "Empresa Exemplo", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, o = "condição") { for (let i = 0; i < 200; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${o}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
function fechar() { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined; caixa = undefined; }
async function abrir(endereco: string) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaChat } = await import("@/components/tecnico/chat");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    if (v.ver === "chat") return createElement(VistaChat, { key: v.c ?? "", c: v.c });
    return createElement("div", { "data-vista": v.ver });
  }
  window.history.replaceState(null, "", endereco);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, config: CONFIG_APP_PADRAO, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-chat-lista]") || (!!$("[data-chat-conversa]") && $$("[data-mensagem]").length > 0), "tela");
  await esperar();
}
async function escrever(t: string) {
  const el = $("[data-texto-mensagem]") as HTMLTextAreaElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, t); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
  await clicar($("[data-enviar-mensagem]"));
}
const naFila = async () => (await banco.fila()).filter((o) => o.tipo === "comentario").map((o: any) => o.dados);

describe("Meu encarregado no app", () => {
  it("sem encarregado nem equipe: a tela de hoje — direto na conversa, sem 'voltar', um pedido só", async () => {
    await abrir("/tecnico?ver=chat");
    expect(texto($("[data-chat-titulo]"))).toBe("Escritório");
    expect($("[data-voltar-conversas]")).toBeNull();
    expect($("[data-chat-lista]")).toBeNull();
    expect(pedidos).toEqual(["GET /api/tecnico/conversas"]);
    // a lista (só a principal) fica guardada: a próxima abertura também não pede nada a mais
    fechar(); pedidos = [];
    await abrir("/tecnico?ver=chat");
    expect(pedidos).toEqual(["GET /api/tecnico/conversas"]);
    expect($("[data-voltar-conversas]")).toBeNull();
  });

  it("com encarregado: a 1ª vez, a conversa de sempre com 'voltar'; a lista curta mostra quem atende e as não lidas, e passa a abrir primeiro", async () => {
    conversas = [PRINCIPAL, ENCARREGADO];
    await abrir("/tecnico?ver=chat");
    expect(texto($("[data-chat-titulo]"))).toBe("Escritório");
    await clicar($("[data-voltar-conversas]"));
    await esperarAte(() => !!$("[data-chat-lista]"), "lista");
    expect($$("[data-conversa]").map((b) => b.getAttribute("data-conversa"))).toEqual(["principal", "encarregado"]);
    const enc = $("[data-conversa='encarregado']")!;
    expect([texto(enc.querySelector("[data-conversa-nome]")), texto(enc.querySelector("[data-conversa-detalhe]")), texto(enc.querySelector("[data-nao-lidas]"))]).toEqual(["Meu encarregado", "Bruna Líder", "1"]);
    expect(enc.querySelector("[data-avatar-conversa]")!.getAttribute("data-avatar-conversa")).toBe("encarregado");
    // PR D: as não lidas em número negrito, sem pílula; a linha inteira é o toque, sem a seta
    expect(enc.querySelector("[data-nao-lidas]")!.className).not.toMatch(/rounded-full|\bbg-/);
    expect(enc.querySelector("[data-nao-lidas]")!.getAttribute("aria-label")).toBe("1 mensagem não lida");
    expect(enc.querySelector(":scope > svg")).toBeNull();
    expect(texto(document.body).toLowerCase()).not.toMatch(/\bvocê\b/);
    // da próxima vez, a lista guardada abre primeiro (e a baixada atualiza as não lidas)
    fechar(); pedidos = [];
    await abrir("/tecnico?ver=chat");
    expect($("[data-chat-lista]")).not.toBeNull();
    expect(pedidos).toEqual(["GET /api/tecnico/conversas?lista=1"]);
  });

  it("'Meu encarregado': título, placeholder, quem falou no balão; escrever leva o canal e a mensagem não aparece na do escritório", async () => {
    conversas = [PRINCIPAL, ENCARREGADO];
    await abrir("/tecnico?ver=chat&c=encarregado");
    expect(pedidos).toEqual(["GET /api/tecnico/conversas?c=encarregado"]);
    expect(texto($("[data-chat-titulo]"))).toBe("Meu encarregado");
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).placeholder).toBe("Escreva para o líder da equipe");
    expect(texto($$("[data-mensagem]")[0].querySelector("[data-autor]"))).toBe("Bruna Líder líder da equipe");
    expect($("[data-voltar-conversas]")).not.toBeNull();
    expect(texto(document.body)).not.toContain("Reunião às 17h");
    await escrever("Chego às 7h.");
    expect(await naFila()).toMatchObject([{ texto: "Chego às 7h.", canal: "ENCARREGADO" }]);
    expect((await naFila())[0]).not.toHaveProperty("paraUsuarioId");
    await esperarAte(() => texto(document.body).includes("Chego às 7h."), "na tela");
    // na conversa com o escritório, a da fila do encarregado não aparece
    fechar();
    await abrir("/tecnico?ver=chat&c=principal");
    expect(texto(document.body)).toContain("Reunião às 17h");
    expect(texto(document.body)).not.toContain("Chego às 7h.");
    expect(texto(document.body)).not.toContain("Amanhã começamos");
  });

  it("D8: aberta pelo push (sem passar pela lista), o voltar do celular vai para a LISTA, não para fora do Chat", async () => {
    conversas = [PRINCIPAL, ENCARREGADO];
    window.history.replaceState(null, "", "/tecnico?ver=dia");
    await abrir("/tecnico?ver=chat&c=encarregado");
    await esperarAte(() => texto($("[data-chat-titulo]")) === "Meu encarregado", "conversa");
    // o voltar do celular
    await act(async () => { window.history.back(); });
    await esperarAte(() => !!$("[data-chat-lista]"), "a lista");
    expect(window.location.search).toBe("?ver=chat");
  });

  it("o líder: a conversa de cada membro (o balão diz 'para o encarregado'); escrever leva o destinatário", async () => {
    conversas = [PRINCIPAL, { chave: "equipe:uDiego", nome: "Diego Membro", detalhe: "Equipe", imagem: null, naoLidas: 1 }];
    await abrir("/tecnico?ver=chat&c=principal");
    await clicar($("[data-voltar-conversas]"));
    await esperarAte(() => !!$("[data-chat-lista]"), "lista");
    const membro = $("[data-conversa='equipe:uDiego']")!;
    expect(membro.querySelector("[data-avatar-conversa]")!.getAttribute("data-avatar-conversa")).toBe("iniciais");
    expect([texto(membro.querySelector("[data-avatar-conversa]")), texto(membro.querySelector("[data-conversa-nome]")), texto(membro.querySelector("[data-nao-lidas]"))]).toEqual(["DM", "Diego Membro", "1"]);
    await clicar(membro);
    await esperarAte(() => texto($("[data-chat-titulo]")) === "Diego Membro", "conversa do membro");
    expect(window.location.search).toBe("?ver=chat&c=equipe%3AuDiego");
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).placeholder).toBe("Escreva para Diego Membro");
    expect(texto($$("[data-mensagem]")[0].querySelector("[data-autor]"))).toBe("Diego Membro para o líder da equipe");
    await escrever("Pode, combinado.");
    expect(await naFila()).toMatchObject([{ texto: "Pode, combinado.", canal: "ENCARREGADO", paraUsuarioId: "uDiego" }]);
    // voltar (o do topo) volta para a lista
    await clicar($("[data-voltar-conversas]"));
    await esperarAte(() => !!$("[data-chat-lista]"), "lista de novo");
  });
});
