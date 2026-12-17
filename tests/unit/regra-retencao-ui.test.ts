// @vitest-environment happy-dom
/**
 * 17/12, item 3 — Dados fiscais › Retenção automática: começa desligada (com os valores do Conta Azul), ligar libera os
 * campos, "acima do limite" mostra o limite, salvar manda a regra, erro do servidor aparece, aviso para emitente do Simples.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { REGRA_PADRAO } from "@/lib/financeiro/regra-retencao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const enviados: any[] = [];
let regimeEmitente: string | null = "LUCRO_PRESUMIDO";
let respostaPut: { status: number; corpo: unknown } | null = null;

beforeEach(() => {
  enviados.length = 0; regimeEmitente = "LUCRO_PRESUMIDO"; respostaPut = null;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      const corpo = JSON.parse(String(init.body));
      enviados.push(corpo);
      const r = respostaPut ?? { status: 200, corpo: { regra: { ...REGRA_PADRAO, ativa: corpo.ativa, irrf: { modo: corpo.irrf.modo, limite: 12 } } } };
      return new Response(JSON.stringify(r.corpo), { status: r.status });
    }
    return new Response(JSON.stringify({ regra: REGRA_PADRAO, regimeEmitente }), { status: 200 });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function montar() {
  const { RegraRetencaoEmpresa } = await import("@/components/fiscal/regra-retencao");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement("div", null, createElement(RegraRetencaoEmpresa), createElement(Avisos))); });
  await esperar();
}

describe("Dados fiscais › Retenção automática", () => {
  it("desligada com os valores do Conta Azul; ligar libera; salvar manda a regra", async () => {
    await montar();
    expect($<HTMLInputElement>("[data-regra-ativa]")!.checked).toBe(false);
    expect($<HTMLSelectElement>('[data-modo-regra="csrf"]')!.disabled).toBe(true);
    expect($<HTMLInputElement>('[data-limite-regra="csrf"]')!.value).toBe("215,05");
    expect($<HTMLInputElement>('[data-limite-regra="irrf"]')!.value).toBe("10");
    expect($<HTMLInputElement>('[data-aliquota-regra="irOrgaoPublico"]')!.value).toBe("4,8");
    await clicar($("[data-regra-ativa]"));
    expect($<HTMLSelectElement>('[data-modo-regra="csrf"]')!.disabled).toBe(false);
    await escolher($('[data-modo-regra="csrf"]'), "SEMPRE");
    expect($('[data-limite-regra="csrf"]')).toBeNull(); // "sempre" não tem limite
    await clicar($("[data-salvar-regra]"));
    expect(enviados[0]).toMatchObject({ ativa: true, csrf: { modo: "SEMPRE" }, irrf: { modo: "ACIMA_LIMITE", limite: "10" }, aliquotas: { pis: "0,65", ir: "1,5", irOrgaoPublico: "4,8" } });
    // o que o servidor gravou volta para a tela
    expect($<HTMLInputElement>('[data-limite-regra="irrf"]')!.value).toBe("12");
  });

  it("erro do servidor aparece; emitente do Simples vê o aviso ao ligar", async () => {
    regimeEmitente = "SIMPLES_NACIONAL";
    respostaPut = { status: 400, corpo: { erro: "Alíquota de PIS deve ser maior que 0 e até 100%." } };
    await montar();
    expect($("[data-aviso-simples]")).toBeNull();
    await clicar($("[data-regra-ativa]"));
    expect($("[data-aviso-simples]")).toBeTruthy();
    await clicar($("[data-salvar-regra]"));
    expect($("[data-erro-regra]")!.textContent).toBe("Alíquota de PIS deve ser maior que 0 e até 100%.");
  });
});
