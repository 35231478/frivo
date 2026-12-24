// @vitest-environment happy-dom
/**
 * COL-13 (proposta 5.7, aprovada em 07/12): o colaborador com um telefone só e a chave "É WhatsApp".
 *  - a regra pura (lib/colaborador/telefone): o mesmo número com ou sem máscara e 55; a chave ao abrir; os números antigos;
 *  - a ficha: sem os campos Celular e WhatsApp; a chave grava o WhatsApp igual ao telefone; desligada, tira só o que era o
 *    próprio telefone; o número antigo diferente fica guardado e aparece abaixo da chave; o celular nunca vai na gravação.
 * Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ehWhatsappInicial, mesmoNumero, numerosAntigos, telefonesParaGravar } from "@/lib/colaborador/telefone";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/colaboradores", useSearchParams: () => new URLSearchParams(),
}));

let root: Root | null = null, caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 40)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
async function digitar(el: Element | null, v: string) {
  expect(el, "campo").toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
const gravacao = () => chamadas.filter((c) => c.metodo === "PUT" && c.url === "/api/tecnicos/t1").at(-1)?.corpo;
const chave = () => $("[data-telefone-whatsapp] [role='switch']")!;

async function ficha(extra: Record<string, unknown> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
  const el: ReactElement = createElement(ColaboradorForm, { initialData: { ...COLAB, ...extra } } as any);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/forms/colaborador-form");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" && init.body ? JSON.parse(init.body) : null });
    const corpo = String(url).startsWith("/api/cadastros") || url === "/api/tipos-os" ? [] : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const COLAB: any = {
  id: "t1", nome: "Carlos Exemplo", cpf: "529.982.247-25", telefone: "(11) 98765-4321", ativo: true, statusColaborador: "ATIVO",
  tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", competencias: [], documentos: [], especialidades: [],
  jornadaFaixas: null, jornadaEntrada: "08:00", jornadaSaida: "18:00", jornadaDias: ["SEG"],
};

describe("a regra (pura)", () => {
  it("o mesmo número com ou sem máscara e com ou sem o 55; vazio nunca é o mesmo", () => {
    expect(mesmoNumero("(11) 98765-4321", "11987654321")).toBe(true);
    expect(mesmoNumero("+55 11 98765-4321", "(11) 98765-4321")).toBe(true);
    expect(mesmoNumero("(11) 98765-4321", "(11) 98765-0000")).toBe(false);
    expect(mesmoNumero("", "")).toBe(false);
    expect(mesmoNumero(null, undefined)).toBe(false);
  });
  it("a chave ao abrir: novo ligada; salvo, se o WhatsApp é o telefone", () => {
    expect(ehWhatsappInicial(null)).toBe(true);
    expect(ehWhatsappInicial({ telefone: "(11) 98765-4321", whatsapp: "11987654321" })).toBe(true);
    expect(ehWhatsappInicial({ telefone: "(11) 98765-4321", whatsapp: null })).toBe(false);
    expect(ehWhatsappInicial({ telefone: "(11) 98765-4321", whatsapp: "(11) 91111-2222" })).toBe(false);
  });
  it("os números antigos: só os diferentes do telefone; o WhatsApp antigo sai da lista com a chave ligada", () => {
    const g = { telefone: "(11) 98765-4321", celular: "(11) 93333-4444", whatsapp: "(11) 91111-2222" };
    expect(numerosAntigos(g.telefone, g, false).map((n) => n.rotulo)).toEqual(["Celular", "WhatsApp"]);
    expect(numerosAntigos(g.telefone, g, true).map((n) => n.rotulo)).toEqual(["Celular"]);
    expect(numerosAntigos(g.telefone, { ...g, celular: "11987654321", whatsapp: "11987654321" }, false)).toEqual([]);
    expect(numerosAntigos("(11) 98765-4321", null, false)).toEqual([]);
  });
  it("o que vai gravado: nunca o celular; WhatsApp = telefone, vazio só se era o próprio telefone, ou nada", () => {
    expect(telefonesParaGravar("(11) 98765-4321", true, null)).toEqual({ whatsapp: "(11) 98765-4321" });
    expect(telefonesParaGravar("(11) 98765-4321", false, null)).toEqual({});
    expect(telefonesParaGravar("(11) 98765-4321", false, { telefone: "(11) 98765-4321", whatsapp: "11987654321" })).toEqual({ whatsapp: "" });
    // trocou o telefone e desligou: o WhatsApp que era o telefone antigo sai
    expect(telefonesParaGravar("(11) 90000-0000", false, { telefone: "(11) 98765-4321", whatsapp: "(11) 98765-4321" })).toEqual({ whatsapp: "" });
    // número antigo diferente: fica
    expect(telefonesParaGravar("(11) 98765-4321", false, { telefone: "(11) 98765-4321", whatsapp: "(11) 91111-2222" })).toEqual({});
  });
});

describe("a ficha do colaborador", () => {
  it("um campo Telefone e a chave É WhatsApp; sem os campos Celular e WhatsApp", async () => {
    await ficha({ whatsapp: "(11) 98765-4321" });
    expect($("input[name='telefone']")).toBeTruthy();
    expect($("input[name='celular']")).toBeNull();
    expect($("input[name='whatsapp']")).toBeNull();
    expect(txt($("[data-telefone-whatsapp]"))).toContain("É WhatsApp");
    expect(chave().getAttribute("aria-checked")).toBe("true");
    expect($("[data-numeros-antigos]")).toBeNull();
  });

  it("ligada: grava o WhatsApp igual ao telefone, sem o celular; desligar tira o WhatsApp que era o telefone", async () => {
    await ficha({ whatsapp: "(11) 98765-4321", celular: "(11) 98765-4321" });
    await digitar($("input[name='telefone']"), "(11) 97777-8888");
    await clicar(botao("Salvar alterações"));
    expect(gravacao().whatsapp).toBe("(11) 97777-8888");
    expect(gravacao().telefone).toBe("(11) 97777-8888");
    expect("celular" in gravacao()).toBe(false);
    // Salvo, a tela sai: a próxima mudança é numa abertura nova
    act(() => root!.unmount()); caixa.remove(); await ficha({ whatsapp: "(11) 98765-4321", celular: "(11) 98765-4321" });
    await clicar(chave());
    expect(chave().getAttribute("aria-checked")).toBe("false");
    await clicar(botao("Salvar alterações"));
    expect(gravacao().whatsapp).toBe("");
    expect("celular" in gravacao()).toBe(false);
  });

  it("cadastro antigo com números diferentes: aparecem abaixo da chave e não são apagados ao salvar", async () => {
    await ficha({ celular: "(11) 93333-4444", whatsapp: "(11) 91111-2222" });
    expect(chave().getAttribute("aria-checked")).toBe("false");
    expect(txt($("[data-numeros-antigos]"))).toBe("Também guardado no cadastro: Celular (11) 93333-4444 · WhatsApp (11) 91111-2222");
    await clicar(botao("Salvar alterações"));
    expect("whatsapp" in gravacao()).toBe(false);
    expect("celular" in gravacao()).toBe(false);
    // ligar: o telefone passa a ser o WhatsApp; o celular antigo continua guardado
    act(() => root!.unmount()); caixa.remove(); await ficha({ celular: "(11) 93333-4444", whatsapp: "(11) 91111-2222" });
    await clicar(chave());
    expect(txt($("[data-numeros-antigos]"))).toBe("Também guardado no cadastro: Celular (11) 93333-4444");
    await clicar(botao("Salvar alterações"));
    expect(gravacao().whatsapp).toBe("(11) 98765-4321");
    expect("celular" in gravacao()).toBe(false);
  });
});
