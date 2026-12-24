// @vitest-environment happy-dom
/**
 * TELA INICIAL (anotações 02/12) — as telas, num DOM de verdade (API simulada):
 *  - Meu perfil › Preferências: "Usar o padrão da empresa (Hoje: …)" + só as opções que o servidor diz que a pessoa
 *    vê; escolher grava na hora (o padrão vai como null); o erro do servidor aparece e nada muda; no app, Meu dia/Agenda;
 *  - a aba Preferências existe no painel mesmo sem o push ligado (é onde mora a tela inicial);
 *  - Configurações › Tela inicial: as duas escolhas da empresa (catálogo inteiro), Salvar só com mudança, PUT com as
 *    duas; sem Configurações › gerenciar, só leitura (sem Salvar).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { abasDoPerfil } from "@/lib/perfil/abas";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toasts: [] as [string, string | undefined][] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string, t?: string) => { avisos.toasts.push([m, t]); } }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(() => {
  chamadas.length = 0; avisos.toasts = [];
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 404, corpo: { erro: "?" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const escolhido = () => $$("[data-opcao-tela-inicial][aria-pressed=true]").map((b) => b.dataset.opcaoTelaInicial);
async function montar(el: ReturnType<typeof createElement>) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}

const VISAO = {
  chave: "inicio", valor: {}, contexto: "escritorio",
  opcoes: [{ id: "dashboard", rotulo: "Dashboard", descricao: "Os números" }, { id: "pendencias", rotulo: "Pendências", descricao: "O que precisa de ação" }],
  padraoEmpresa: { id: "dashboard", rotulo: "Dashboard" },
};

describe("Meu perfil › Preferências › Tela inicial", () => {
  it("a aba Preferências existe com a tela inicial, mesmo sem o push", () => {
    expect(abasDoPerfil({ notificacoes: false, telaInicial: true }).map((a) => a.id)).toEqual(["dados", "seguranca", "preferencias"]);
    expect(abasDoPerfil({ notificacoes: false }).map((a) => a.id)).toEqual(["dados", "seguranca"]);
  });

  it("mostra o padrão da empresa (o que ele abre para a pessoa) e só as opções que ela vê; escolher grava na hora", async () => {
    respostas["GET /api/preferencias/inicio"] = { status: 200, corpo: VISAO };
    respostas["PUT /api/preferencias/inicio"] = { status: 200, corpo: { ...VISAO, valor: { escritorio: "pendencias" } } };
    const { PreferenciaTelaInicial } = await import("@/components/inicio/preferencia-tela-inicial");
    await montar(createElement(PreferenciaTelaInicial));
    expect($$("[data-opcao-tela-inicial]").map((b) => b.dataset.opcaoTelaInicial)).toEqual(["padrao", "dashboard", "pendencias"]);
    expect(txt($("[data-opcao-tela-inicial=padrao]"))).toBe("Usar o padrão da empresaHoje: Dashboard");
    expect(escolhido()).toEqual(["padrao"]);
    expect($$("[data-opcao-tela-inicial]").some((b) => /Calendário/.test(txt(b)))).toBe(false);

    await clicar($("[data-opcao-tela-inicial=pendencias]")!);
    expect(chamadas.at(-1)).toEqual({ url: "/api/preferencias/inicio", metodo: "PUT", corpo: { escritorio: "pendencias" } });
    expect(escolhido()).toEqual(["pendencias"]);
    expect(avisos.toasts.at(-1)?.[0]).toMatch(/Tela inicial salva/);

    // voltar ao padrão: vai null
    respostas["PUT /api/preferencias/inicio"] = { status: 200, corpo: VISAO };
    await clicar($("[data-opcao-tela-inicial=padrao]")!);
    expect(chamadas.at(-1)!.corpo).toEqual({ escritorio: null });
    expect(escolhido()).toEqual(["padrao"]);
  });

  it("o servidor recusa: o aviso aparece e a escolha não muda", async () => {
    respostas["GET /api/preferencias/inicio"] = { status: 200, corpo: VISAO };
    respostas["PUT /api/preferencias/inicio"] = { status: 400, corpo: { erro: "Pendências não está disponível para o seu perfil de acesso." } };
    const { PreferenciaTelaInicial } = await import("@/components/inicio/preferencia-tela-inicial");
    await montar(createElement(PreferenciaTelaInicial));
    await clicar($("[data-opcao-tela-inicial=pendencias]")!);
    expect(avisos.toasts.at(-1)).toEqual(["Pendências não está disponível para o seu perfil de acesso.", "erro"]);
    expect(escolhido()).toEqual(["padrao"]);
  });

  it("no app de campo: Meu dia e Agenda (o contexto vem do servidor); sem conexão, avisa", async () => {
    respostas["GET /api/preferencias/inicio"] = { status: 200, corpo: { ...VISAO, contexto: "campo", valor: { campo: "agenda" }, opcoes: [{ id: "meu-dia", rotulo: "Meu dia" }, { id: "agenda", rotulo: "Agenda" }], padraoEmpresa: { id: "meu-dia", rotulo: "Meu dia" } } };
    const { PreferenciaTelaInicial } = await import("@/components/inicio/preferencia-tela-inicial");
    await montar(createElement(PreferenciaTelaInicial, { grande: true }));
    expect($("[data-preferencia-tela-inicial]")!.dataset.preferenciaTelaInicial).toBe("campo");
    expect(escolhido()).toEqual(["agenda"]);
    expect($("[data-opcao-tela-inicial=agenda]")!.className).toMatch(/min-h-\[44px\]/);
    act(() => root.unmount()); caixa.remove();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await montar(createElement(PreferenciaTelaInicial));
    expect($("[data-tela-inicial-indisponivel]")).not.toBeNull();
  });
});

describe("Configurações › Tela inicial", () => {
  it("as duas escolhas da empresa, com o catálogo inteiro; Salvar só com mudança e manda as duas", async () => {
    respostas["PUT /api/configuracoes/tela-inicial"] = { status: 200, corpo: { escritorio: "pendencias", campo: "meu-dia" } };
    const { TelaInicialClient } = await import("@/components/config/tela-inicial-client");
    await montar(createElement(TelaInicialClient, { inicial: { escritorio: "calendario", campo: "meu-dia" }, podeEditar: true }));
    expect($$("[data-opcoes-tela-inicial=escritorio] [data-opcao-tela-inicial]").map((b) => b.dataset.opcaoTelaInicial))
      .toEqual(["calendario", "dashboard", "pendencias", "ordens", "estoque", "financeiro", "frivo-ia"]);
    expect($$("[data-opcoes-tela-inicial=campo] [data-opcao-tela-inicial]").map((b) => b.dataset.opcaoTelaInicial)).toEqual(["meu-dia", "agenda"]);
    expect(escolhido()).toEqual(["calendario", "meu-dia"]);
    expect($("[data-opcao-tela-inicial=frivo-ia]")!.textContent).toMatch(/Frivo IA/);
    const salvar = $("[data-salvar-tela-inicial]") as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    await clicar($("[data-opcoes-tela-inicial=escritorio] [data-opcao-tela-inicial=pendencias]")!);
    expect(salvar.disabled).toBe(false);
    await clicar(salvar);
    expect(chamadas.at(-1)).toEqual({ url: "/api/configuracoes/tela-inicial", metodo: "PUT", corpo: { escritorio: "pendencias", campo: "meu-dia" } });
    expect(avisos.toasts.at(-1)?.[0]).toMatch(/Tela inicial salva/);
    expect(salvar.disabled).toBe(true);
  });

  it("módulo desligado na empresa: a tela dele não aparece para escolher (o servidor manda em ocultas)", async () => {
    const { TelaInicialClient } = await import("@/components/config/tela-inicial-client");
    await montar(createElement(TelaInicialClient, { inicial: { escritorio: "dashboard", campo: "agenda" }, podeEditar: true, ocultas: ["frivo-ia", "estoque"] }));
    expect($$("[data-opcoes-tela-inicial=escritorio] [data-opcao-tela-inicial]").map((b) => b.dataset.opcaoTelaInicial))
      .toEqual(["calendario", "dashboard", "pendencias", "ordens", "financeiro"]);
  });

  it("a tela da empresa calcula ocultas pelos módulos desligados e mantém à vista a escolha já gravada", () => {
    const fonte = readFileSync("components/config/telas/tela-inicial.tsx", "utf8");
    expect(fonte).toMatch(/modulosDesligados\(u\.empresaId\)/);
    expect(fonte).toMatch(/!empresaTemModulo\(desligados, o\.modulo\)/);
    expect(fonte).toMatch(/o\.id !== inicial\.escritorio && o\.id !== inicial\.campo/);
    expect(fonte).toMatch(/ocultas=\{ocultas\}/);
  });

  it("sem Configurações › gerenciar: só leitura (botões travados, sem Salvar)", async () => {
    const { TelaInicialClient } = await import("@/components/config/tela-inicial-client");
    await montar(createElement(TelaInicialClient, { inicial: { escritorio: "dashboard", campo: "agenda" }, podeEditar: false }));
    expect($("[data-salvar-tela-inicial]")).toBeNull();
    expect($("[data-somente-leitura]")).not.toBeNull();
    expect($$("[data-opcao-tela-inicial]").every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect(escolhido()).toEqual(["dashboard", "agenda"]);
  });
});
