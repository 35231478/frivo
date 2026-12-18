// @vitest-environment happy-dom
/**
 * IN-08 (varredura 16/12): o botão "Frivo IA" do painel só aparece com a IA configurada. Sem a chave,
 * antes ele abria só para dizer "indisponível". O painel (servidor) manda só o booleano, nunca a chave.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { FrivoIA } from "@/components/ia/frivo-ia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ disponivel: true, ferramentas: [] }) }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const montar = async (configurada: boolean) => {
  await act(async () => { root.render(createElement(FrivoIA, { configurada })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

describe("IN-08: o botão Frivo IA", () => {
  it("sem a IA configurada: o botão não aparece (e nada é consultado)", async () => {
    await montar(false);
    expect(document.querySelector('[data-acao="abrir-frivo-ia"]')).toBeNull();
    expect((globalThis as any).fetch).not.toHaveBeenCalled();
  });

  it("com a IA configurada: o botão aparece", async () => {
    await montar(true);
    expect(document.querySelector('[data-acao="abrir-frivo-ia"]')?.textContent).toContain("Frivo IA");
  });

  it("18/12 (Visão geral): o botão saiu do painel (a volta é decisão do Edione); a chave nunca vai para a tela", () => {
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/dashboard/page.tsx"), "utf8");
    expect(pagina).not.toMatch(/FrivoIA|ANTHROPIC_API_KEY/);
  });
});

describe("anotação do Edione (16/12): o Painel sem cara de IA", () => {
  it("o botão e o painel do Frivo IA não usam o ícone de brilho (Sparkles)", () => {
    const fonte = readFileSync(path.resolve(__dirname, "../../components/ia/frivo-ia.tsx"), "utf8");
    expect(fonte).not.toMatch(/\bSparkles\b/);
  });

  it("indisponível: a mensagem não fala de chave nem de fornecedor", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ disponivel: false, ferramentas: [] }) }));
    await montar(true);
    await act(async () => { (document.querySelector('[data-acao="abrir-frivo-ia"]') as HTMLButtonElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const painel = document.querySelector('[data-painel="frivo-ia"]')?.textContent ?? "";
    expect(painel).toContain("O Frivo IA está indisponível no momento.");
    expect(painel).not.toMatch(/Anthropic|chave/i);
  });
});
