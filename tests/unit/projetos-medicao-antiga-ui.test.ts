// @vitest-environment happy-dom
/**
 * Projetos / obras (O-6, PR B): os atalhos da medição antiga para a obra, num DOM de verdade (o banco está em
 * projetos-medicao-antiga-pg):
 *  - a aba Financeiro da obra lista o que já foi faturado pela medição de Financeiro › Medições (só leitura; o número
 *    abre a medição só com Financeiro › Medições; some sem nenhuma);
 *  - a Nova medição antiga, com o cliente que tem obra que mede, mostra "Medir na obra".
 * Dados fictícios.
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

const ANTIGAS = [
  { id: "m1", numero: "MED-1", tipo: "ADICIONAL", avulsa: false, status: "APROVADA", valorLiquido: 12000, criadoEm: "2026-10-10T12:00:00.000Z", dataAprovacao: null as string | null, semAprovacao: false },
  { id: "m3", numero: "MED-3", tipo: "FATURA_UNICA", avulsa: true, status: "PAGO", valorLiquido: 5000, criadoEm: "2026-10-20T12:00:00.000Z", dataAprovacao: null as string | null, semAprovacao: false },
  { id: "m4", numero: "MED-4", tipo: "ADICIONAL", avulsa: false, status: "CANCELADA", valorLiquido: 300, criadoEm: "2026-10-21T12:00:00.000Z", dataAprovacao: null as string | null, semAprovacao: false },
];
async function antigas(permissoes: Permissoes, medicoes = ANTIGAS) {
  const [{ MedicoesAntigasObra }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/medicoes-antigas"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(MedicoesAntigasObra, { medicoes }) }));
}

describe("a aba Financeiro da obra: o faturado pela medição antiga", () => {
  it("lista só leitura, o total sem a cancelada e o link só com Financeiro › Medições", async () => {
    await antigas(permissoesTotais());
    expect($$("[data-medicao-antiga]").map((l) => l.getAttribute("data-medicao-antiga"))).toEqual(["MED-1", "MED-3", "MED-4"]);
    expect(texto($("[data-total-antigas]"))).toBe("R$ 17.000,00");
    // O mesmo nome e a mesma situação da tela de Faturas: a avulsa liberada é "A emitir", não "Pedido recebido"
    expect(texto($("[data-medicoes-antigas] h2"))).toBe("Faturado em Financeiro › Faturas");
    expect(texto($("[data-medicao-antiga='MED-3'] a"))).toBe("Fatura 3");
    await antigas(permissoesTotais(), [
      { ...ANTIGAS[1], status: "PC_RECEBIDO" }, { ...ANTIGAS[0], status: "PC_RECEBIDO", dataAprovacao: "2026-10-11T12:00:00.000Z" }, { ...ANTIGAS[0], id: "m9", numero: "MED-9", status: "PC_RECEBIDO", semAprovacao: true },
    ]);
    expect($$("[data-medicao-antiga]").map((l) => texto(l.children[2]))).toEqual(["A emitir", "Aprovada", "Liberada"]);
    await antigas(permissoesTotais());
    expect($("[data-medicao-antiga='MED-1'] a")?.getAttribute("href")).toBe("/financeiro/faturas/m1");
    expect($("[data-medicao-antiga='MED-3'] a")?.getAttribute("href")).toBe("/financeiro/faturas/m3");
    await antigas(montarPermissoes({ projetos: ["visualizar"] }));
    expect($("[data-medicao-antiga='MED-1'] a")).toBeNull();
    await antigas(permissoesTotais(), []);
    expect($("[data-medicoes-antigas]")).toBeNull();
  });
});

describe("a Nova medição antiga com o cliente que tem obra", () => {
  it("mostra 'Medir na obra' só para o cliente escolhido que tem obra que mede", async () => {
    const [{ MedicaoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/medicao/medicao-form"), import("@/components/providers/permissoes-provider")]);
    const form = (clienteIdInicial: string) => montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(MedicaoForm, {
      mode: "novo", clientes: [{ id: "c1", nome: "Condomínio Aurora (fictício)", nomeFantasia: null }, { id: "c2", nome: "Loja Brisa (fictícia)", nomeFantasia: null }],
      catalogoServicos: [], catalogoProdutos: [], clienteIdInicial,
      obrasPorCliente: { c1: [{ id: "p1", numero: "OBR-1", titulo: "Sede (fictícia)", href: "/projetos/p1?aba=medicoes" }] },
    }) }));
    respostas["GET /api/contratos?clienteId=c1"] = { status: 200, corpo: [] };
    await form("c1");
    expect($("[data-obra-do-cliente='OBR-1']")?.getAttribute("href")).toBe("/projetos/p1?aba=medicoes");
    expect(texto($("[data-obra-do-cliente='OBR-1']"))).toBe("Medir na obra OBR-1 — Sede (fictícia)");
    await form("c2");
    expect($("[data-obra-do-cliente]")).toBeNull();
  });
});
