// @vitest-environment happy-dom
/**
 * D5 (Edione, 23/12): o modal do Encerrar. DOM real, dados fictícios.
 *  - a sugestão (proporcional e multa) vem marcada e preenchida, com a conta no (i);
 *  - os valores são editáveis e o PATCH leva exatamente o que a pessoa confirmou;
 *  - desmarcado não vai (nada é cobrado sozinho); sem sugestão, o corpo é o de sempre;
 *  - marcado sem valor não deixa confirmar.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const ctx = vi.hoisted(() => ({ refresh: 0, toasts: [] as [string, string | undefined][] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => { ctx.refresh++; }, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/contratos/ct-1", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t?: string) => { ctx.toasts.push([m, t]); },
}));


let root: Root, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

type Chamada = { url: string; metodo: string; corpo: any };
let chamadas: Chamada[] = [];
function stubFetch(resposta: (c: Chamada) => [number, unknown]) {
  chamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const c = { url: String(url), metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null };
    chamadas.push(c);
    const [status, json] = resposta(c);
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  }));
}

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/contratos/status-contrato");
}, 180_000);
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; ctx.toasts = []; ctx.refresh = 0; });

const SUGESTAO = {
  proporcional: { contaId: "cr-fev", refAno: 2028, refMes: 2, valor: 1320, dias: 14, diasNoMes: 29, proporcional: 637.24, conta: "R$ 1.320,00 × 14 de 29 dias de 02/2028 = R$ 637,24" },
  multa: { tipo: "PERCENTUAL", taxa: 20, base: 13200, cobrancas: 10, valor: 2640, conta: "20% de R$ 13.200,00 (10 cobranças que saem) = R$ 2.640,00", vencimento: "2028-02-24" },
};

async function abrirEncerrar(sugestao: unknown) {
  stubFetch((c) => [200, c.metodo === "GET" ? { avisos: ["Cancela 10 previsões de cobrança em aberto (R$ 13.200,00)."], sugestao } : { ok: true, multa: { id: "m1", numero: "CR-9" } }]);
  const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
  await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "ATIVO", podeMudar: true, podeCancelar: true }));
  await clicar($("[data-mudar-status-contrato]"));
  const op = [...document.querySelectorAll("button")].find((b) => txt(b).startsWith("Encerrado"));
  await clicar(op);
  expect($("[data-confirmar-status-contrato='ENCERRADO']")).toBeTruthy();
}
const confirmar = () => [...document.querySelectorAll("[data-confirmar-status-contrato] button")].find((b) => txt(b) === "Confirmar") as HTMLButtonElement;
const caixaDe = (sel: string) => $(`${sel} input[type="checkbox"]`) as HTMLInputElement;

describe("Encerrar com proporcional e multa (D5)", () => {
  it("a sugestão vem marcada e preenchida, com a conta no (i)", async () => {
    await abrirEncerrar(SUGESTAO);
    expect(chamadas[0].url).toBe("/api/contratos/ct-1/impacto?status=ENCERRADO");
    expect(txt($("[data-sugestao-proporcional]"))).toContain("Proporcional de fevereiro: 14 de 29 dias");
    expect(caixaDe("[data-sugestao-proporcional]").checked).toBe(true);
    expect(caixaDe("[data-sugestao-multa]").checked).toBe(true);
    expect(($("[aria-label='Valor proporcional']") as HTMLInputElement).value).toBe("637,24");
    expect(($("[aria-label='Valor da multa']") as HTMLInputElement).value).toBe("2.640,00");
    // a conta no balão do (i), presente no DOM
    expect(txt(document.body)).toContain("R$ 1.320,00 × 14 de 29 dias de 02/2028 = R$ 637,24");
    expect(txt(document.body)).toContain("20% de R$ 13.200,00 (10 cobranças que saem) = R$ 2.640,00");
  });

  it("confirmar leva o que a pessoa editou", async () => {
    await abrirEncerrar(SUGESTAO);
    await digitar($("[aria-label='Valor proporcional']"), "600,00");
    await digitar($("[aria-label='Valor da multa']"), "1.000,00");
    await clicar(confirmar());
    expect(chamadas.at(-1)).toMatchObject({
      url: "/api/contratos/ct-1/status", metodo: "PATCH",
      corpo: { status: "ENCERRADO", proporcional: { contaId: "cr-fev", valor: 600 }, multa: { valor: 1000, vencimento: "2028-02-24" } },
    });
    expect(ctx.toasts.at(-1)?.[0]).toBe("Contrato encerrado. Multa lançada: CR-9.");
  });

  it("Outras ações › Encerrar contrato abre a mesma janela, com a mesma sugestão", async () => {
    stubFetch((c) => [200, c.metodo === "GET" ? { avisos: [], sugestao: SUGESTAO } : { ok: true, multa: { id: "m1", numero: "CR-9" } }]);
    const { OutrasAcoesContrato } = await import("@/components/contratos/outras-acoes-contrato");
    await montar(createElement(OutrasAcoesContrato, { contrato: { id: "ct-1", numero: "CT-1", status: "ATIVO", cliente: "Hotel Serra Azul", clienteId: "c1" }, podeEditar: true, podeCancelar: true, duplicarHref: null, abrir: "encerrar" }));
    expect(caixaDe("[data-sugestao-multa]").checked).toBe(true);
    await clicar(caixaDe("[data-sugestao-multa]"));
    await clicar([...document.querySelectorAll("[data-confirmar-status-contrato] button")].find((b) => txt(b) === "Encerrar contrato"));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PATCH", corpo: { status: "ENCERRADO", proporcional: { contaId: "cr-fev", valor: 637.24 } } });
    expect(chamadas.at(-1)!.corpo.multa).toBeUndefined();
  });

  it("Outras ações › Excluir confere o uso antes: em uso, só avisa o motivo e nada é apagado", async () => {
    stubFetch(() => [200, { podeExcluir: false, motivo: "O contrato tem 3 cobranças." }]);
    const { OutrasAcoesContrato } = await import("@/components/contratos/outras-acoes-contrato");
    await montar(createElement(OutrasAcoesContrato, { contrato: { id: "ct-1", numero: "CT-1", status: "ATIVO", cliente: "Hotel Serra Azul", clienteId: "c1" }, podeEditar: true, podeCancelar: true, duplicarHref: null }));
    await clicar($("[data-outras-acoes-contrato]"));
    await clicar($("[data-excluir-registro=contrato]"));
    expect(chamadas.map((c) => [c.metodo, c.url])).toEqual([["GET", "/api/exclusao/contrato/ct-1"]]);
  });

  it("desmarcado não vai: nada é cobrado sozinho", async () => {
    await abrirEncerrar(SUGESTAO);
    await clicar(caixaDe("[data-sugestao-proporcional]"));
    await clicar(caixaDe("[data-sugestao-multa]"));
    expect($("[aria-label='Valor proporcional']")).toBeNull();
    await clicar(confirmar());
    const c = chamadas.at(-1)!;
    expect(c.metodo).toBe("PATCH");
    expect(c.corpo).toEqual({ status: "ENCERRADO" });
  });

  it("marcado sem valor não deixa confirmar", async () => {
    await abrirEncerrar(SUGESTAO);
    await digitar($("[aria-label='Valor da multa']"), "");
    expect(confirmar().disabled).toBe(true);
  });

  it("sem sugestão (nada a cobrar): sem os campos, o corpo de sempre", async () => {
    await abrirEncerrar({ proporcional: null, multa: null });
    expect($("[data-cobrar-ao-encerrar]")).toBeNull();
    await clicar(confirmar());
    expect(chamadas.at(-1)!.corpo).toEqual({ status: "ENCERRADO" });
  });

  it("só a multa (contrato com multa, mês já faturado): só ela aparece", async () => {
    await abrirEncerrar({ proporcional: null, multa: SUGESTAO.multa });
    expect($("[data-sugestao-proporcional]")).toBeNull();
    await clicar(confirmar());
    expect(chamadas.at(-1)!.corpo).toEqual({ status: "ENCERRADO", multa: { valor: 2640, vencimento: "2028-02-24" } });
  });
});
