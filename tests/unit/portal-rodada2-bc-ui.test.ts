// @vitest-environment happy-dom
/**
 * PORTAL – RODADA 2 (B+C) — o formulário de abrir chamado num DOM de verdade (dados fictícios):
 *  - o tipo do problema da lista da empresa; a urgência sugerida pelo tipo entra marcada, mas a escolha do cliente vence;
 *  - as três urgências (a definição na (i)); Urgente e Crítico mostram os motivos do nível (um toque) e o prazo do contrato;
 *  - nada trava o envio: sem motivo, o chamado vai do mesmo jeito; com motivo, vai o id.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ ...navegacao, replace: vi.fn() }), usePathname: () => "/portal/chamados/novo", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined; let caixa: HTMLDivElement;
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(el: HTMLSelectElement | null, valor: string) {
  expect(el).toBeTruthy();
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function digitar(el: HTMLTextAreaElement | null, valor: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const pedidos: any[] = [];
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; caixa?.remove(); pedidos.length = 0; vi.unstubAllGlobals(); });

const TIPOS = [
  { id: "tp1", nome: "Não gela / gela pouco", urgenciaSugerida: "NORMAL" as const },
  { id: "tp2", nome: "Vazando água / pingando", urgenciaSugerida: "URGENTE" as const },
  { id: "tp3", nome: "Outro (descreva)", urgenciaSugerida: null },
];
const MOTIVOS = [
  { id: "m1", nome: "Equipamento parado", nivel: "URGENTE" as const },
  { id: "m2", nome: "Sala sem condição de uso", nivel: "URGENTE" as const },
  { id: "m3", nome: "CPD / sala de servidores", nivel: "CRITICO" as const },
];
const PRAZOS = { u1: { contrato: "CT-0012", prazos: { URGENTE: "comparecer em 4 h · resolver em 24 h", CRITICO: "comparecer em 2 h" } } };

async function montar() {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { pedidos.push({ url, corpo: JSON.parse(String(init?.body ?? "{}")) }); return new Response(JSON.stringify({ id: "novo1" }), { status: 201 }); }));
  const { ChamadoForm } = await import("@/components/portal/chamado-form");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ChamadoForm, {
    unidades: [{ id: "u1", nome: "Sede" }, { id: "u2", nome: "Filial" }], equipamentos: [], tiposProblema: TIPOS, motivos: MOTIVOS, prazos: PRAZOS,
    inicial: { unidadeId: "u1", equipamentoId: "" },
  })); });
  await esperar();
}
const marcada = () => $$("[data-urgencia-opcao] input").find((i) => (i as HTMLInputElement).checked)?.getAttribute("value");

describe("abrir chamado: tipo do problema e urgência com critério", () => {
  it("as três urgências com a definição; Normal sem motivo nem prazo", async () => {
    await montar();
    // Varredura POR-24: o rótulo no cartão e a definição na (i) ao lado (o balão fica no body, presente mesmo fechado)
    expect($$("[data-urgencia-opcao]").map(txt)).toEqual(["Normal", "Urgente", "Crítico"]);
    const baloes = [...document.querySelectorAll('[role="tooltip"]')].map(txt);
    expect(baloes).toEqual(expect.arrayContaining([
      "Desconforto, o ambiente segue funcionando.",
      "Ambiente sem condição de uso ou equipamento parado.",
      "Risco a pessoas, a equipamentos sensíveis ou a produtos (CPD, laboratório, saúde, câmara fria).",
    ]));
    expect(marcada()).toBe("NORMAL");
    expect($("[data-motivos-urgencia]")).toBeNull();
    expect($("[data-prazo-contrato]")).toBeNull();
    // a lista da empresa, na ordem dela
    expect($$("[data-tipo-problema] option").map(txt)).toEqual(["Selecione", "Não gela / gela pouco", "Vazando água / pingando", "Outro (descreva)"]);
  });

  it("o tipo sugere a urgência; a escolha do cliente vence depois", async () => {
    await montar();
    await escolher($<HTMLSelectElement>("[data-tipo-problema]"), "tp2");
    expect(marcada()).toBe("URGENTE");
    await clicar($("[data-urgencia-opcao='NORMAL'] input"));
    await escolher($<HTMLSelectElement>("[data-tipo-problema]"), "tp2");
    expect(marcada()).toBe("NORMAL");
  });

  it("Urgente: os motivos do nível (um toque) e o prazo do contrato do local; Crítico troca a lista", async () => {
    await montar();
    await clicar($("[data-urgencia-opcao='URGENTE'] input"));
    expect($$("[data-motivo-urgencia]").map(txt)).toEqual(["Equipamento parado", "Sala sem condição de uso"]);
    expect(txt($("[data-prazo-contrato]"))).toBe("Prazo do contrato CT-0012 para urgente: comparecer em 4 h · resolver em 24 h.");
    await clicar($("[data-motivo-urgencia='m1']"));
    expect($("[data-motivo-urgencia='m1']")!.getAttribute("aria-pressed")).toBe("true");
    await clicar($("[data-urgencia-opcao='CRITICO'] input"));
    expect($$("[data-motivo-urgencia]").map(txt)).toEqual(["CPD / sala de servidores"]);
    expect(txt($("[data-prazo-contrato]"))).toContain("comparecer em 2 h");
  });

  it("envia o tipo e o motivo; sem motivo, envia do mesmo jeito (não trava)", async () => {
    await montar();
    await escolher($<HTMLSelectElement>("[data-tipo-problema]"), "tp2");
    await clicar($("[data-motivo-urgencia='m2']"));
    await digitar($<HTMLTextAreaElement>("form textarea"), "Pingando sobre a mesa da recepção");
    await clicar($("form button[type='submit']"));
    expect(pedidos[0].corpo).toMatchObject({ tipoProblemaId: "tp2", urgencia: "URGENTE", motivoUrgenciaId: "m2", unidadeId: "u1" });

    await act(async () => root!.unmount()); caixa.remove(); pedidos.length = 0;
    await montar();
    await clicar($("[data-urgencia-opcao='CRITICO'] input"));
    await digitar($<HTMLTextAreaElement>("form textarea"), "Sala de servidores sem refrigeração");
    await clicar($("form button[type='submit']"));
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].corpo.urgencia).toBe("CRITICO");
    expect(pedidos[0].corpo).not.toHaveProperty("motivoUrgenciaId");
  });
});
