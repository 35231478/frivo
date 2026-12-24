// @vitest-environment happy-dom
/**
 * Caçada, Custo de pessoal, a tela (docs/varredura/cacada-folha.md):
 *  - F1: a ficha do diarista: as horas automáticas seguem os dias; as digitadas ficam, com a conta embaixo do campo;
 *  - F8: sem conexão, a ficha diz isso em português e deixa tentar de novo;
 *  - F9: "Fechar outro mês" sem a lista dos meses fechados não fecha: poderia trocar uma foto antiga sem avisar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, caixa: HTMLDivElement;
let responder: (url: string, init: RequestInit) => { status?: number; corpo: unknown };
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => {}); };
const digitar = async (campo: string, v: string) => {
  const el = $<HTMLInputElement>(`[data-campo="${campo}"]`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
async function montar(el: unknown) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el as any); });
  await act(async () => {});
}
const FICHA = (folha: Record<string, unknown>) => ({
  folha: { salario: null, valorDiaria: 200, diasMes: 10, horasMes: 80, regime: "DIARISTA", adicionalTipo: "NENHUM", descontaVt: false, modeloEncargosId: null, ...folha },
  modelos: [],
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const r = responder(url, init);
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("ficha da folha", () => {
  const abrir = async () => montar(createElement((await import("@/components/folha/folha-colaborador")).FolhaColaborador, { colaboradorId: "t1" }));
  const horas = () => $<HTMLInputElement>('[data-campo="horasMes"]')!;

  it("F1: trocar os dias refaz as horas automáticas e o custo-hora", async () => {
    responder = () => ({ corpo: FICHA({}) });
    await abrir();
    expect(txt($("[data-resumo-custo]"))).toMatch(/Custo-hora \(80h\)\s?R\$ 25,00/);
    await digitar("diasMes", "20");
    expect([horas().value, horas().placeholder]).toEqual(["", "160"]);
    expect(txt($("[data-resumo-custo]"))).toMatch(/Custo-hora \(160h\)\s?R\$ 25,00/);
  });

  it("F1: as horas digitadas ficam e a conta aparece; o 220 antigo também mostra a conta", async () => {
    responder = () => ({ corpo: FICHA({ horasMes: 60 }) });
    await abrir();
    expect(txt(caixa)).toContain("10 dias × 8 h = 80 h");
    await digitar("diasMes", "12");
    expect(horas().value).toBe("60");
    expect(txt(caixa)).toContain("12 dias × 8 h = 96 h");
  });

  it("F8: sem conexão, a frase é em português e Tentar de novo carrega", async () => {
    responder = () => { throw new TypeError("Failed to fetch"); };
    await abrir();
    expect(txt(caixa)).toContain("Sem conexão:");
    expect(txt(caixa)).not.toContain("Failed");
    responder = () => ({ corpo: FICHA({}) });
    await clicar($("[data-folha-nao-carregou] button"));
    expect(horas().value).toBe("80");
  });
});

describe("Fechar outro mês", () => {
  it("F9: sem a lista dos meses, o botão espera e Tentar de novo libera", async () => {
    responder = () => ({ status: 500, corpo: {} });
    const { FecharMes } = await import("@/components/folha/fechar-mes");
    await montar(createElement(FecharMes, { competencia: "2026-12", rotulo: "dezembro de 2026", jaFechado: false }));
    await clicar($("[data-menu-fechamento]"));
    await clicar($('[data-item="fechar-outro-mes"]'));
    const botao = () => $<HTMLButtonElement>("[data-confirmar-outro-mes]")!;
    expect(botao().disabled).toBe(true);
    expect(txt($("[data-erro-outro-mes]"))).toContain("Não foi possível conferir os meses já fechados. Tente de novo.");
    responder = () => ({ corpo: { fechados: ["2026-11"] } });
    await clicar($("[data-tentar-meses]"));
    expect(botao().disabled).toBe(false);
    expect($("[data-erro-outro-mes]")).toBeNull();
    expect(txt($("[data-ja-fechado]"))).toContain("substitui a foto anterior");
  });
});
