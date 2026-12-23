// @vitest-environment happy-dom
/**
 * Cobertura do operacional, VO-20 (Estoque › Contagens › Cancelar contagem): o motivo é obrigatório, mas o campo só
 * tinha o placeholder "Motivo" (sem rótulo nem asterisco, e o placeholder some ao digitar), e o título perguntava sem
 * "?". Agora o campo tem o rótulo "Motivo" com asterisco, ligado ao campo, e o título é uma pergunta, como o "Excluir a
 * contagem CNT-7?" ao lado. O aviso de erro continua com role="alert". Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/estoque/contagens", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root; let caixa: HTMLDivElement;
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 }))); });
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

describe("VO-20: Cancelar contagem", () => {
  async function abrir() {
    const { CancelarContagem } = await import("@/components/estoque/contagem/acoes-contagem");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(CancelarContagem, { id: "c1", numero: "CNT-7" })); });
    await esperar();
    await clicar($('[data-cancelar="c1"]'));
  }

  it("o motivo tem rótulo com asterisco, ligado ao campo", async () => {
    await abrir();
    const campo = $("[data-motivo-cancelamento]") as HTMLInputElement;
    expect(campo).toBeTruthy();
    const rotulo = document.body.querySelector(`label[for="${campo.id}"]`);
    expect(campo.id).not.toBe("");
    expect(texto(rotulo)).toBe("Motivo*");
    expect(campo.getAttribute("placeholder")).toBeNull();
  });

  it("o título é uma pergunta e o aviso de motivo vazio é anunciado", async () => {
    await abrir();
    expect(texto(document.body)).toContain("Cancelar o inventário CNT-7?");
    await clicar($("[data-confirmar-cancelamento]"));
    expect(texto($('[role="alert"]'))).toBe("Informe o motivo.");
    expect($('[data-campo-nome="motivoCancelamento"]')).toBeTruthy();
  });
});
