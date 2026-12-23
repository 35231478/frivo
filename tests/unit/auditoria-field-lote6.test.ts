// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { ModalNaoAtendido } from "@/components/tecnico/equipamento";
import { MOTIVOS_NAO_ATENDIDO } from "@/lib/tecnico/motivos-nao-atendido";
import { FORMAS_PAGAMENTO_APP } from "@/lib/tecnico/despesas";

/** Auditoria de padrão Field, lote 6: o app do técnico (docs/os-field/auditoria/lote6.md) */
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root | null = null;
afterEach(() => { act(() => raiz?.unmount()); raiz = null; document.body.innerHTML = ""; });
const texto = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("auditoria Field, lote 6 (app do técnico)", () => {
  it("Não atendido: os motivos comuns num toque; o motivo continua obrigatório e vai na marcação", async () => {
    const onMarcar = vi.fn(async () => undefined);
    const div = document.body.appendChild(document.createElement("div"));
    await act(async () => { raiz = createRoot(div); raiz.render(createElement(ModalNaoAtendido, { motivoAtual: "", onFechar: () => undefined, onMarcar })); });
    const marcar = () => document.querySelector<HTMLButtonElement>("[data-confirmar-nao-atendido]")!;
    expect(marcar().disabled).toBe(true);
    // o rótulo do campo continua sendo o primeiro (Motivo*): os atalhos ficam embaixo dele
    expect(texto(document.querySelector("[data-modal-nao-atendido] label"))).toBe("Motivo*");
    const atalhos = [...document.querySelectorAll<HTMLButtonElement>("[data-motivos-nao-atendido] button")];
    expect(atalhos.map((b) => texto(b))).toEqual([...MOTIVOS_NAO_ATENDIDO]);
    for (const b of atalhos) expect(b.className).toContain("touch-target");
    await act(async () => { atalhos[0].click(); });
    expect(document.querySelector<HTMLTextAreaElement>("[data-modal-nao-atendido] textarea")!.value).toBe("Cliente ausente");
    expect(atalhos[0].getAttribute("aria-pressed")).toBe("true");
    expect(marcar().disabled).toBe(false);
    await act(async () => { marcar().click(); });
    expect(onMarcar).toHaveBeenCalledWith("Cliente ausente");
  });

  it("Despesa: a explicação do pagamento sem tratar o técnico por \"te\" ou \"você\"", () => {
    for (const o of FORMAS_PAGAMENTO_APP) expect(o.dica).not.toMatch(/\b(te|você)\b/i);
    expect(readFileSync("lib/tecnico/despesas.ts", "utf8")).toContain('dica: "Reembolso pela empresa."');
  });
});
