// @vitest-environment happy-dom
/**
 * Projetos / obras (O-6, PR C): o bloco Obras em andamento da tela inicial (os números levam à lista filtrada, cada
 * alerta leva à aba da obra que resolve, some sem obra) e a ordem dos alertas, num DOM de verdade (os alertas no banco
 * estão em projetos-alertas-pg). Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-12-30T15:00:00.000Z");
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    let corpo: any;
    if (init?.body instanceof FormData) corpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name]));
    else corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const RESUMO = {
  temObra: true as const, emAndamento: 6, comAlerta: 3, atrasadas: 1,
  obras: [
    { id: "pA", numero: "OBR-1", titulo: "Sede (fictícia)", alertas: [{ tipo: "ATRASADA" as const, detalhe: "5 dias" }, { tipo: "MATERIAL" as const, detalhe: "2 itens" }] },
    { id: "pM", numero: "OBR-3", titulo: "Loja (fictícia)", alertas: [{ tipo: "MEDICAO_AGUARDANDO" as const, detalhe: "9 dias" }] },
  ],
};

describe("a tela inicial: o bloco Obras em andamento", () => {
  it("os números levam à lista filtrada; cada alerta leva à aba da obra que resolve", async () => {
    const { BlocoObras } = await import("@/components/dashboard/blocos");
    await montar(createElement(BlocoObras, { d: RESUMO }));
    expect(texto($("[data-bloco='obras'], #obras, section"))).toContain("Obras em andamento");
    const links = $$("a").map((a) => a.getAttribute("href"));
    expect(links).toEqual(expect.arrayContaining(["/projetos?situacao=ANDAMENTO", "/projetos?alerta=1", "/projetos?atrasadas=1"]));
    expect($$("[data-obra-alerta]").map((o) => o.getAttribute("data-obra-alerta"))).toEqual(["OBR-1", "OBR-3"]);
    expect($$("[data-obra-alerta='OBR-1'] [data-alerta]").map((a) => [texto(a), a.getAttribute("href")])).toEqual([
      ["Atrasada · 5 dias", "/projetos/pA?aba=resumo"], ["Material faltando · 2 itens", "/projetos/pA?aba=materiais"],
    ]);
    expect($("[data-obra-alerta='OBR-3'] [data-alerta]")?.getAttribute("href")).toBe("/projetos/pM?aba=medicoes");
  });
  it("sem obra na empresa, o bloco não aparece", async () => {
    const { BlocoObras } = await import("@/components/dashboard/blocos");
    await montar(createElement("div", { "data-raiz": "" }, createElement(BlocoObras, { d: { temObra: false, emAndamento: 0, comAlerta: 0, atrasadas: 0, obras: [] } })));
    expect(texto($("[data-raiz]"))).toBe("");
  });
});

describe("os alertas: a ordem e o rótulo", () => {
  it("na ordem fixa, sem repetir o tipo", async () => {
    const { ordenarAlertas, LABEL_ALERTA, hrefAlerta } = await import("@/lib/projetos/alertas");
    expect(ordenarAlertas([{ tipo: "GARANTIA", detalhe: null }, { tipo: "ATRASADA", detalhe: "1 dia" }, { tipo: "GARANTIA", detalhe: "x" }, { tipo: "CUSTO", detalhe: null }]).map((a) => a.tipo)).toEqual(["ATRASADA", "CUSTO", "GARANTIA"]);
    expect(LABEL_ALERTA.PENDENCIA).toBe("Pendência vencida");
    expect(hrefAlerta("p1", { tipo: "PENDENCIA" })).toBe("/projetos/p1?aba=entrega");
  });
});
