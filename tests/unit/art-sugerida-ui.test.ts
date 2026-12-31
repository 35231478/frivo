// @vitest-environment happy-dom
/**
 * Decisão do Edione (31/12/2026): sem ART atual, o contrato sugere a do plano vigente e a pessoa confirma.
 * O que se prova na tela: nada é enviado sem a confirmação; confirmada, vai uma chamada só; o erro do servidor aparece.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ refresh: vi.fn(), confirmar: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh, push: vi.fn() }) }));
vi.mock("@/components/ui/avisos", () => ({ confirmar: m.confirmar, toast: m.toast }));
vi.mock("@/components/arts/abrir-art", () => ({ AbrirArt: ({ children }: any) => children }));
import { ArtSugeridaDoContrato } from "@/components/arts/art-sugerida";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement, root: Root;
const buscar = vi.fn();
const montar = async (podeEditar = true) => act(async () => root.render(createElement(ArtSugeridaDoContrato, {
  contratoId: "ct1", podeEditar, veClientes: true, sugestoes: [{ id: "a2", numero: "SP-2", termino: "2027-12-31", planos: ["PMOC 2027"] }],
})));
const tocar = async () => act(async () => { caixa.querySelector<HTMLButtonElement>("[data-usar-art]")!.click(); });

describe("ART sugerida no contrato", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", buscar);
    caixa = document.body.appendChild(document.createElement("div"));
    root = createRoot(caixa);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("só envia depois da confirmação", async () => {
    await montar();
    expect(caixa.textContent).toBe("ART do plano vigente: SP-2PMOC 2027, término 31/12/2027Usar esta ART");
    m.confirmar.mockResolvedValue(false);
    await tocar();
    expect(m.confirmar.mock.calls[0][0]).toMatchObject({ titulo: "Usar a ART SP-2 neste contrato?", confirmarTexto: "Usar" });
    expect(buscar).not.toHaveBeenCalled();

    m.confirmar.mockResolvedValue(true);
    buscar.mockResolvedValue({ ok: true, json: async () => ({ numero: "SP-2" }) });
    await tocar();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscar).toHaveBeenCalledWith("/api/contratos/ct1/art", expect.objectContaining({ method: "POST", body: JSON.stringify({ artId: "a2" }) }));
    expect(m.toast).toHaveBeenCalledWith("Salvo.");
    expect(m.refresh).toHaveBeenCalled();
  });

  it("recusada pelo servidor: mostra o motivo; quem só vê não tem o botão", async () => {
    await montar();
    m.confirmar.mockResolvedValue(true);
    buscar.mockResolvedValue({ ok: false, json: async () => ({ erro: "O contrato já está na ART SP-3. Atualize a página." }) });
    await tocar();
    expect(m.toast).toHaveBeenCalledWith("O contrato já está na ART SP-3. Atualize a página.", "erro");
    await montar(false);
    expect(caixa.querySelector("[data-usar-art]")).toBeNull();
  });
});
