// @vitest-environment happy-dom
/**
 * CHAT-2 (PR B) — as telas dos SETORES (happy-dom; o servidor simulado, dados fictícios):
 *  - Conversas › Pessoas: sem setores, a tela de sempre (sem chips); com setores que a pessoa atende, os chips
 *    "Escritório · Financeiro…" com as conversas por ler; trocar de chip relê a lista daquele setor; abrir a pessoa
 *    abre a conversa dela NAQUELE setor (?setor= na leitura e no envio);
 *  - Transferir: o destino (a principal ou um setor ativo, menos o de agora) e o motivo vão para a rota; a conversa
 *    relê e o aviso aparece (com o motivo, no escritório); o atalho "Abrir" leva à conversa de destino;
 *  - setor inativo: só leitura, com o aviso;
 *  - Configurações › Setores: novo setor, quem atende, ativo, ordem; salva só quando mudou; nada de "você".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_SETOR_INATIVO } from "@/lib/chat/canais";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@/components/chat/use-novidades", () => ({ useNovidades: () => {}, avisarNovidades: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
vi.mock("@/lib/ui/sino", () => ({ atualizarSino: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

const PESSOA = { usuarioId: "uD", tecnicoId: "tD", nome: "Diego Exemplo", avatar: null, naoLidas: 0, estado: null, ultima: null };
const SETORES = [{ id: "sFin", nome: "Financeiro", ativo: true, naoLidas: 2, imagem: null, ordem: 0 }, { id: "sVelho", nome: "Compras", ativo: false, naoLidas: 0, imagem: null, ordem: 1 }];
const DESTINOS = [{ id: "sFin", nome: "Financeiro" }, { id: "sRH", nome: "RH" }];
let setoresDaLista: typeof SETORES = [];
let conversaResp: Record<string, unknown> = {};
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let root: Root | undefined;
beforeEach(() => {
  chamadas = []; nav.replace.mockClear(); setoresDaLista = SETORES;
  conversaResp = { pessoa: { usuarioId: "uD", nome: "Diego Exemplo", avatar: null, estado: null }, mensagens: [], osDoDia: [], osPadrao: null, equipamentosDasOs: {}, avisos: [], somenteLeitura: false, setor: null };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ url: String(url), metodo, corpo });
    const u = new URL(String(url), "http://x.local");
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (u.pathname === "/api/conversas/pessoas") return json({ pessoas: [PESSOA], naoLidas: 0, setores: setoresDaLista, destinos: DESTINOS });
    if (u.pathname === "/api/conversas/pessoas/uD/transferir") return json({ aviso: {} }, 201);
    if (u.pathname === "/api/conversas/pessoas/uD" && metodo === "POST") return json({ mensagem: { id: "n1", clientId: corpo.clientId, texto: corpo.texto, autor: "Ana", origem: "ESCRITORIO", criadoEm: new Date().toISOString(), meu: true } }, 201);
    if (u.pathname === "/api/conversas/pessoas/uD") return json(conversaResp);
    if (u.pathname === "/api/configuracoes/conversa/setores") return json({ setores: (corpo?.setores ?? []).map((s: any, i: number) => ({ id: s.id ?? `novo${i}`, nome: s.nome, ativo: s.ativo, imagem: null, atendentes: s.atendentes })), pessoas: [{ id: "uFin", nome: "Fernanda Exemplo" }] });
    return json({});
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
  await esperar(); await esperar();
}
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
async function digitar(el: Element | null, valor: string) {
  const e = el as HTMLTextAreaElement | HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!;
  await act(async () => { set.call(e, valor); e.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null, valor: string) {
  const e = el as HTMLSelectElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(e, valor); e.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function telaConversas(props: Record<string, unknown> = {}) {
  const { ConversasEscritorio } = await import("@/components/chat/conversas-escritorio");
  await montar(createElement(ConversasEscritorio, { pessoaInicial: null, osInicial: null, podeEscrever: true, podeConversas: true, podeEnviarConversas: true, ...props }));
}
const gets = () => chamadas.filter((c) => c.metodo === "GET").map((c) => c.url);

describe("Conversas › Pessoas com setores", () => {
  it("sem setores que atende: a tela de sempre (sem chips)", async () => {
    setoresDaLista = [];
    await telaConversas();
    expect($("[data-setores-lista]")).toBeNull();
    expect($("[data-pessoa-item='uD']")).not.toBeNull();
  });

  it("os chips: Escritório e os setores que atende (o inativo marcado), com as conversas por ler; trocar relê a lista daquele setor", async () => {
    await telaConversas();
    expect($$("[data-setor-chip]").map(txt)).toEqual(["Escritório", "Financeiro2", "Compras · inativo"]);
    expect($("[data-setor-chip='principal']")!.getAttribute("aria-selected")).toBe("true");
    expect($("[data-setor-nao-lidas]")!.getAttribute("aria-label")).toBe("2 conversas por ler");
    await clicar($("[data-setor-chip='sFin']"));
    expect(gets()).toContain("/api/conversas/pessoas?setor=sFin");
    expect(nav.replace).toHaveBeenLastCalledWith("/conversas?setor=sFin", { scroll: false });
    // abrir a pessoa: a conversa dela no Financeiro (leitura e envio levam o setor)
    conversaResp = { ...conversaResp, setor: { id: "sFin", nome: "Financeiro", ativo: true } };
    await clicar($("[data-pessoa-item='uD']"));
    expect(gets()).toContain("/api/conversas/pessoas/uD?setor=sFin");
    expect(nav.replace).toHaveBeenLastCalledWith("/conversas?pessoa=uD&setor=sFin", { scroll: false });
    expect(txt($("[data-conversa-aberta]"))).toContain("Conversa com Financeiro");
    await digitar($("[data-texto-mensagem]"), "Vamos corrigir.");
    await clicar($("[data-enviar-mensagem]"));
    expect(chamadas.find((c) => c.metodo === "POST")?.corpo).toMatchObject({ texto: "Vamos corrigir.", setorId: "sFin" });
    expect(txt(document.body).toLowerCase()).not.toMatch(/\bvocê\b/);
  });

  it("transferir: destino (a principal ou um setor ativo, menos o de agora) e motivo; a conversa relê e mostra o aviso com o motivo; o atalho abre o destino", async () => {
    await telaConversas({ pessoaInicial: "uD", setorInicial: "sFin" });
    await clicar($("[data-transferir]"));
    expect($$("[data-transferir-destino] option").map((o) => [o.getAttribute("value"), txt(o)])).toEqual([["", "Escritório"], ["sRH", "RH"]]);
    await escolher($("[data-transferir-destino]"), "sRH");
    await digitar($("[data-transferir-motivo]"), "Assunto de férias.");
    conversaResp = { ...conversaResp, avisos: [{ id: "t1", criadoEm: new Date().toISOString(), de: "Financeiro", para: "RH", por: "Ana", motivo: "Assunto de férias.", destino: "setor:sRH" }] };
    const antes = gets().length;
    await clicar($("[data-transferir-confirmar]"));
    expect(chamadas.find((c) => c.url.endsWith("/transferir"))?.corpo).toEqual({ deSetorId: "sFin", paraSetorId: "sRH", motivo: "Assunto de férias." });
    expect($("[data-transferir-conversa]")).toBeNull();
    expect(gets().slice(antes)).toContain("/api/conversas/pessoas/uD?setor=sFin");
    expect(txt($("[data-aviso-transferencia='t1']"))).toMatch(/^Conversa passada para RH por Ana · Motivo: Assunto de férias\. · \d{2}:\d{2}$/);
    // não atende o RH: sem o atalho
    expect($("[data-aviso-transferencia='t1'] [data-abrir-destino]")).toBeNull();
  });

  it("o atalho do aviso abre a conversa de destino quando quem vê tem acesso (aqui, a principal)", async () => {
    conversaResp = { ...conversaResp, avisos: [{ id: "t2", criadoEm: new Date().toISOString(), de: "Financeiro", para: "Escritório", por: "Ana", motivo: null, destino: "principal" }] };
    await telaConversas({ pessoaInicial: "uD", setorInicial: "sFin" });
    await clicar($("[data-aviso-transferencia='t2'] [data-abrir-destino]"));
    expect(nav.replace).toHaveBeenLastCalledWith("/conversas?pessoa=uD", { scroll: false });
    expect(gets()).toContain("/api/conversas/pessoas/uD");
  });

  it("setor inativo: só leitura, com o aviso (sem caixa de escrever)", async () => {
    conversaResp = { ...conversaResp, somenteLeitura: true, setor: { id: "sVelho", nome: "Compras", ativo: false } };
    await telaConversas({ pessoaInicial: "uD", setorInicial: "sVelho" });
    expect(txt($("[data-somente-leitura]"))).toBe(MSG_SETOR_INATIVO);
    expect($("[data-texto-mensagem]")).toBeNull();
  });
});

describe("Configurações › Conversas › Setores", () => {
  async function montarConfig(setores: any[] = []) {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    const { paraEdicao } = await import("@/lib/chat/setores");
    await montar(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO, conversaInicial: { nome: "", imagem: null, padrao: null },
      setoresIniciais: paraEdicao({ setores, pessoas: [{ id: "uFin", nome: "Fernanda Exemplo" }, { id: "uRH", nome: "Rita Exemplo" }] }) }));
  }
  const salvar = async () => { await clicar($("[data-salvar]")); };

  it("sem setores: o aviso; salvar sem mudar não chama a rota dos setores", async () => {
    await montarConfig();
    expect(txt($("[data-sem-setores]"))).toBe("Nenhum setor cadastrado.Sem setores, o Chat do app tem só a conversa com o escritório.");
    await salvar();
    expect(chamadas.map((c) => c.url)).not.toContain("/api/configuracoes/conversa/setores");
    expect(txt(document.body).toLowerCase()).not.toMatch(/\bvocê\b/);
  });

  it("novo setor com quem atende; salvar manda a lista na ordem; desistir do novo antes de salvar", async () => {
    await montarConfig([{ id: "s1", nome: "RH", ativo: true, imagem: null, atendentes: ["uRH"] }]);
    await clicar($("[data-novo-setor]"));
    const novo = $$("[data-setor='novo']")[0];
    await digitar(novo.querySelector("[data-nome-setor]"), "Financeiro");
    await escolher(novo.querySelector("[data-adicionar-atendente]"), "uFin");
    expect(txt(novo.querySelector("[data-atendentes]"))).toBe("Fernanda Exemplo");
    // sobe o novo para o primeiro lugar e inativa o RH
    await clicar(novo.querySelector("[data-subir-setor]"));
    await clicar($("[data-setor='s1'] [data-ativo-setor] button, [data-setor='s1'] [data-ativo-setor] [role='switch']"));
    await salvar();
    expect(chamadas.find((c) => c.url === "/api/configuracoes/conversa/setores")?.corpo).toEqual({ setores: [
      { nome: "Financeiro", ativo: true, atendentes: ["uFin"] },
      { id: "s1", nome: "RH", ativo: false, atendentes: ["uRH"] },
    ] });
    // um novo e desiste: some sem ir ao servidor; o salvo não tem "Desistir"
    await clicar($("[data-novo-setor]"));
    expect($$("[data-desistir-setor]")).toHaveLength(1);
    await clicar($("[data-desistir-setor]"));
    expect($$("[data-setor='novo']")).toHaveLength(0);
  });
});
