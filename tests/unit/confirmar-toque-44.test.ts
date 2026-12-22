// @vitest-environment happy-dom
/**
 * Varredura do app (22/12): os botões da pergunta de confirmação (no app: "Longe do endereço da OS" › Registrar chegada
 * / Voltar, "OS agendada para…") tinham 42 px de altura. A regra do app é área de toque de 44 px.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Avisos, cancelarConfirmacao, confirmar } from "@/components/ui/avisos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null; let caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => { cancelarConfirmacao(); root?.unmount(); }); caixa?.remove(); });

describe("a pergunta de confirmação", () => {
  it("os dois botões têm no mínimo 44 px de altura", async () => {
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(Avisos)); });
    await act(async () => { void confirmar({ titulo: "Longe do endereço da OS", mensagem: "x", confirmarTexto: "Registrar chegada", cancelarTexto: "Voltar" }); await new Promise((r) => setTimeout(r, 10)); });
    for (const sel of ["[data-confirmar-sim]", "[data-confirmar-nao]"]) {
      expect(document.querySelector(sel)?.className).toContain("min-h-[44px]");
    }
  });
});
