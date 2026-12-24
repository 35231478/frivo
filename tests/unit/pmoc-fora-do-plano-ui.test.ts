// @vitest-environment happy-dom
/**
 * Item 4 (PMOC 12/2026) na tela da OS, num DOM de verdade (o servidor é um substituto; as regras e o banco estão em
 * pmoc-ocorrencia-sem-brecha-pg): o aviso "Este equipamento não está no plano de manutenção — incluir?", o link para o
 * plano vigente do local, o "Incluir no plano" (pede PMOC › Editar), a recusa da regra de um plano vigente por
 * equipamento à vista, e o aviso que some sem o módulo ou sem ver PMOC.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-11-12T15:00:00.000Z"); // 12:00 em Brasília
const URL_P = "/api/pmocs/p1";

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {
  };
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** Os avisos (toasts) ficam na pilha global entre os testes: vale o último */
const ultimoToast = (tipo = "sucesso") => { const l = document.querySelectorAll(`[data-toast='${tipo}'] [data-toast-texto]`); return texto(l[l.length - 1] ?? null); };
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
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


const ITENS = [
  { equipamentoId: "q2", equipamento: "Split copa", plano: { id: "p1", nome: "PMOC 2027 — Sede" } },
  { equipamentoId: "q3", equipamento: "Split sala nova", plano: { id: "p1", nome: "PMOC 2027 — Sede" } },
];
async function abrir(permissoes: Permissoes = permissoesTotais(), desligados: string[] = []) {
  const [{ ForaDoPlanoOs }, { PermissoesProvider }, { ModulosProvider }, { Avisos }] = await Promise.all([
    import("@/components/pmoc/fora-do-plano-os"), import("@/components/providers/permissoes-provider"),
    import("@/components/providers/modulos-provider"), import("@/components/ui/avisos"),
  ]);
  await montar(createElement(ModulosProvider, { desligados, children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes,
    children: createElement("div", null, createElement(ForaDoPlanoOs, { osId: "os1", itens: ITENS }), createElement(Avisos)) }) }));
}

describe("OS num equipamento fora do plano vigente do local", () => {
  it("o aviso com a pergunta, cada equipamento, o link para o plano e o Incluir no plano", async () => {
    await abrir();
    expect(texto($("[data-fora-do-plano]"))).toContain("Este equipamento não está no plano de manutenção — incluir?");
    expect($$("[data-fora-do-plano-equipamento]").map((li) => texto(li))).toEqual([
      expect.stringContaining("Split copa · plano vigente do local: PMOC 2027 — Sede"),
      expect.stringContaining("Split sala nova"),
    ]);
    expect($("[data-fora-do-plano-equipamento='q2'] a")?.getAttribute("href")).toBe("/pmoc/p1?aba=equipamentos");
    expect($$("[data-incluir-no-plano]")).toHaveLength(2);
  });

  it("incluir: manda o equipamento e a OS para o plano, tira a linha, avisa e atualiza a tela", async () => {
    respostas["POST /api/pmocs/p1/equipamentos"] = { status: 200, corpo: { ok: true } };
    await abrir();
    await clicar($("[data-fora-do-plano-equipamento='q2'] [data-incluir-no-plano]"));
    expect(pedidos.filter((p) => p.metodo === "POST")).toEqual([{ url: "/api/pmocs/p1/equipamentos", metodo: "POST", corpo: { equipamentoIds: ["q2"], osId: "os1" } }]);
    expect($$("[data-fora-do-plano-equipamento]").map((li) => li.getAttribute("data-fora-do-plano-equipamento"))).toEqual(["q3"]);
    expect(ultimoToast()).toContain("Split copa incluído no PMOC 2027 — Sede.");
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("a recusa (o equipamento já está em outro plano vigente) aparece na linha, que fica", async () => {
    respostas["POST /api/pmocs/p1/equipamentos"] = { status: 409, corpo: { erro: "Split sala nova já está no PMOC Depósito 2027 (vigente até 10/01/2028)." } };
    await abrir();
    await clicar($("[data-fora-do-plano-equipamento='q3'] [data-incluir-no-plano]"));
    expect(texto($("[data-fora-do-plano-equipamento='q3'] [data-erro-incluir]"))).toBe("Split sala nova já está no PMOC Depósito 2027 (vigente até 10/01/2028).");
    expect($$("[data-fora-do-plano-equipamento]")).toHaveLength(2);
    expect(navegacao.refresh).not.toHaveBeenCalled();
  });

  it("quem só vê PMOC vê o aviso e o link, sem o botão; sem ver PMOC ou sem o módulo, nada", async () => {
    await abrir(montarPermissoes({ pmoc: ["visualizar"], ordens: ["visualizar", "editar"] }));
    expect($("[data-fora-do-plano]")).toBeTruthy();
    expect($$("[data-incluir-no-plano]")).toHaveLength(0);
    await abrir(montarPermissoes({ ordens: ["visualizar", "editar"] }));
    expect($("[data-fora-do-plano]")).toBeNull();
    await abrir(permissoesTotais(), ["pmoc"]);
    expect($("[data-fora-do-plano]")).toBeNull();
  });
});
